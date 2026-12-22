import { useCallback, useEffect, useRef, useState } from "react";
import { useAudioCapture } from "./useAudioCapture";
import { useAuth } from "./useAuth";
import { useSonioxKeyPrefetch } from "./useSonioxKeyPrefetch";
import { supabase } from "../lib/supabase";
import {
  SONIOX_API_KEY_PROTOCOL,
  SONIOX_LANGUAGE_HINTS,
  SONIOX_NUM_CHANNELS,
  SONIOX_SESSION_EXPIRED_ERROR_TYPE,
  SONIOX_WEBSOCKET_URL,
  SONIOX_ENDPOINT_TOKEN,
  type SonioxSessionConfig,
  type SonioxWebSocketMessage,
  type SonioxToken,
} from "../lib/soniox";

import {
  INITIAL_TRANSCRIPT_STATE,
  SPEAKER_COLORS,
  type TranscriptSegment,
  type TranscriptState,
  type Speaker,
} from "../lib/transcript";
import {
  AUDIO_QUALITY_FORMAT,
  AUDIO_QUALITY_SAMPLE_RATE,
  DEFAULT_AUDIO_QUALITY_MODE,
  NOISE_GATE_LEVEL_METER_MIN_DB,
  type AudioQualityMode,
} from "../audio/constants";
import { DEFAULT_TUNING, type TuningSettings } from "../lib/tuning";
import {
  SessionLatencyTracker,
  type LatencySnapshot,
} from "../lib/latencyStats";
import type { AudioCaptureError, AudioCaptureStatus } from "../audio/types";


/**
 * Caps how many final tokens we keep in memory/rebuild on each message.
 * Without this, a long (10-30+ min) session would make `rebuildTranscriptState`
 * reprocess an ever-growing array on every WebSocket message, causing
 * progressively worse latency/battery drain on mobile. Older tokens beyond
 * this window are dropped — per product decision, only recent transcript
 * context matters, nothing is persisted anyway (see .clinerules section 6).
 * ~600 tokens covers several minutes of continuous speech.
 */
const MAX_FINAL_TOKENS = 600;


export type TranscriptionStatus =
  | "idle"
  | "connecting"
  | "recording"
  | "stopping"
  | "error";

interface UseSonioxTranscriptionResult {
  status: TranscriptionStatus;
  transcript: TranscriptState;
  error: string | null;
  audioError: AudioCaptureError | null;
  /** Native mic sample rate (Hz) while recording — diagnostics only. */
  nativeSampleRate: number | null;
  /**
   * Latency measured during the current/last session (refreshed ~1x/s, kept
   * after Stop so it can be read) — diagnostics for the test build only.
   */
  latency: LatencySnapshot | null;
  /**
   * `audioQualityMode` ("normal" by default, or "low_bandwidth" for weak
   * signal networks — see AUDIO_QUALITY_* in ../audio/constants.ts) is
   * baked into both the AudioWorklet's output encoding AND the Soniox
   * session config sent once at WS open — cannot be switched mid-session.
   */
  start: (
    audioQualityMode?: AudioQualityMode,
    tuning?: TuningSettings,
  ) => Promise<void>;
  stop: () => void;
  /** Current live mic input level (dBFS), for the sensitivity slider's level meter. */
  micLevelDb: number;
  /** Live-updates the noise gate ("sensitivity") — 0 = off, 1 = aggressive. */
  setNoiseGateAmount: (amount: number) => void;
}


/**
 * Session-long speaker -> color assignment. Must outlive the token window:
 * `MAX_FINAL_TOKENS` drops old tokens, and deriving colors from "first
 * appearance among kept tokens" (the old approach) re-shuffled every color
 * whenever the oldest speaker fell out of the window. With >4 ids (noisy pub:
 * neighbours/noise get ids 3, 4, 5...) the 4 colors also cycled, so two
 * active people ended up with the same border and looked like one bubble.
 */
interface SpeakerRegistry {
  speakers: Record<string, Speaker>;
  /** Per color: latest token end (audio ms) seen in that color, -Infinity = never used. */
  colorLastUsedMs: number[];
}

function createSpeakerRegistry(): SpeakerRegistry {
  return {
    speakers: {},
    colorLastUsedMs: SPEAKER_COLORS.map(() => Number.NEGATIVE_INFINITY),
  };
}

/**
 * Least-recently-used color: the first 4 speakers get colors 1-4 in order;
 * a 5th id takes the color of whoever has been silent the longest instead of
 * blindly colliding with an active speaker (`index % 4`).
 */
function pickLeastRecentlyUsedColor(registry: SpeakerRegistry): number {
  let best = 0;
  for (let i = 1; i < registry.colorLastUsedMs.length; i++) {
    if (registry.colorLastUsedMs[i] < registry.colorLastUsedMs[best]) {
      best = i;
    }
  }
  return best;
}

/**
 * Rebuilds the TranscriptState from all cumulative final tokens and the latest non-final tokens.
 * Since Soniox guarantees final tokens are sent stream-once and non-final tokens are the active tail,
 * sorting them chronologically and partitioning into speaker-consecutive segments fully resolves out-of-order
 * finalization/segment duplication issues.
 *
 * Mutates `registry` (assigns colors to new speaker ids, tracks color usage),
 * so call it outside a state updater — StrictMode runs updaters twice.
 */
function rebuildTranscriptState(
  finalTokens: SonioxToken[],
  nonFinalTokens: SonioxToken[],
  registry: SpeakerRegistry,
): TranscriptState {
  const combined = [...finalTokens, ...nonFinalTokens];

  combined.sort((a, b) => {
    const startA = a.start_ms ?? 0;
    const startB = b.start_ms ?? 0;
    if (startA !== startB) {
      return startA - startB;
    }
    const endA = a.end_ms ?? 0;
    const endB = b.end_ms ?? 0;
    return endA - endB;
  });

  const segments: TranscriptSegment[] = [];
  const { speakers, colorLastUsedMs } = registry;

  for (let tokenIndex = 0; tokenIndex < combined.length; tokenIndex++) {
    const token = combined[tokenIndex];
    const speakerId = token.speaker ?? null;

    if (speakerId) {
      let speaker = speakers[speakerId];
      if (!speaker) {
        speaker = {
          id: speakerId,
          label: `Mluvčí ${Object.keys(speakers).length + 1}`,
          colorIndex: pickLeastRecentlyUsedColor(registry),
        };
        speakers[speakerId] = speaker;
      }
      const tokenEndMs = token.end_ms ?? token.start_ms ?? 0;
      if (tokenEndMs > colorLastUsedMs[speaker.colorIndex]) {
        colorLastUsedMs[speaker.colorIndex] = tokenEndMs;
      }
    }

    let lastSegment = segments[segments.length - 1];

    if (!lastSegment || lastSegment.speakerId !== speakerId) {
      const segmentId = `${speakerId ?? "unknown"}-${token.start_ms ?? `idx-${tokenIndex}`}`;
      lastSegment = {
        id: segmentId,
        speakerId,
        finalText: "",
        nonFinalText: "",
      };
      segments.push(lastSegment);
    }

    if (token.is_final) {
      lastSegment.finalText += token.text;
    } else {
      lastSegment.nonFinalText += token.text;
    }
  }

  // Copy: the registry keeps mutating, rendered state must not.
  return { segments, speakers: { ...speakers } };
}


/**
 * Owns the Soniox realtime WebSocket session: fetches a short-lived key via
 * the Supabase Edge Function, opens the connection, configures the
 * session (Czech, diarization on), streams mic audio from
 * `useAudioCapture`, and maps incoming tokens into `TranscriptState`.
 *
 * Nothing here is persisted — transcript state resets on refresh, by
 * design (see .clinerules section 6).
 */
export function useSonioxTranscription(): UseSonioxTranscriptionResult {
  const { user } = useAuth();
  const { takeKey } = useSonioxKeyPrefetch();
  const [status, setStatus] = useState<TranscriptionStatus>("idle");
  const [transcript, setTranscript] = useState<TranscriptState>(
    INITIAL_TRANSCRIPT_STATE,
  );
  const [error, setError] = useState<string | null>(null);
  const [micLevelDb, setMicLevelDb] = useState(NOISE_GATE_LEVEL_METER_MIN_DB);
  const [latency, setLatency] = useState<LatencySnapshot | null>(null);

  // Refs, not state: updated on every chunk/message, published to `latency`
  // only once a second so measuring doesn't cause extra renders.
  const latencyTrackerRef = useRef<SessionLatencyTracker | null>(null);
  const latencyIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const socketRef = useRef<WebSocket | null>(null);
  const finalTokensRef = useRef<SonioxToken[]>([]);
  const speakerRegistryRef = useRef<SpeakerRegistry>(createSpeakerRegistry());
  const keepAliveIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startTimeRef = useRef<number | null>(null);
  // Buffers PCM chunks that arrive before the WS is open/configured.
  const pendingChunksRef = useRef<ArrayBuffer[]>([]);
  const isSessionConfiguredRef = useRef(false);
  // Bumped by every `start()` and `stop()`. A `start()` that is still awaiting
  // (key fetch) compares its own id afterwards and bails out if a Stop or a
  // newer Start happened meanwhile — otherwise it would open a socket nobody
  // owns anymore, and Soniox bills a stream for as long as it stays open.
  const sessionIdRef = useRef(0);
  // Mirrors `status` for the visibility/pagehide handlers below, so that
  // effect doesn't need `status` as a dependency (which would otherwise
  // force it to re-subscribe its DOM listeners on every status change).
  const statusRef = useRef<TranscriptionStatus>(status);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);


  const sendOrBuffer = useCallback((chunk: ArrayBuffer) => {
    const tracker = latencyTrackerRef.current;
    if (tracker) {
      tracker.onChunk(performance.now());
    }
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN && isSessionConfiguredRef.current) {
      socket.send(chunk);
    } else {
      pendingChunksRef.current.push(chunk);
    }
  }, []);

  const audioCapture = useAudioCapture({
    onPcmChunk: sendOrBuffer,
    onLevel: setMicLevelDb,
  });
  // The hook returns a new object on every render (~10x/s from the level
  // meter), its functions are stable. Depend on the functions, otherwise
  // `stop` changes every time and the visibility/pagehide listeners below
  // are re-subscribed with it.
  const { start: startCapture, stop: stopCapture } = audioCapture;


  const closeSocket = useCallback(() => {
    if (keepAliveIntervalRef.current) {
      clearInterval(keepAliveIntervalRef.current);
      keepAliveIntervalRef.current = null;
    }
    if (latencyIntervalRef.current) {
      clearInterval(latencyIntervalRef.current);
      latencyIntervalRef.current = null;
    }
    // Last reading stays on screen after Stop (until the next Start).
    if (latencyTrackerRef.current) {
      setLatency(latencyTrackerRef.current.snapshot());
    }
    const socket = socketRef.current;
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      if (
        socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING
      ) {
        socket.close();
      }
    }
    socketRef.current = null;
    isSessionConfiguredRef.current = false;
    pendingChunksRef.current = [];
  }, []);

  /**
   * Calculates the just-finished session's duration from `startTimeRef`
   * and logs it to `usage_sessions`. Shared between the manual `stop()`
   * path and unexpected/server-initiated terminations (e.g. the
   * `max_session_duration_seconds` cutoff below) so usage stats stay
   * accurate no matter how the session ended.
   */
  const logUsageSession = useCallback(() => {
    if (!startTimeRef.current) return;

    const durationMs = Date.now() - startTimeRef.current;
    const durationSeconds = durationMs / 1000;
    startTimeRef.current = null; // Clear to prevent double logging

    // $0.037846 total cost / 0.46 hours = $0.0822739 USD/hour
    const COST_PER_HOUR = 0.0822739;
    const costUsd = (durationSeconds / 3600) * COST_PER_HOUR;

    if (user?.id && durationSeconds >= 1) {
      supabase
        .from("usage_sessions")
        .insert({
          user_id: user.id,
          duration_seconds: durationSeconds,
          cost_usd: parseFloat(costUsd.toFixed(8)),
        })
        .then(({ error }) => {
          if (error) {
            console.error("Failed to log usage session:", error);
          }
        });
    }
  }, [user]);

  /**
   * Full cleanup for sessions that end WITHOUT the user pressing stop:
   * the Soniox `max_session_duration_seconds` cutoff (see `soniox-token`
   * Edge Function) or an unexpected network/socket drop. Without this,
   * the mic (`MediaStreamTrack`) would keep running — and the browser/OS
   * recording indicator would stay lit — even though transcription has
   * already stopped server-side, since `audioCapture.stop()` would never
   * get called. Mirrors what `stop()` does, minus the "finalize" message
   * (the socket is already gone/gone-away, sending on it is pointless).
   */
  const handleUnexpectedTermination = useCallback(
    (message: string) => {
      stopCapture();
      logUsageSession();
      setError(message);
      setStatus("error");
      closeSocket();
    },
    [stopCapture, logUsageSession, closeSocket],
  );

  const stop = useCallback(() => {
    sessionIdRef.current++;
    setStatus((prev) => (prev === "idle" ? prev : "stopping"));
    stopCapture();

    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      try {
        // Send a manual finalization command so outstanding words in the last segment are committed
        socket.send(JSON.stringify({ type: "finalize" }));
      } catch {
        // Safe fallback in case of write/network failures
      }
    }

    logUsageSession();

    if (stopTimeoutRef.current) {
      clearTimeout(stopTimeoutRef.current);
    }
    // Give Soniox servers 300ms to send the finalized tokens before cleaning up
    stopTimeoutRef.current = setTimeout(() => {
      closeSocket();
      setStatus("idle");
      stopTimeoutRef.current = null;
    }, 300);
  }, [stopCapture, closeSocket, logUsageSession]);

  /**
   * Auto-stops an active session when the app is backgrounded (tab hidden,
   * app switched away from, phone locked) or the page is being torn down.
   *
   * Without this, backgrounding leaves the Soniox WebSocket open — iOS may
   * suspend the AudioContext (no more audio sent, see useAudioCapture's own
   * visibilitychange handling) while our keepalive pings and the WS itself
   * keep the session alive server-side, silently burning Soniox
   * credit/session time until the 30-minute `max_session_duration_seconds`
   * cutoff (see soniox-token Edge Function) — exactly the "phantom long
   * session" behavior reported in usage stats. Reusing `stop()` (rather
   * than a bespoke cleanup) keeps this on the same, already-correct code
   * path: mic released, Soniox "finalize" sent, and `logUsageSession()`
   * records the real elapsed duration instead of a wall-clock time that
   * kept ticking while nothing was actually being transcribed.
   */
  useEffect(() => {
    function stopIfActive() {
      if (statusRef.current === "connecting" || statusRef.current === "recording") {
        stop();
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        stopIfActive();
      }
    }

    // `pagehide` fires on actual navigation/tab close/app termination —
    // covers cases `visibilitychange` may miss (e.g. iOS killing the page
    // outright rather than just hiding it).
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", stopIfActive);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", stopIfActive);
    };
  }, [stop]);


  const start = useCallback(async (
    audioQualityMode: AudioQualityMode = DEFAULT_AUDIO_QUALITY_MODE,
    tuning: TuningSettings = DEFAULT_TUNING,
  ) => {
    const sessionId = ++sessionIdRef.current;

    // Tapping Start right after Stop: the previous Stop's 300 ms timer would
    // otherwise close the socket opened below. Also drop any leftover socket
    // (e.g. one from a previous failed start) so two never exist at once.
    if (stopTimeoutRef.current) {
      clearTimeout(stopTimeoutRef.current);
      stopTimeoutRef.current = null;
    }
    closeSocket();

    setError(null);
    setTranscript(INITIAL_TRANSCRIPT_STATE);
    finalTokensRef.current = [];
    speakerRegistryRef.current = createSpeakerRegistry();
    setStatus("connecting");

    // Fresh measurement per session; the clock starts at the tap.
    const latencyTracker = new SessionLatencyTracker(
      tuning.chunkMs,
      performance.now(),
    );
    latencyTrackerRef.current = latencyTracker;
    setLatency(null);
    if (latencyIntervalRef.current) clearInterval(latencyIntervalRef.current);
    latencyIntervalRef.current = setInterval(() => {
      setLatency(latencyTracker.snapshot());
    }, 1000);

    try {
      // Kick off mic capture and the Soniox temporary-key fetch in
      // parallel — starting the mic as early as possible (right after the
      // user's tap) minimizes the window where speech happens before
      // we're actually recording. PCM chunks that arrive before the
      // WebSocket is open/configured are safely buffered in
      // `pendingChunksRef` and flushed once the session is ready, so no
      // audio is lost either way.
      const audioCapturePromise = startCapture(audioQualityMode, tuning);

      // Usually resolves instantly — the key was prefetched on page load.
      const { apiKey } = await takeKey();

      // Stop (or a newer Start) happened while the key was being fetched:
      // don't open a socket for a session that no longer exists.
      if (sessionIdRef.current !== sessionId) return;

      // An invalid key doesn't fail the handshake: the socket opens and an
      // error message follows, handled in `onmessage` like any other error.
      const socket = new WebSocket(SONIOX_WEBSOCKET_URL, [
        SONIOX_API_KEY_PROTOCOL,
        apiKey,
      ]);
      socket.binaryType = "arraybuffer";
      socketRef.current = socket;

      socket.onopen = () => {
        const config: SonioxSessionConfig = {
          // Model is a tuning toggle (v5 vs v6), see SONIOX_MODELS in lib/tuning.ts.
          model: tuning.model,
          audio_format: AUDIO_QUALITY_FORMAT[audioQualityMode],
          sample_rate: AUDIO_QUALITY_SAMPLE_RATE[audioQualityMode],
          num_channels: SONIOX_NUM_CHANNELS,
          language_hints: [...SONIOX_LANGUAGE_HINTS],
          // Strict Czech is on by default; the panel can turn it off for
          // conversations with English (see strictLanguageHints in lib/tuning.ts).
          language_hints_strict: tuning.strictLanguageHints,
          enable_speaker_diarization: true,
          ...(tuning.endpointDetection
            ? {
                enable_endpoint_detection: true,
                max_endpoint_delay_ms: tuning.endpointDelayMs,
                endpoint_sensitivity: tuning.endpointSensitivity,
              }
            : {}),
        };
        socket.send(JSON.stringify(config));
        latencyTracker.onConfigSent(performance.now());
        isSessionConfiguredRef.current = true;

        for (const chunk of pendingChunksRef.current) {
          socket.send(chunk);
        }
        pendingChunksRef.current = [];

        // Connection Keep-Alive: send a ping every 10 seconds to keep mobile networks active
        if (keepAliveIntervalRef.current) {
          clearInterval(keepAliveIntervalRef.current);
        }
        keepAliveIntervalRef.current = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "keepalive" }));
          }
        }, 10000);
      };

      socket.onmessage = (event: MessageEvent<string>) => {
        const receivedAt = performance.now();
        let message: SonioxWebSocketMessage;
        try {
          message = JSON.parse(event.data);
        } catch {
          return;
        }

        if (message.error_message) {
          const friendlyMessage =
            message.error_type === SONIOX_SESSION_EXPIRED_ERROR_TYPE
              ? "Přepis byl automaticky zastaven po 60 minutách (bezpečnostní limit)."
              : message.error_message;
          handleUnexpectedTermination(friendlyMessage);
          return;
        }


        setStatus((prev) => {
          if (prev === "connecting") {
            startTimeRef.current = Date.now();
            return "recording";
          }
          return prev;
        });

        // Drop endpoint markers — control tokens, not speech.
        const tokens = (message.tokens ?? []).filter(
          (t) => t.text !== SONIOX_ENDPOINT_TOKEN,
        );
        latencyTracker.onMessage(
          receivedAt,
          tokens,
          message.total_audio_proc_ms,
        );
        const newFinalTokens = tokens.filter((t) => t.is_final);
        const nonFinalTokens = tokens.filter((t) => !t.is_final);

        if (newFinalTokens.length > 0) {
          const updated = [...finalTokensRef.current, ...newFinalTokens];
          // Prune oldest final tokens beyond the cap so rebuildTranscriptState
          // keeps operating on a bounded array regardless of session length.
          finalTokensRef.current =
            updated.length > MAX_FINAL_TOKENS
              ? updated.slice(updated.length - MAX_FINAL_TOKENS)
              : updated;
        }


        setTranscript(
          rebuildTranscriptState(
            finalTokensRef.current,
            nonFinalTokens,
            speakerRegistryRef.current,
          ),
        );
      };

      socket.onerror = () => {
        handleUnexpectedTermination("Spojení se Soniox serverem selhalo.");
      };

      // Fires for genuinely unexpected closes only — our own `closeSocket()`
      // (used by `stop()` and the error paths above) always nulls out
      // `onclose` before calling `socket.close()`, so it never re-enters
      // here. A network drop/server-side close reaching this handler means
      // `audioCapture.stop()` was never called yet — do it now so the mic
      // doesn't keep running (and the OS recording indicator lit) after
      // the transcript has silently died.
      socket.onclose = () => {
        isSessionConfiguredRef.current = false;
        handleUnexpectedTermination("Spojení se Soniox serverem bylo neočekávaně přerušeno.");
      };


      const micRunning = await audioCapturePromise;

      // Mic denied/failed: no audio will ever come, but the socket opened in
      // parallel is already a billed stream (kept alive by pings for up to
      // 60 min). Close it. The mic error itself is shown via `audioError`.
      // Skipped if Stop/a newer Start took over, they own the socket now.
      if (!micRunning && sessionIdRef.current === sessionId) {
        closeSocket();
        setStatus("error");
      }
    } catch (err) {
      closeSocket();
      stopCapture();
      setError((err as Error).message);
      setStatus("error");
    }
  }, [startCapture, stopCapture, closeSocket, handleUnexpectedTermination, takeKey]);



  useEffect(() => {
    return () => {
      if (stopTimeoutRef.current) {
        clearTimeout(stopTimeoutRef.current);
      }
      closeSocket();
    };
  }, [closeSocket]);

  const combinedStatus: TranscriptionStatus =
    audioCapture.status === "error" ? "error" : status;

  return {
    status: combinedStatus,
    transcript,
    error,
    audioError: audioCapture.error,
    nativeSampleRate: audioCapture.nativeSampleRate,
    latency,
    start,
    stop,
    micLevelDb,
    setNoiseGateAmount: audioCapture.setNoiseGateAmount,
  };
}


export type { AudioCaptureStatus };

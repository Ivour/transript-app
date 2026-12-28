import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAudioCapture } from "./useAudioCapture";
import { useAuth } from "./useAuth";
import { useSonioxKeyPrefetch } from "./useSonioxKeyPrefetch";
import { supabase } from "../lib/supabase";
import {
  SONIOX_API_KEY_PROTOCOL,
  SONIOX_CONTROL_TOKENS,
  SONIOX_LANGUAGE_HINTS,
  SONIOX_MODEL,
  SONIOX_NUM_CHANNELS,
  SONIOX_SESSION_EXPIRED_ERROR_TYPE,
  SONIOX_WEBSOCKET_URL,
  type SonioxSessionConfig,
  type SonioxWebSocketMessage,
  type SonioxToken,
} from "../lib/soniox";

import {
  INITIAL_TRANSCRIPT_STATE,
  createSpeakerRegistry,
  pruneFinalTokens,
  rebuildTranscriptState,
  type SpeakerFilter,
  type SpeakerRegistry,
  type TranscriptState,
} from "../lib/transcript";
import {
  AUDIO_QUALITY_FORMAT,
  AUDIO_QUALITY_SAMPLE_RATE,
  DEFAULT_AUDIO_QUALITY_MODE,
  type AudioQualityMode,
} from "../audio/constants";
import { DEFAULT_TUNING, type TuningSettings } from "../lib/tuning";
import { SessionLatencyTracker } from "../lib/latencyStats";
import { createMicLevelStore, type MicLevelStore } from "../lib/micLevel";
import type {
  AudioCaptureError,
  AudioCaptureStatus,
  MicInfo,
} from "../audio/types";


export type TranscriptionStatus =
  | "idle"
  | "connecting"
  | "recording"
  | "stopping"
  | "error";

interface UseSonioxTranscriptionResult {
  status: TranscriptionStatus;
  /** Everybody Soniox heard, regardless of `speakerFilter`. */
  transcript: TranscriptState;
  /** Manual speaker filter, `null` = everybody. Reset by every Start. */
  speakerFilter: SpeakerFilter;
  setSpeakerFilter: (filter: SpeakerFilter) => void;
  error: string | null;
  audioError: AudioCaptureError | null;
  /** Mic in use, see `useAudioCapture`. */
  mic: MicInfo | null;
  /**
   * Median word -> text delay (ms) of the current/last session. Refreshed
   * ~1x/s, kept after Stop so it can be read.
   */
  latencyMs: number | null;
  /**
   * `audioQualityMode` ("normal" by default, or "low_bandwidth" for weak
   * signal networks — see AUDIO_QUALITY_* in ../audio/constants.ts) is
   * baked into both the AudioWorklet's output encoding AND the Soniox
   * session config sent once at WS open — cannot be switched mid-session.
   * The same goes for `contextTerms`, the user's own words for Soniox.
   */
  start: (
    audioQualityMode?: AudioQualityMode,
    tuning?: TuningSettings,
    contextTerms?: string[],
  ) => Promise<void>;
  stop: () => void;
  /**
   * Live mic input level (dBFS) for the sensitivity slider's level meter. A
   * store, not a value: it changes ~10x/s and must not re-render the page.
   */
  micLevel: MicLevelStore;
  /** Live-updates the noise gate ("sensitivity") — 0 = off, 1 = aggressive. */
  setNoiseGateAmount: (amount: number) => void;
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
  const queryClient = useQueryClient();
  const { takeKey } = useSonioxKeyPrefetch();
  const [status, setStatus] = useState<TranscriptionStatus>("idle");
  const [transcript, setTranscript] = useState<TranscriptState>(
    INITIAL_TRANSCRIPT_STATE,
  );
  const [error, setError] = useState<string | null>(null);
  const [micLevel] = useState(createMicLevelStore);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  // Refs, not state: updated on every chunk/message, published to `latencyMs`
  // only once a second so measuring doesn't cause extra renders.
  const latencyTrackerRef = useRef<SessionLatencyTracker | null>(null);
  const latencyIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const socketRef = useRef<WebSocket | null>(null);
  const finalTokensRef = useRef<SonioxToken[]>([]);
  const speakerRegistryRef = useRef<SpeakerRegistry>(createSpeakerRegistry());

  // State for rendering, ref for `onmessage` (its closure is as old as the
  // tap on Start). Always written together, here.
  const [speakerFilter, setSpeakerFilterState] = useState<SpeakerFilter>(null);
  const speakerFilterRef = useRef<SpeakerFilter>(null);
  const setSpeakerFilter = useCallback((filter: SpeakerFilter) => {
    speakerFilterRef.current = filter;
    setSpeakerFilterState(filter);
  }, []);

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
    onLevel: micLevel.set,
  });
  // The hook returns a new object on every render (several per second while
  // text arrives), its functions are stable. Depend on the functions, otherwise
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
      setLatencyMs(latencyTrackerRef.current.wordToTextMs());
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
   * path, leaving the page and unexpected/server-initiated terminations
   * (e.g. the `max_session_duration_seconds` cutoff below) so usage stats
   * stay accurate no matter how the session ended.
   */
  const logUsageSession = useCallback(() => {
    if (!startTimeRef.current) return;

    const durationMs = Date.now() - startTimeRef.current;
    const durationSeconds = durationMs / 1000;
    startTimeRef.current = null; // Clear to prevent double logging

    // Soniox list price for stt-rt-v6 (soniox.com/pricing, 2026-12-28), USD.
    // About half is for the open stream, half for the recognized text, so a
    // session with long pauses really costs less than this estimate.
    const COST_PER_HOUR = 0.12;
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
            return;
          }
          // UsagePage may have loaded its list before this row was saved
          // (leaving straight to it) or still have it cached.
          void queryClient.invalidateQueries({ queryKey: ["usage-sessions"] });
        });
    }
  }, [user, queryClient]);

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
   * credit/session time until the 60-minute `max_session_duration_seconds`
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
    contextTerms: string[] = [],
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
    // Soniox numbers speakers from 1 again: the old ids mean other people now.
    setSpeakerFilter(null);
    setStatus("connecting");

    // Fresh measurement per session.
    const latencyTracker = new SessionLatencyTracker(tuning.chunkMs);
    latencyTrackerRef.current = latencyTracker;
    setLatencyMs(null);
    if (latencyIntervalRef.current) clearInterval(latencyIntervalRef.current);
    latencyIntervalRef.current = setInterval(() => {
      setLatencyMs(latencyTracker.wordToTextMs());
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
          model: SONIOX_MODEL,
          audio_format: AUDIO_QUALITY_FORMAT[audioQualityMode],
          sample_rate: AUDIO_QUALITY_SAMPLE_RATE[audioQualityMode],
          num_channels: SONIOX_NUM_CHANNELS,
          language_hints: [...SONIOX_LANGUAGE_HINTS],
          // Strict Czech is on by default; the panel can turn it off for
          // conversations with English (see strictLanguageHints in lib/tuning.ts).
          language_hints_strict: tuning.strictLanguageHints,
          // No endpoint detection on purpose: it only makes text final sooner
          // (not appear sooner) and lowers diarization accuracy.
          enable_speaker_diarization: true,
          ...(contextTerms.length > 0 && { context: { terms: contextTerms } }),
        };
        socket.send(JSON.stringify(config));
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

        const tokens = (message.tokens ?? []).filter(
          (t) => !SONIOX_CONTROL_TOKENS.has(t.text),
        );
        latencyTracker.onMessage(receivedAt, tokens);
        const newFinalTokens = tokens.filter((t) => t.is_final);
        const nonFinalTokens = tokens.filter((t) => !t.is_final);

        if (newFinalTokens.length > 0) {
          // Drop the oldest bubbles beyond the cap so rebuildTranscriptState
          // keeps operating on a bounded array regardless of session length.
          finalTokensRef.current = pruneFinalTokens(
            [...finalTokensRef.current, ...newFinalTokens],
            speakerFilterRef.current,
          );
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
  }, [startCapture, stopCapture, closeSocket, handleUnexpectedTermination, takeKey, setSpeakerFilter]);



  // Leaving the page (to /words, /usage) ends the session; the mic is
  // released by `useAudioCapture`'s own unmount cleanup.
  const endSessionOnUnmount = useEffectEvent(() => {
    // A Start still waiting for the key must not open a socket anymore.
    sessionIdRef.current++;
    if (stopTimeoutRef.current) {
      clearTimeout(stopTimeoutRef.current);
    }
    logUsageSession();
    closeSocket();
  });
  // Effect event + no dependencies on purpose: `logUsageSession` changes with
  // `user`, which gets a new identity on every token refresh. As a dependency
  // it would run this cleanup, and so kill the session, mid-conversation.
  useEffect(() => () => endSessionOnUnmount(), []);

  const combinedStatus: TranscriptionStatus =
    audioCapture.status === "error" ? "error" : status;

  return {
    status: combinedStatus,
    transcript,
    speakerFilter,
    setSpeakerFilter,
    error,
    audioError: audioCapture.error,
    mic: audioCapture.mic,
    latencyMs,
    start,
    stop,
    micLevel,
    setNoiseGateAmount: audioCapture.setNoiseGateAmount,
  };
}


export type { AudioCaptureStatus };

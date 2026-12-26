import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { useSonioxTranscription } from "../hooks/useSonioxTranscription";
import { useWakeLock } from "../hooks/useWakeLock";
import { useTheme } from "../hooks/useTheme";
import AppHeader from "../components/AppHeader";
import RecordButton from "../components/RecordButton";
import TranscriptView from "../components/TranscriptView";
import { SpeakerButton, SpeakerPanel } from "../components/SpeakerPicker";
import LevelFilter from "../components/LevelFilter";
import FontSizeControl from "../components/FontSizeControl";
import TuningPanel from "../components/TuningPanel";
import { Moon, Signal, Sun } from "lucide-react";
import {
  DEFAULT_AUDIO_QUALITY_MODE,
  DEFAULT_NOISE_GATE_AMOUNT,
  type AudioQualityMode,
} from "../audio/constants";
import { cn } from "../lib/cn";
import {
  applySpeakerFilter,
  isHiddenSpeakerTalking,
  listSpeakers,
  toggleSpeaker,
} from "../lib/transcript";
import { DEFAULT_TUNING, type TuningSettings } from "../lib/tuning";

/** Round 48px dock button (theme, weak signal). */
const roundButtonClassName =
  "grid size-12 flex-none place-items-center rounded-full bg-glass-strong text-ink focus-ring disabled:opacity-50";

/**
 * Main screen: live diarized transcription. Composes
 * `useSonioxTranscription` (audio capture + Soniox WS + transcript state)
 * with presentational components only — see .clinerules section 10.
 */
export default function TranscribePage() {
  const { signOut } = useAuth();
  const {
    status,
    transcript,
    speakerFilter,
    setSpeakerFilter,
    error,
    audioError,
    nativeSampleRate,
    latency,
    start,
    stop,
    micLevelDb,
    setNoiseGateAmount,
  } = useSonioxTranscription();

  // Intentionally NOT persisted (localStorage/etc.) — resets to "off" on
  // every fresh page load, per product decision.
  const [noiseGateAmount, setNoiseGateAmountState] = useState(
    DEFAULT_NOISE_GATE_AMOUNT,
  );

  const handleNoiseGateAmountChange = (amount: number) => {
    setNoiseGateAmountState(amount);
    setNoiseGateAmount(amount);
  };

  // Session-only — always starts dark, never persisted (see useTheme).
  const { theme, toggleTheme } = useTheme();

  // "Weak signal" toggle — session-only, always resets to "normal" on
  // page load, same convention as dark mode/font size (see .clinerules).
  // Must be chosen BEFORE connecting: it's baked into the Soniox session
  // config and the AudioWorkletNode at construction time (see
  // useSonioxTranscription/useAudioCapture), so it's locked once a
  // session is starting/active and only editable while idle (or after an
  // error, before retrying).
  const [audioQualityMode, setAudioQualityMode] = useState<AudioQualityMode>(
    DEFAULT_AUDIO_QUALITY_MODE,
  );
  const canChangeAudioQualityMode = status === "idle" || status === "error";

  // Tuning panel values (session-only, never persisted): every page load
  // starts with DEFAULT_TUNING. Read synchronously in the tap handler.
  const [tuning, setTuning] = useState<TuningSettings>(DEFAULT_TUNING);

  const [isSpeakerPanelOpen, setIsSpeakerPanelOpen] = useState(false);

  const handleStart = () => {
    // Otherwise it would pop up by itself with the next session's 2nd speaker.
    setIsSpeakerPanelOpen(false);
    void start(audioQualityMode, tuning);
  };

  // Manual speaker filter (hide a TV in the background): only a view on the
  // full transcript, so it applies to older text too and can be undone.
  // Memoized: the page re-renders ~10x/s for the mic level meter.
  const visibleTranscript = useMemo(
    () => applySpeakerFilter(transcript, speakerFilter),
    [transcript, speakerFilter],
  );
  const speakers = useMemo(
    () => listSpeakers(transcript, speakerFilter),
    [transcript, speakerFilter],
  );
  const canPickSpeakers = speakers.length > 1;
  const handleToggleSpeaker = useCallback(
    (speakerId: string) =>
      setSpeakerFilter(toggleSpeaker(speakerFilter, speakers, speakerId)),
    [speakerFilter, speakers, setSpeakerFilter],
  );
  const handleShowAllSpeakers = useCallback(
    () => setSpeakerFilter(null),
    [setSpeakerFilter],
  );

  const mainContainerRef = useRef<HTMLElement | null>(null);
  const prevScrollHeightRef = useRef<number>(0);

  useWakeLock(status === "connecting" || status === "recording");

  // Smart Auto-Scroll: scroll to bottom when new transcripts arrive,
  // but only if the user was already near the bottom of the previous content height (threshold 150px).
  // Layout effect, not a passive one: it runs before the browser paints, so a
  // word that wraps onto a new line is scrolled into view in the same frame.
  // With `useEffect` that line was first painted under the dock and only
  // scrolled up one frame (~17 ms) later.
  useLayoutEffect(() => {
    const container = mainContainerRef.current;
    if (!container) return;

    const prevScrollHeight = prevScrollHeightRef.current;
    const threshold = 150;
    const wasNearBottom =
      prevScrollHeight === 0 ||
      prevScrollHeight - container.scrollTop - container.clientHeight <=
        threshold;

    if (wasNearBottom) {
      container.scrollTop = container.scrollHeight;
    }

    prevScrollHeightRef.current = container.scrollHeight;
  }, [visibleTranscript]);

  const isLowSignal = audioQualityMode === "low_bandwidth";

  return (
    // `data-signal="low"` swaps the glass surfaces for solid ones and drops
    // the ambient glow (see `.glass` in index.css).
    // `fixed inset-0`, not `h-dvh`: a fixed box always fills the viewport
    // (100dvh was once short after a PWA launch, see the status-bar meta in
    // index.html) and the page can't be scrolled/bounced.
    <div
      className="ll-app fixed inset-0 overflow-hidden text-ink"
      data-signal={isLowSignal ? "low" : "ok"}
    >
      <AppHeader
        onSignOut={() => void signOut()}
        speakerButton={
          canPickSpeakers && (
            <SpeakerButton
              speakers={speakers}
              isFiltered={speakerFilter !== null}
              isHiddenTalking={
                status === "recording" &&
                isHiddenSpeakerTalking(transcript, speakerFilter)
              }
              isOpen={isSpeakerPanelOpen}
              onClick={() => setIsSpeakerPanelOpen((prev) => !prev)}
            />
          )
        }
      />
      {canPickSpeakers && isSpeakerPanelOpen && (
        <SpeakerPanel
          speakers={speakers}
          isFiltered={speakerFilter !== null}
          onToggle={handleToggleSpeaker}
          onShowAll={handleShowAllSpeakers}
        />
      )}

      {isLowSignal && (
        <div className="pointer-events-none absolute inset-x-0 top-[calc(var(--safe-top)+--spacing(14))] z-10 flex justify-center">
          <span className="glass inline-flex h-8 items-center gap-2 rounded-full px-3 text-footnote text-warn-ink">
            <Signal className="size-4" strokeWidth={2.4} />
            Slabý signál
          </span>
        </div>
      )}

      {/* Cards sit at the bottom (TranscriptView's `mt-auto`) and scroll
          under the header and the dock; the padding keeps the newest card
          above the dock. */}
      {/* Bottom padding = dock height incl. the closed tuning row. */}
      <main
        ref={mainContainerRef}
        className="ll-feed flex h-full flex-col overflow-y-auto px-4 pt-[calc(var(--safe-top)+--spacing(25))] pb-[calc(var(--safe-bottom)+--spacing(57))]"
      >
        <TranscriptView
          transcript={visibleTranscript}
          showSpeakerId
          isFiltered={speakerFilter !== null}
        />
      </main>

      <div className="glass absolute inset-x-3 bottom-(--dock-bottom) z-10 flex flex-col gap-2.5 rounded-(--dock-radius) p-4">
        {(error || audioError) && (
          <p className="px-2 text-center text-footnote text-live">
            {audioError?.isPermissionDenied
              ? "Přístup k mikrofonu byl zamítnut. Povol ho v nastavení prohlížeče."
              : error || audioError?.message}
          </p>
        )}

        <TuningPanel
          tuning={tuning}
          onChange={setTuning}
          locked={!canChangeAudioQualityMode}
          nativeSampleRate={nativeSampleRate}
          latency={latency}
        />

        <LevelFilter
          amount={noiseGateAmount}
          onAmountChange={handleNoiseGateAmountChange}
          micLevelDb={micLevelDb}
        />

        <div className="flex items-center gap-2">
          <FontSizeControl />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              theme === "dark" ? "Přepnout na světlý motiv" : "Přepnout na tmavý motiv"
            }
            className={roundButtonClassName}
          >
            {theme === "dark" ? (
              <Moon className="size-5.5" />
            ) : (
              <Sun className="size-5.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() =>
              setAudioQualityMode(isLowSignal ? "normal" : "low_bandwidth")
            }
            aria-pressed={isLowSignal}
            disabled={!canChangeAudioQualityMode}
            aria-label="Režim pro slabý signál (nižší kvalita zvuku, méně dat)"
            title="Musí se zapnout před spuštěním přepisu"
            className={cn(
              roundButtonClassName,
              isLowSignal && "bg-warn text-on-warn",
            )}
          >
            <Signal className="size-5.5" strokeWidth={2.4} />
          </button>
          <RecordButton status={status} onStart={handleStart} onStop={stop} />
        </div>
      </div>
    </div>
  );
}

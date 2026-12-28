/**
 * Audio capture constants shared between `useAudioCapture` and the
 * AudioWorklet processor (`public/worklets/pcm-recorder-worklet.js`).
 *
 * Kept in sync with the Soniox session config in `src/lib/soniox.ts`
 * (SONIOX_SAMPLE_RATE / SONIOX_NUM_CHANNELS) — the worklet's output must
 * always match what we tell Soniox we're sending.
 */

/** Output sample rate the AudioWorklet resamples to — must match Soniox. */
export const TARGET_SAMPLE_RATE = 16_000;

/**
 * "Weak signal" mode — see `useSonioxTranscription`'s `start(audioQualityMode)`
 * and the switch in `SettingsPanel`. Must be chosen BEFORE connecting
 * (it's baked into the Soniox session config sent once at WS open, and
 * into the AudioWorkletNode's `processorOptions` at construction) — no
 * live mid-session switching, unlike the noise gate.
 *
 * Trades audio quality for ~4x lower outgoing bitrate: 8 kHz mono
 * `pcm_mulaw` (G.711 telephony standard, 64 kbps) instead of the default
 * 16 kHz mono `pcm_s16le` (256 kbps). Intended for 2G/EDGE-class networks
 * where the default bitrate can't sustain Soniox's real-time cadence
 * requirement (see .clinerules — Soniox docs: "send audio in real-time or
 * near real-time speed... prolonged lags may result in disconnection").
 */
export type AudioQualityMode = "normal" | "low_bandwidth";

/** Session-only default — always resets to "normal" on page load/refresh. */
export const DEFAULT_AUDIO_QUALITY_MODE: AudioQualityMode = "normal";

/** Sample rate (Hz) the AudioWorklet resamples to, per quality mode. */
export const AUDIO_QUALITY_SAMPLE_RATE: Record<AudioQualityMode, number> = {
  normal: TARGET_SAMPLE_RATE,
  low_bandwidth: 8_000,
};

/**
 * Raw PCM encoding per quality mode. Deliberately reused for BOTH the
 * AudioWorklet's output encoding (`processorOptions.audioFormat`, see
 * `pcm-recorder-worklet.js`) AND the Soniox `audio_format` session config
 * field (see `useSonioxTranscription`) — the string tokens are identical
 * on both sides (Soniox's raw-format names), so one source of truth
 * suffices instead of duplicating the mapping.
 */
export const AUDIO_QUALITY_FORMAT: Record<AudioQualityMode, "pcm_s16le" | "pcm_mulaw"> = {
  normal: "pcm_s16le",
  low_bandwidth: "pcm_mulaw",
};

/**
 * Size (in ms) of each PCM chunk posted from the worklet to the main
 * thread / sent over the WebSocket. Smaller = lower latency, higher
 * overhead. Lowered from 100 to 60 ms (2026-07) — ~17 msgs/s of ~1.9 KB
 * each instead of 10, a negligible network/CPU cost for ~40 ms less
 * mouth-to-text latency. Tune experimentally per .clinerules section 4.
 */
export const CHUNK_DURATION_MS = 60;

/**
 * The browser's built-in voice processing in getUserMedia: OFF. Always sent
 * explicitly: leaving a constraint out means the browser default, usually on.
 * - Echo cancellation: the app plays nothing back, so there is no echo to
 *   remove; on iOS it switches the mic into "voice processing" mode tuned
 *   for phone calls, which changes the voice's timbre.
 * - Noise suppression: Soniox is trained on noisy speech, while the phone's
 *   suppressor adds artifacts and mutes quieter voices. Both hurt the fine
 *   voice characteristics diarization relies on (two similar voices were
 *   merged into one speaker).
 * Noise suppression is only the default, `SettingsPanel` can turn it on (not
 * verified in a loud venue or with a Rode mic). Echo cancellation is fixed.
 */
export const MIC_ECHO_CANCELLATION = false;
export const MIC_NOISE_SUPPRESSION = false;

/**
 * Browser auto gain control: OFF (2026-10-11; before it was left to the
 * browser, usually on). AGC is built for calls: in a noisy venue it "pumps",
 * raising the gain in every pause so the next table comes up almost as loud
 * as the people talking — Soniox then transcribes them and hands out extra
 * speaker ids. Soniox needs no level normalization. Trade-off: a quiet, more
 * distant voice (friend across the table while the Rode is clipped on the
 * user) is not boosted either. Fixed, not in the settings (2026-12-28).
 */
export const MIC_AUTO_GAIN_CONTROL = false;

/** Path (served from `public/`) to the AudioWorklet module. */
export const PCM_RECORDER_WORKLET_URL = "/worklets/pcm-recorder-worklet.js";

/** Name the worklet module registers itself under via `registerProcessor`. */
export const PCM_RECORDER_PROCESSOR_NAME = "pcm-recorder";

/**
 * Noise gate ("sensitivity slider") tuning constants.
 *
 * The gate runs INSIDE the AudioWorklet (`public/worklets/pcm-recorder-worklet.js`),
 * before resampling, so it adds zero extra hops/latency to the audio path.
 * The slider's 0..1 "amount" is sent to the worklet as a live `AudioParam`
 * (see `NOISE_GATE_PARAM_NAME`) and mapped to a dB threshold there.
 *
 * IMPORTANT: `NOISE_GATE_MIN_THRESHOLD_DB`, `NOISE_GATE_MAX_THRESHOLD_DB` and
 * `NOISE_GATE_PARAM_NAME` are duplicated as plain-JS constants inside the
 * worklet file (which cannot import from `src/`, see its top-of-file
 * comment) — keep both in sync if you tune these values.
 */

/** Name of the AudioParam the worklet exposes for live threshold control. */
export const NOISE_GATE_PARAM_NAME = "noiseGateAmount";

/** Default slider value — gate fully open (bypassed), i.e. today's behavior. */
export const DEFAULT_NOISE_GATE_AMOUNT = 0;

/** dB threshold when the slider is barely above 0 — gentle gating. */
export const NOISE_GATE_MIN_THRESHOLD_DB = -50;

/**
 * dB threshold when the slider is at its max — aggressive gating.
 *
 * Widened from -18 to -8 dB (2026-07) to cover noisy venues (e.g. a pub
 * with background chatter/music), where the ambient noise floor picked up
 * by a lav mic can sit well above what a quieter home/TV background
 * produces. -18 dB was tuned against a home TV background and left no
 * headroom for louder rooms — at 100% slider the gate would never close.
 * Recalibrate live against the level meter, not against a remembered
 * slider position, since the same % now maps to a different dB value.
 */
export const NOISE_GATE_MAX_THRESHOLD_DB = -8;


/** Maps a slider amount (0..1) to the dB threshold the worklet gate uses. */
export function noiseGateAmountToThresholdDb(amount: number): number {
  const clamped = Math.min(Math.max(amount, 0), 1);
  return (
    NOISE_GATE_MIN_THRESHOLD_DB +
    clamped * (NOISE_GATE_MAX_THRESHOLD_DB - NOISE_GATE_MIN_THRESHOLD_DB)
  );
}

/**
 * Inverse of `noiseGateAmountToThresholdDb` — maps an arbitrary dB level
 * (typically the live mic envelope) onto the slider's 0..1 amount scale, so
 * the live level indicator can be positioned directly on the same track as
 * the threshold thumb (rather than a separately-scaled meter).
 */
export function dbToNoiseGateAmount(db: number): number {
  const clamped = Math.min(
    Math.max(db, NOISE_GATE_MIN_THRESHOLD_DB),
    NOISE_GATE_MAX_THRESHOLD_DB,
  );
  return (
    (clamped - NOISE_GATE_MIN_THRESHOLD_DB) /
    (NOISE_GATE_MAX_THRESHOLD_DB - NOISE_GATE_MIN_THRESHOLD_DB)
  );
}

/**
 * How much the quiet end of the slider is stretched (1 = evenly spaced dB).
 *
 * The user only ever needs the first few dB (more makes the transcript fall
 * apart), which was ~2 mm of thumb travel on the iPhone: the range was tuned
 * with auto gain control on, without it speech is quieter. With 2 the same
 * threshold sits ~3x further; the top of the range stays reachable for a loud
 * venue or a hot Rode mic. Only the drawing/handling of the slider, the
 * worklet still gets the linear 0..1 amount.
 */
const NOISE_GATE_SLIDER_CURVE = 2;

/** Gate amount (0..1, linear in dB) -> position on the slider track (0..1). */
export function noiseGateAmountToSliderPosition(amount: number): number {
  return amount ** (1 / NOISE_GATE_SLIDER_CURVE);
}

/** Inverse of `noiseGateAmountToSliderPosition`. */
export function sliderPositionToNoiseGateAmount(position: number): number {
  return position ** NOISE_GATE_SLIDER_CURVE;
}


/** dB range the live mic-level meter visualizes (below MIN = shown as silence). */
export const NOISE_GATE_LEVEL_METER_MIN_DB = -60;
export const NOISE_GATE_LEVEL_METER_MAX_DB = -6;

/** Maps a dB level (mic envelope or gate threshold) to a 0..100 meter percent. */
export function dbToMeterPercent(db: number): number {
  const clamped = Math.min(
    Math.max(db, NOISE_GATE_LEVEL_METER_MIN_DB),
    NOISE_GATE_LEVEL_METER_MAX_DB,
  );
  return (
    ((clamped - NOISE_GATE_LEVEL_METER_MIN_DB) /
      (NOISE_GATE_LEVEL_METER_MAX_DB - NOISE_GATE_LEVEL_METER_MIN_DB)) *
    100
  );
}


/**
 * Settings that change how a session is captured and transcribed. Defaults
 * are what every session starts with; `SettingsPanel` lets the user
 * find out by ear/eye what works best.
 * Everything is read once at the tap on Start and baked into the session
 * (getUserMedia, worklet, Soniox config), so it cannot change mid-session.
 * Never persisted (see CLAUDE.md).
 */
import {
  CHUNK_DURATION_MS,
  MIC_NOISE_SUPPRESSION,
} from "../audio/constants";

export interface TuningSettings {
  /**
   * Soniox `language_hints_strict`: output only Czech. Default on (more
   * accurate Czech). Off for conversations that include English: foreign
   * sentences are then written in their own language, at the risk of unclear
   * Czech occasionally being misdetected as another language.
   */
  strictLanguageHints: boolean;
  /** getUserMedia noise suppression — see MIC_* in audio/constants.ts. */
  noiseSuppression: boolean;
  /** Size of each PCM chunk sent to Soniox, see CHUNK_DURATION_MS. */
  chunkMs: number;
}

/**
 * Production defaults (2026-10), chosen for the priorities in CLAUDE.md:
 * low latency first, then transcript/diarization accuracy, then battery/data.
 * - chunk 60 ms: data volume is the same for any chunk size (only a small
 *   per-message overhead differs), so bigger chunks save little battery but
 *   add delay; smaller ones cost battery for a gain nobody can perceive.
 * - noise suppression off: see MIC_* constants.
 */
export const DEFAULT_TUNING: TuningSettings = {
  strictLanguageHints: true,
  noiseSuppression: MIC_NOISE_SUPPRESSION,
  chunkMs: CHUNK_DURATION_MS,
};

/** Easy to forget between sessions, so the header button shows it as a dot. */
export function isTuningModified(tuning: TuningSettings): boolean {
  return (Object.keys(DEFAULT_TUNING) as (keyof TuningSettings)[]).some(
    (key) => tuning[key] !== DEFAULT_TUNING[key],
  );
}

/** Chunk sizes offered in the settings. */
export const CHUNK_OPTIONS_MS = [20, 40, 60, 100] as const;

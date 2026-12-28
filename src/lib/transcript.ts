/**
 * Diarized transcript: domain types, building the UI state from Soniox
 * tokens, and the manual speaker filter.
 *
 * Pure logic with type-only imports, so it can be exercised in Node with fake
 * tokens. Nothing here is persisted; state lives only in React for the
 * lifetime of the page (see .clinerules section 6).
 */
import type { SonioxToken } from "./soniox";

// --- Types ---------------------------------------------------------------

export type SpeakerId = string;

export interface Speaker {
  id: SpeakerId;
  /** Display label, e.g. "Mluvčí 1" — assigned in order of first appearance. */
  label: string;
  /** Index into `SPEAKER_BORDERS`, assigned once per speaker. */
  colorIndex: number;
  /**
   * Has at least one final token. Live diarization sometimes invents an id
   * and corrects it a moment later; such an id never becomes confirmed.
   */
  isConfirmed: boolean;
}

/** A single word/token in the transcript, tagged with speaker + finality. */
export interface TranscriptToken {
  text: string;
  isFinal: boolean;
  speakerId: SpeakerId | null;
}

/**
 * Contiguous run of tokens belonging to the same speaker — the unit the UI
 * renders as a "bubble"/section. `finalText` never changes once set;
 * `nonFinalText` is the volatile tail that may still be rewritten.
 */
export interface TranscriptSegment {
  id: string;
  speakerId: SpeakerId | null;
  finalText: string;
  nonFinalText: string;
}

export interface TranscriptState {
  segments: TranscriptSegment[];
  speakers: Record<SpeakerId, Speaker>;
}

export const INITIAL_TRANSCRIPT_STATE: TranscriptState = {
  segments: [],
  speakers: {},
};

/**
 * Speaker color slots (`spk1`..`spk10` tokens), indexed by
 * `Speaker.colorIndex`. Literal class names so Tailwind picks them up.
 */
export const SPEAKER_BORDERS = [
  "border-spk1-border",
  "border-spk2-border",
  "border-spk3-border",
  "border-spk4-border",
  "border-spk5-border",
  "border-spk6-border",
  "border-spk7-border",
  "border-spk8-border",
  "border-spk9-border",
  "border-spk10-border",
] as const;

// --- Speaker filter ------------------------------------------------------

/**
 * Speakers the user wants to see, `null` = everybody (the default). An id
 * Soniox creates later isn't in the set, so it is hidden without any extra
 * step (user's decision 2026-12-26: a TV keeps producing new voices).
 */
export type SpeakerFilter = ReadonlySet<SpeakerId> | null;

/** Tokens without a speaker can't be attributed to anyone: always visible. */
function isSpeakerVisible(
  speakerId: SpeakerId | null | undefined,
  filter: SpeakerFilter,
): boolean {
  return !filter || !speakerId || filter.has(speakerId);
}

// --- Building the state from tokens --------------------------------------

/**
 * Final tokens (word pieces) kept in memory. Once there are more than
 * `MAX_FINAL_TOKENS`, the oldest bubbles are dropped at once, leaving at least
 * `KEEP_FINAL_TOKENS`. Without a cap a long session would rebuild and lay out
 * an ever-growing transcript on every message. Only the end is ever read (user's
 * decision), nothing is persisted.
 *
 * The gap between the two matters: trimming a few words on every message
 * changed the start of the first bubble each time, so it was re-created and
 * during a monologue all lines on screen re-wrapped. 400 tokens are estimated
 * to be a bit over one iPhone screen in the smallest font; much less would
 * make text disappear from the visible part.
 */
export const MAX_FINAL_TOKENS = 600;
export const KEEP_FINAL_TOKENS = 400;

function dropOldestBubbles(tokens: SonioxToken[]): SonioxToken[] {
  if (tokens.length <= MAX_FINAL_TOKENS) return tokens;

  const cut = tokens.length - KEEP_FINAL_TOKENS;
  // Back to where the bubble at `cut` starts, so it stays whole.
  let start = cut;
  while (start > 0 && tokens[start - 1].speaker === tokens[start].speaker) {
    start--;
  }
  // One bubble only (long monologue): nothing whole to drop, shorten it.
  return tokens.slice(start > 0 ? start : cut);
}

/**
 * Drops the oldest bubbles beyond the cap. With a filter on, visible and
 * hidden tokens have a cap each: a TV talking non-stop must not push the
 * people's text out of the window. Hidden tokens are kept (not dropped on
 * arrival) so that showing a speaker again brings their recent text back.
 */
export function pruneFinalTokens(
  tokens: SonioxToken[],
  filter: SpeakerFilter,
): SonioxToken[] {
  if (!filter || tokens.length <= MAX_FINAL_TOKENS) {
    return dropOldestBubbles(tokens);
  }

  const visible = tokens.filter((t) => isSpeakerVisible(t.speaker, filter));
  const hidden = tokens.filter((t) => !isSpeakerVisible(t.speaker, filter));
  const kept = new Set([
    ...dropOldestBubbles(visible),
    ...dropOldestBubbles(hidden),
  ]);
  return tokens.filter((t) => kept.has(t));
}

/**
 * Session-long speaker -> color assignment. Must outlive the token window:
 * `MAX_FINAL_TOKENS` drops old tokens, and deriving colors from "first
 * appearance among kept tokens" (the old approach) re-shuffled every color
 * whenever the oldest speaker fell out of the window. With more ids than
 * colors (noisy pub: neighbours/noise get ids too) the colors also cycled, so
 * two active people ended up with the same border and looked like one bubble.
 */
export interface SpeakerRegistry {
  /** Entries are replaced, never mutated: rendered state shares them. */
  speakers: Record<SpeakerId, Speaker>;
  /** Per color: latest token end (audio ms) seen in that color, -Infinity = never used. */
  colorLastUsedMs: number[];
}

export function createSpeakerRegistry(): SpeakerRegistry {
  return {
    speakers: {},
    colorLastUsedMs: SPEAKER_BORDERS.map(() => Number.NEGATIVE_INFINITY),
  };
}

/**
 * Least-recently-used color: the first 10 speakers get colors 1-10 in order;
 * an 11th id takes the color of whoever has been silent the longest instead of
 * blindly colliding with an active speaker (`index % 10`).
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
 * Always contains every speaker; hiding is a view on top (`applySpeakerFilter`),
 * so it works retroactively.
 *
 * Mutates `registry` (assigns colors to new speaker ids, tracks color usage),
 * so call it outside a state updater — StrictMode runs updaters twice.
 */
export function rebuildTranscriptState(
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
          isConfirmed: false,
        };
        speakers[speakerId] = speaker;
      }
      if (token.is_final && !speaker.isConfirmed) {
        speaker = { ...speaker, isConfirmed: true };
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

// --- Filtered view -------------------------------------------------------

/**
 * The transcript without hidden speakers. Runs of one speaker that were split
 * only by a hidden one become a single bubble again (a TV would otherwise
 * chop every sentence).
 */
export function applySpeakerFilter(
  transcript: TranscriptState,
  filter: SpeakerFilter,
): TranscriptState {
  if (!filter) return transcript;

  const segments: TranscriptSegment[] = [];
  for (const segment of transcript.segments) {
    if (!isSpeakerVisible(segment.speakerId, filter)) continue;

    const last = segments.at(-1);
    if (last?.speakerId !== segment.speakerId) {
      segments.push({ ...segment }); // copy, merged into below
      continue;
    }

    // The first token after a speaker change may come without its leading
    // space (Soniox docs). A doubled space collapses in HTML.
    if (segment.finalText) {
      last.finalText += ` ${segment.finalText}`;
      last.nonFinalText += segment.nonFinalText;
    } else {
      last.nonFinalText += ` ${segment.nonFinalText}`;
    }
  }

  return { ...transcript, segments };
}

/** Is a hidden speaker talking right now, i.e. present in the live text? */
export function isHiddenSpeakerTalking(
  transcript: TranscriptState,
  filter: SpeakerFilter,
): boolean {
  return transcript.segments.some(
    ({ speakerId, nonFinalText }) =>
      nonFinalText !== "" && !isSpeakerVisible(speakerId, filter),
  );
}

/** Length of the "is this the TV or my person?" preview, in characters. */
const LAST_WORDS_MAX_CHARS = 28;

/** One speaker in the list where the user picks who is shown (`SpeakerPicker`). */
export interface SpeakerItem {
  id: SpeakerId;
  colorIndex: number;
  isVisible: boolean;
  /** End of what they said; empty once it fell out of the token window. */
  lastWords: string;
}

/**
 * Speakers to choose from, from the UNFILTERED transcript. Listed from their
 * first live word; an id Soniox invented and corrected disappears again.
 * Numeric ids enumerate in ascending order, so rows never swap places under
 * the finger.
 */
export function listSpeakers(
  transcript: TranscriptState,
  filter: SpeakerFilter,
): SpeakerItem[] {
  return Object.values(transcript.speakers)
    .filter(
      ({ id, isConfirmed }) =>
        isConfirmed ||
        transcript.segments.some((segment) => segment.speakerId === id),
    )
    .map(({ id, colorIndex }) => {
      const text = transcript.segments
        .filter((segment) => segment.speakerId === id)
        .map((segment) => segment.finalText + segment.nonFinalText)
        .join(" ")
        .trim();
      return {
        id,
        colorIndex,
        isVisible: isSpeakerVisible(id, filter),
        lastWords:
          text.length > LAST_WORDS_MAX_CHARS
            ? `…${text.slice(-LAST_WORDS_MAX_CHARS)}`
            : text,
      };
    });
}

/**
 * Filter after switching one speaker. The first change freezes the list: those
 * switched on at that moment stay visible, everybody else is hidden. Showing
 * the last hidden speaker turns the filter off again.
 */
export function toggleSpeaker(
  filter: SpeakerFilter,
  speakers: SpeakerItem[],
  speakerId: SpeakerId,
): SpeakerFilter {
  const shown = new Set(filter ?? speakers.map((speaker) => speaker.id));
  if (!shown.delete(speakerId)) shown.add(speakerId);
  return speakers.every((speaker) => shown.has(speaker.id)) ? null : shown;
}

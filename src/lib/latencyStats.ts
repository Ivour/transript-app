/**
 * Live latency diagnostics (shown in `LatencyBadge`).
 * Pure logic with an injected clock (callers pass `performance.now()`), so it
 * can be exercised in Node with fake times. Nothing is stored or sent
 * anywhere; a fresh tracker is created for every session.
 *
 * Idea: Soniox timestamps tokens in audio time (ms since the first audio we
 * sent). Chunks leave the worklet in real time, so audio time `E` happened at
 * wall-clock `anchor + E`. Then "how late did the text show up" is simply
 * `now - anchor - E` for the newest word. The anchor is the minimum of
 * `arrival - position` over all chunks: arrivals can only be late (main
 * thread busy), never early, so the least-delayed chunk gives the best
 * estimate. Not included: mic/OS input latency and the screen refresh after
 * React renders (both small and constant), so absolute numbers are a bit
 * optimistic, but A/B differences between settings are reliable.
 */

/** How many recent samples the median is computed from. */
const WINDOW_SAMPLES = 40;

export interface LatencyToken {
  end_ms?: number;
}

class RollingSamples {
  private values: number[] = [];

  push(value: number) {
    this.values.push(value);
    if (this.values.length > WINDOW_SAMPLES) this.values.shift();
  }

  median(): number | null {
    if (this.values.length === 0) return null;
    const sorted = [...this.values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }
}

export class SessionLatencyTracker {
  private readonly chunkMs: number;
  private chunkCount = 0;
  private anchor = Infinity;
  private maxEndSeen = -1;
  private readonly wordToText = new RollingSamples();

  constructor(chunkMs: number) {
    this.chunkMs = chunkMs;
  }

  /** Call for every PCM chunk that reaches the main thread. */
  onChunk(now: number) {
    this.chunkCount++;
    this.anchor = Math.min(this.anchor, now - this.chunkCount * this.chunkMs);
  }

  /** Call for every Soniox message (tokens without control markers). */
  onMessage(now: number, tokens: readonly LatencyToken[]) {
    if (this.chunkCount === 0) return;

    let maxEnd = -1;
    for (const token of tokens) {
      if (token.end_ms === undefined) continue;
      maxEnd = Math.max(maxEnd, token.end_ms);
    }

    // Only the frontier moving forward counts: a message that merely
    // re-sends the same words says nothing about how fast new ones appear.
    if (maxEnd > this.maxEndSeen) {
      this.maxEndSeen = maxEnd;
      this.wordToText.push(Math.max(0, now - this.anchor - maxEnd));
    }
  }

  /** Median of word spoken -> its (non-final) text first visible. Priority 1. */
  wordToTextMs(): number | null {
    return this.wordToText.median();
  }
}

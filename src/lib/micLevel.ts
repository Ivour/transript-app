import { NOISE_GATE_LEVEL_METER_MIN_DB } from "../audio/constants";

/**
 * Live mic level (dBFS) outside React state. It changes ~10x/s; as state in
 * `useSonioxTranscription` it re-rendered the whole page every time, now only
 * the level bar in `LevelFilter` subscribes to it.
 */
export interface MicLevelStore {
  get: () => number;
  set: (db: number) => void;
  /** Returns the unsubscribe function (`useSyncExternalStore` contract). */
  subscribe: (listener: () => void) => () => void;
}

export function createMicLevelStore(): MicLevelStore {
  let level = NOISE_GATE_LEVEL_METER_MIN_DB;
  const listeners = new Set<() => void>();

  return {
    get: () => level,
    set: (db) => {
      if (db === level) return;
      level = db;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

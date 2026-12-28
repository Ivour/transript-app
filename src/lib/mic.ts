/**
 * Decides whether the phone recorded with the mic the user meant. iOS picks
 * the input by itself, so with Bluetooth on it may silently use connected
 * hearing aids. Pure logic, testable in Node.
 */
import type { MicInfo } from "../audio/types";

/** Below this it is phone-call quality, typical for a Bluetooth mic. */
const FULL_QUALITY_SAMPLE_RATE_HZ = 44_100;

/**
 * Built-in mics ("Mikrofon iPhonu", "MacBook Pro Microphone") and Rode
 * receivers ("Wireless PRO RX"). A list of known mics, not of bad ones: an
 * unknown name costs one needless warning, a missed hearing aid ruins the
 * transcript. The sample rate alone isn't enough, newer Bluetooth devices
 * can report 48 kHz too.
 */
const EXPECTED_MIC_NAME =
  /iphon|ipad|macbook|r[oø]de|wireless (go|pro|me|micro)\b/i;

export function isExpectedMic({ label, sampleRate }: MicInfo): boolean {
  if (sampleRate < FULL_QUALITY_SAMPLE_RATE_HZ) return false;
  if (/bluetooth/i.test(label)) return false;
  // No name from the browser: only the sample rate can tell.
  return label === "" || EXPECTED_MIC_NAME.test(label);
}

/**
 * Chromium decorates the device name: "Výchozí - MacBook Pro Microphone
 * (Built-in)", "Default - Wireless PRO RX (19f7:0055)". Only the name is
 * useful. "(Bluetooth)" is kept on purpose, it says what to turn off.
 */
export function formatMicName(label: string): string {
  return (
    label
      .replace(/^(výchozí|default)\s*[-–—]\s*/i, "")
      .replace(/\s*\((built-in|vestavěn\p{L}*|[\da-f]{4}:[\da-f]{4})\)$/iu, "")
      .trim() || "neznámý"
  );
}

export type AudioCaptureStatus =
  | "idle"
  | "starting"
  | "recording"
  | "suspended"
  | "error";

export interface AudioCaptureError {
  message: string;
  /** True when caused by the user denying mic permission. */
  isPermissionDenied: boolean;
}

/** The microphone the browser actually opened (not necessarily the built-in one). */
export interface MicInfo {
  /** Device name from the browser, e.g. "Mikrofon iPhonu". May be empty. */
  label: string;
  /** Hz, the lowest rate on the way from the mic to our worklet. */
  sampleRate: number;
}

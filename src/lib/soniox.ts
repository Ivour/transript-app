import { supabase } from "./supabase";

/**
 * Soniox realtime STT — shared types, constants and the thin client used to
 * obtain a short-lived API key via the Supabase Edge Function.
 *
 * The WebSocket connection and the audio pipeline live in
 * `src/hooks/useSonioxTranscription.ts`. This module only defines the data
 * contracts and the Edge Function call, per .clinerules sections 3 & 4.
 */

// --- Constants ---------------------------------------------------------

/**
 * EU region endpoint. Must match the region of the temporary key, which the
 * `soniox-token` Edge Function mints from the EU API domain with an EU
 * project key; mixing regions is rejected with 401. EU over the default US
 * host: ~50 vs ~125 ms server round trip from Prague (2026-10-12), and the
 * recorded audio stays in the EU.
 */
export const SONIOX_WEBSOCKET_URL =
  "wss://stt-rt.eu.soniox.com/transcribe-websocket";

/**
 * Default audio format/sample rate the browser sends — must match the
 * AudioWorklet output. Used for the "normal" AudioQualityMode; the
 * "low_bandwidth" mode overrides both via AUDIO_QUALITY_FORMAT /
 * AUDIO_QUALITY_SAMPLE_RATE (see src/audio/constants.ts) instead of these.
 */
export const SONIOX_AUDIO_FORMAT = "pcm_s16le" as const;
export const SONIOX_SAMPLE_RATE = 16_000;
export const SONIOX_NUM_CHANNELS = 1;

/** The only model the app uses, deliberately not configurable (user's decision). */
export const SONIOX_MODEL = "stt-rt-v6";

/** Language hint(s) for the realtime model — Czech only for this app. */
export const SONIOX_LANGUAGE_HINTS = ["cs"] as const;

/**
 * Marker entry of the WebSocket protocols list, followed by the temporary key:
 * `new WebSocket(url, [SONIOX_API_KEY_PROTOCOL, key])`. Browsers can't set an
 * Authorization header on a WebSocket, and from 2027-01-15 Soniox refuses a
 * key sent only as `api_key` in the first message. Works only with
 * `snx_temp_…` keys: the older `temp:` format isn't a valid protocol name.
 */
export const SONIOX_API_KEY_PROTOCOL = "soniox-api-key";

/** Name of the Supabase Edge Function that mints a temporary Soniox key. */
export const SONIOX_TOKEN_FUNCTION_NAME = "soniox-token";

// --- Types ---------------------------------------------------------------

/** Response returned by the `soniox-token` Edge Function. */
export interface SonioxTemporaryKeyResponse {
  apiKey: string;
  /** ISO-8601 timestamp of when `apiKey` expires. */
  expiresAt: string;
}

/**
 * First message sent over the WS to configure the Soniox session. No API key
 * here, it goes with the connection (see SONIOX_API_KEY_PROTOCOL).
 */
export interface SonioxSessionConfig {
  model: string;
  audio_format: string;
  sample_rate: number;
  num_channels: number;
  language_hints: string[];
  enable_speaker_diarization: boolean;
  language_hints_strict?: boolean;
  /**
   * Words Soniox should recognize and spell as listed. Only a hint: a term is
   * used when it fits the sentence. Fixed for the whole session; over 8,000
   * tokens (~10,000 characters) the session is refused.
   */
  context?: { terms: string[] };
}

/** A single recognized token as streamed back by Soniox. */
export interface SonioxToken {
  text: string;
  is_final: boolean;
  speaker?: string;
  start_ms?: number;
  end_ms?: number;
  confidence?: number;
}

/** Shape of a message received over the Soniox WebSocket. */
export interface SonioxWebSocketMessage {
  tokens?: SonioxToken[];
  finished?: boolean;
  error_code?: number;
  error_message?: string;
  /**
   * Machine-readable error identifier. `temp_api_key_session_expired` is
   * sent when `max_session_duration_seconds` (configured server-side when
   * minting the temporary key, see `soniox-token` Edge Function) is
   * reached — used by `useSonioxTranscription` to show a specific message
   * instead of a generic connection-failure one.
   */
  error_type?: string;
}

/**
 * Control markers Soniox mixes into the tokens, not speech. `<fin>` answers
 * the `finalize` sent on Stop. `<end>` belongs to endpoint detection, which
 * the app never enables; filtered anyway, since the docs don't state what
 * leaving `enable_endpoint_detection` out means.
 */
export const SONIOX_CONTROL_TOKENS: ReadonlySet<string> = new Set([
  "<fin>",
  "<end>",
]);

/** `error_type` sent by Soniox when `max_session_duration_seconds` is hit. */
export const SONIOX_SESSION_EXPIRED_ERROR_TYPE =
  "temp_api_key_session_expired";


// --- Edge Function client -------------------------------------------------

/**
 * Requests a fresh short-lived Soniox API key from the `soniox-token`
 * Supabase Edge Function. Requires an authenticated Supabase session —
 * `supabase.functions.invoke` attaches the user's JWT automatically.
 */
export async function fetchSonioxTemporaryKey(): Promise<SonioxTemporaryKeyResponse> {
  const { data, error } =
    await supabase.functions.invoke<SonioxTemporaryKeyResponse>(
      SONIOX_TOKEN_FUNCTION_NAME,
    );

  if (error) {
    throw new Error(`Failed to fetch Soniox temporary key: ${error.message}`);
  }

  if (!data) {
    throw new Error("Soniox temporary key response was empty.");
  }

  return data;
}

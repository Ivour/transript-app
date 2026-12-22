// Supabase Edge Function: soniox-token
//
// Mints a short-lived Soniox API key for the browser, so the permanent
// Soniox key never has to leave the server (see .clinerules section 3).
//
// Auth: this function must identify the caller itself. The platform check
// (`verify_jwt`, kept on, never deploy with --no-verify-jwt) also lets the
// project's publishable key through, and that key is public (it ships in the
// browser bundle), so passing it says nothing about who is calling. Here the
// token is checked with Supabase Auth and every signed-in account gets a key
// (the author's and the demo accounts for companies, all created by hand).
// This is only as strong as sign-ups being DISABLED in the Supabase
// dashboard: with them on, anybody can create an account and spend the
// Soniox credit.
//
// Secrets required (set via `supabase secrets set SONIOX_API_KEY=...`):
//   SONIOX_API_KEY — permanent Soniox API key from the **EU project**. It
//   only needs the "Speech-to-text, real-time" and "Temporary API keys"
//   permissions. A key from a US project gets 401 from the EU domain.

import { corsHeaders } from "../_shared/cors.ts";

// EU region (data residency): the key, this domain and the WebSocket URL in
// `src/lib/soniox.ts` must all belong to the same region. EU was measured
// ~75 ms faster per round trip from Prague than the default US host
// (2026-10-12), which is a direct cut of the word -> first text latency.
const SONIOX_TEMPORARY_KEY_URL =
  "https://api.eu.soniox.com/v1/auth/temporary-api-key";

/**
 * How long the minted temporary key stays valid, in seconds. The frontend
 * prefetches a key while the page is open and refreshes it shortly before
 * expiry (see `useSonioxKeyPrefetch`) — 5 minutes keeps that refresh rare
 * while still limiting how long a leaked key would be usable. Does not
 * limit session length (that's `MAX_SESSION_DURATION_SECONDS` below).
 */
const TEMPORARY_KEY_TTL_SECONDS = 300;

/**
 * Hard safety cap on a single transcription session's duration, in seconds.
 * Enforced server-side by Soniox itself (not by any client-side timer),
 * because a backgrounded/forgotten browser tab can have its JS timers
 * throttled or paused entirely, which would make a client-side cutoff
 * unreliable. When this limit is reached, Soniox sends a final
 * `temp_api_key_session_expired` error message and closes the WebSocket —
 * the frontend (`useSonioxTranscription`) reacts by stopping the mic and
 * showing a friendly message. Purpose: protect Soniox credit if the user
 * forgets a session running (e.g. in a background tab), not to limit
 * normal usage — 60 minutes comfortably covers real transcription
 * sessions. See .clinerules section 3.
 */
const MAX_SESSION_DURATION_SECONDS = 60 * 60;

interface SonioxTemporaryKeyApiResponse {
  api_key: string;
  expires_at: string;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/**
 * The project's public API key, required by the Auth API next to the user's
 * token. Both variables are injected by Supabase; the legacy anon key is only
 * a fallback, it stops working once legacy keys are disabled.
 */
function getPublicApiKey(): string {
  try {
    const keys: Record<string, string> = JSON.parse(
      Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}",
    );
    const key = keys.default ?? Object.values(keys)[0];
    if (key) return key;
  } catch {
    // Malformed value — use the legacy key.
  }
  return Deno.env.get("SUPABASE_ANON_KEY") ?? "";
}

/**
 * Whether the request comes from a signed-in user. Asks Supabase Auth rather
 * than just decoding the JWT, so API keys, expired tokens, signed-out
 * sessions and deleted accounts are all rejected.
 */
async function isSignedIn(req: Request): Promise<boolean> {
  const authorization = req.headers.get("Authorization");
  if (!authorization) return false;

  const response = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: { Authorization: authorization, apikey: getPublicApiKey() },
  });
  if (!response.ok) {
    await response.body?.cancel();
    return false;
  }
  const user: { id?: string } = await response.json();
  return Boolean(user.id);
}

Deno.serve(async (req: Request) => {
  // Browser preflight for the actual POST call.
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Details of failures go to the function log only, never to the caller.
  try {
    // Before anything else, so an unknown caller learns nothing but "401".
    if (!(await isSignedIn(req))) {
      return jsonResponse(401, { error: "Not signed in" });
    }

    const sonioxApiKey = Deno.env.get("SONIOX_API_KEY");
    if (!sonioxApiKey) {
      console.error("Missing secret: SONIOX_API_KEY");
      return jsonResponse(500, { error: "Function is not configured" });
    }

    if (req.method !== "POST") {
      return jsonResponse(405, { error: "Method not allowed" });
    }

    const sonioxResponse = await fetch(SONIOX_TEMPORARY_KEY_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sonioxApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        usage_type: "transcribe_websocket",
        expires_in_seconds: TEMPORARY_KEY_TTL_SECONDS,
        max_session_duration_seconds: MAX_SESSION_DURATION_SECONDS,
        // The frontend takes a fresh key for every Start, so a key that leaks
        // is worthless once its session has begun.
        single_use: true,
      }),
    });

    if (!sonioxResponse.ok) {
      console.error(
        `Soniox API error (${sonioxResponse.status}):`,
        await sonioxResponse.text(),
      );
      return jsonResponse(502, { error: "Soniox refused to issue a key" });
    }

    const sonioxData: SonioxTemporaryKeyApiResponse =
      await sonioxResponse.json();

    return jsonResponse(200, {
      apiKey: sonioxData.api_key,
      expiresAt: sonioxData.expires_at,
    });
  } catch (err) {
    console.error("Unexpected error:", err);
    return jsonResponse(500, { error: "Unexpected error" });
  }
});

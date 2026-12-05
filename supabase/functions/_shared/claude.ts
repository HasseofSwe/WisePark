/**
 * Shared helpers for WisePark's AI photo functions (read-sign, car-check …).
 *
 * - The Anthropic key lives only here, as the Supabase secret ANTHROPIC_API_KEY.
 * - Every call is tied to a signed-in (also anonymous) Supabase user.
 * - Usage is logged in public.ai_reads (feature, place, result) for the
 *   monthly cap per user and for re-using answers at the same place.
 *   If that table is missing the functions still work, just without cap/cache.
 */
import Anthropic from "npm:@anthropic-ai/sdk@1.17.0";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export const MODEL = Deno.env.get("WISEPARK_AI_MODEL") ?? "claude-sonnet-5-5";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

/** Error codes the app understands. */
export type ErrorCode = "not_configured" | "unauthorized" | "bad_request" | "quota" | "ai_failed";
export const fail = (code: ErrorCode, status: number, message?: string) => json({ error: code, message }, status);

/** Admin client (service role, set automatically by Supabase) + the caller's user id. */
export async function caller(req: Request): Promise<{ db: SupabaseClient; userId: string } | null> {
  const url = Deno.env.get("SUPABASE_URL")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db = createClient(url, service, { auth: { persistSession: false } });
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  return { db, userId: data.user.id };
}

const monthStart = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
};

/** Fresh (non-cached) reads this month for a user and feature. 0 if the table is missing. */
export async function usedThisMonth(db: SupabaseClient, userId: string, feature: string): Promise<number> {
  const { count, error } = await db.from("ai_reads").select("id", { count: "exact", head: true })
    .eq("user_id", userId).eq("feature", feature).eq("cached", false).gte("created_at", monthStart());
  return error ? 0 : count ?? 0;
}

/** Monthly cap per user, from the secret <FEATURE>_PER_MONTH (e.g. READ_SIGN_PER_MONTH), default `fallback`. */
export function monthlyCap(feature: string, fallback: number): number {
  const v = Number(Deno.env.get(`${feature.toUpperCase().replace(/-/g, "_")}_PER_MONTH`));
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

/** A recent result for the same feature within `metres` of (lat,lng), or null. */
export async function nearbyResult<T>(db: SupabaseClient, feature: string, lat: number, lng: number, metres: number, days: number): Promise<T | null> {
  const dLat = metres / 110_540;
  const dLng = metres / (111_320 * Math.cos((lat * Math.PI) / 180));
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error } = await db.from("ai_reads").select("lat,lng,result")
    .eq("feature", feature).eq("cached", false).eq("usable", true).gte("created_at", since)
    .gte("lat", lat - dLat).lte("lat", lat + dLat).gte("lng", lng - dLng).lte("lng", lng + dLng)
    .order("created_at", { ascending: false }).limit(10);
  if (error || !data?.length) return null;
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180);
  const hit = data
    .map((r) => ({ r, d: Math.hypot((r.lng - lng) * kx, (r.lat - lat) * 110_540) }))
    .filter((x) => x.d <= metres)
    .sort((a, b) => a.d - b.d)[0];
  return hit ? (hit.r.result as T) : null;
}

export async function logRead(db: SupabaseClient, row: { userId: string; feature: string; lat?: number; lng?: number; result: unknown; cached: boolean; usable: boolean; inputTokens?: number; outputTokens?: number }) {
  await db.from("ai_reads").insert({
    user_id: row.userId, feature: row.feature, lat: row.lat ?? null, lng: row.lng ?? null,
    result: row.result, cached: row.cached, usable: row.usable,
    input_tokens: row.inputTokens ?? null, output_tokens: row.outputTokens ?? null,
  }).then(() => undefined, () => undefined);
}

export class AiError extends Error {}

/**
 * One photo + instructions in, JSON matching `schema` out.
 * Uses structured outputs, so the reply always parses against the schema.
 */
export async function askClaudeAboutPhoto<T>(opts: {
  imageBase64: string;
  mediaType?: "image/jpeg" | "image/png" | "image/webp";
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
  effort?: "low" | "medium" | "high";
}): Promise<{ result: T; inputTokens: number; outputTokens: number }> {
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) throw new AiError("not_configured");
  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 });
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 8000,
    // If the model declines, the API retries on a suitable fallback model in the same call.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: opts.effort ?? "medium", format: { type: "json_schema", schema: opts.schema } },
    system: opts.system,
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: opts.mediaType ?? "image/jpeg", data: opts.imageBase64 } },
        { type: "text", text: opts.prompt },
      ],
    }],
  });
  if (res.stop_reason === "refusal") throw new AiError("refused");
  if (res.stop_reason === "max_tokens") throw new AiError("too_long");
  const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  let result: T;
  try {
    result = JSON.parse(text) as T;
  } catch {
    throw new AiError("bad_json");
  }
  return { result, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
}

/** Rough base64 size check: Claude takes at most 5 MB per image. */
export function imageTooBig(b64: string): boolean {
  return b64.length * 0.75 > 4_800_000;
}

/**
 * Structured-output schema for read-sign. Same shape as SignReading in
 * packages/core/src/sign-read.ts (a test there checks they stay equal).
 * Kept here so the Edge Function bundle has no imports outside supabase/functions.
 */
export interface SignReading {
  readable: boolean;
  problem: string | null;
  plates: string[];
  rules: { kind: string; days: string[]; start: string; end: string; price_per_hour: number | null; max_minutes: number | null; only_for: string[]; text: string }[];
  notes: string[];
  spot_for: string[];
  car_allowed: "yes" | "no" | "unclear";
  transcription?: SignTranscription;
}

/** JSON schema for structured outputs (kept in sync with SignReading). */
export const SIGN_READING_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["readable", "problem", "car_allowed", "spot_for", "plates", "rules", "notes"],
  properties: {
    readable: { type: "boolean" },
    car_allowed: { type: "string", enum: ["yes", "no", "unclear"] },
    spot_for: { type: "array", items: { type: "string", enum: ["personbil", "lastbil", "buss", "motorcykel", "moped", "husbil", "taxi", "laddande_elbil", "rorelsehindrad", "lastplats"] } },
    problem: { type: ["string", "null"] },
    plates: { type: "array", items: { type: "string" } },
    rules: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "days", "start", "end", "price_per_hour", "max_minutes", "only_for", "text"],
        properties: {
          kind: { type: "string", enum: ["paid", "max_duration", "no_parking", "no_stopping", "service", "reserved"] },
          days: { type: "array", items: { type: "string", enum: ["weekday", "day_before_red", "red", "mon", "tue", "wed", "thu", "fri", "sat", "sun", "all"] } },
          start: { type: "string" },
          end: { type: "string" },
          price_per_hour: { type: ["number", "null"] },
          max_minutes: { type: ["integer", "null"] },
          only_for: { type: "array", items: { type: "string", enum: ["personbil", "lastbil", "buss", "motorcykel", "moped", "husbil", "taxi", "laddande_elbil", "rorelsehindrad", "lastplats"] } },
          text: { type: "string" },
        },
      },
    },
    notes: { type: "array", items: { type: "string" } },
  },
} as const;

// ---- Schema v2 (2026-12-05): plate-by-plate transcription only. Same as packages/core/src/sign-engine.ts.

export interface SignTranscription {
  readable: boolean;
  problem: string | null;
  complete: boolean;
  plates: {
    type: string; ban_symbol: string; vehicles: string[]; vehicles_except: boolean; max_minutes: number | null; fee: boolean;
    price_per_hour: number | null; times: { format: string; day: string | null; start: string; end: string }[];
    date_from: string | null; date_to: string | null; boende_area: string | null; legible: boolean; text: string;
  }[];
}

const TIME_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["format", "day", "start", "end"],
  properties: {
    format: { type: "string", enum: ["plain", "paren", "red"] },
    day: { type: ["string", "null"], enum: ["mon", "tue", "wed", "thu", "fri", "sat", "sun", null] },
    start: { type: "string" },
    end: { type: "string" },
  },
} as const;

/** JSON schema for structured outputs (copied in supabase/functions/_shared/sign-schema.ts; a test keeps them equal). */
export const SIGN_TRANSCRIPTION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["readable", "problem", "complete", "plates"],
  properties: {
    readable: { type: "boolean" },
    problem: { type: ["string", "null"] },
    complete: { type: "boolean" },
    plates: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "ban_symbol", "vehicles", "vehicles_except", "max_minutes", "fee", "price_per_hour", "times", "date_from", "date_to", "boende_area", "legible", "text"],
        properties: {
          type: { type: "string", enum: ["parkering", "parkeringsforbud", "stoppforbud", "forbud_udda_datum", "forbud_jamna_datum", "tillaggstavla", "betalinfo", "annat"] },
          ban_symbol: { type: "string", enum: ["none", "parkeringsforbud", "stoppforbud"] },
          vehicles: { type: "array", items: { type: "string", enum: ["personbil", "lastbil", "buss", "motorcykel", "moped", "husbil", "taxi", "laddande_elbil", "rorelsehindrad", "lastplats", "okand"] } },
          vehicles_except: { type: "boolean" },
          max_minutes: { type: ["integer", "null"] },
          fee: { type: "boolean" },
          price_per_hour: { type: ["number", "null"] },
          times: { type: "array", items: TIME_SCHEMA },
          date_from: { type: ["string", "null"] },
          date_to: { type: ["string", "null"] },
          boende_area: { type: ["string", "null"] },
          legible: { type: "boolean" },
          text: { type: "string" },
        },
      },
    },
  },
} as const;

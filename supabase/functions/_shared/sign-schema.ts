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

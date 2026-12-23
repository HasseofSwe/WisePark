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
  engine?: number;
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

// ---- Schema v3 (2026-12-05 evening): plate-by-plate transcription in the sign catalogue.
// Same as packages/core/src/sign-engine.ts (a test keeps them equal).

export const SIGN_ENGINE_VERSION = 3;

export interface SignTranscription {
  readable: boolean;
  problem: string | null;
  complete: boolean;
  plates: {
    type: string; ban_symbol: string; vehicles: string[]; vehicles_except: boolean; max_minutes: number | null; fee: boolean;
    price_per_hour: number | null; disc: boolean; zone: boolean; text_kind: string; arrow: string;
    times: { format: string; day: string | null; start: string; end: string }[];
    date_from: string | null; date_to: string | null; weeks: string; boende_area: string | null; legible: boolean; text: string;
  }[];
}

const PLATE_TYPES = ["parkering", "parkeringsforbud", "stoppforbud", "forbud_udda_datum", "forbud_jamna_datum", "datumparkering", "andamalsplats", "busshallplats", "taxi", "zon_slut", "sarskilda_villkor", "vandplats", "noduppstallning", "slut_plats", "tillaggstavla", "betalinfo", "annat"];
const PLATE_VEHICLES = ["personbil", "lastbil", "buss", "motorcykel", "moped", "husbil", "taxi", "laddande_elbil", "rorelsehindrad", "lastplats", "okand"];

const TIME_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["format", "day", "start", "end"],
  properties: {
    format: { type: "string", enum: ["plain", "paren", "red"] },
    day: { type: "string", enum: ["none", "mon", "tue", "wed", "thu", "fri", "sat", "sun"] },
    start: { type: "string" },
    end: { type: "string" },
  },
} as const;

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
        required: ["type", "ban_symbol", "vehicles", "vehicles_except", "max_minutes", "fee", "price_per_hour", "disc", "zone", "text_kind", "arrow", "times", "date_from", "date_to", "weeks", "boende_area", "legible", "text"],
        properties: {
          type: { type: "string", enum: PLATE_TYPES },
          ban_symbol: { type: "string", enum: ["none", "parkeringsforbud", "stoppforbud"] },
          vehicles: { type: "array", items: { type: "string", enum: PLATE_VEHICLES } },
          vehicles_except: { type: "boolean" },
          max_minutes: { type: ["integer", "null"] },
          fee: { type: "boolean" },
          price_per_hour: { type: ["number", "null"] },
          disc: { type: "boolean" },
          zone: { type: "boolean" },
          text_kind: { type: "string", enum: ["none", "utanfor_markerad_plats", "servicetid", "tillstand", "besokande", "biljett", "totalvikt", "straeckans_langd", "annan"] },
          arrow: { type: "string", enum: ["none", "borjar", "fortsatter", "slutar"] },
          times: { type: "array", items: TIME_SCHEMA },
          date_from: { type: ["string", "null"] },
          date_to: { type: ["string", "null"] },
          weeks: { type: "string", enum: ["none", "even", "odd"] },
          boende_area: { type: ["string", "null"] },
          legible: { type: "boolean" },
          text: { type: "string" },
        },
      },
    },
  },
} as const;

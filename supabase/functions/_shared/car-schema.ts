/**
 * Structured-output schema for car-check. Same as CAR_CHECK_SCHEMA in
 * packages/core/src/car-check.ts (a test there checks they stay equal).
 * Kept here so the Edge Function bundle has no imports outside supabase/functions.
 */
export type CarItemKind = "crossing" | "junction" | "bus_stop" | "kerb" | "driveway" | "direction" | "other";
export type CarItemStatus = "ok" | "problem" | "unsure" | "not_seen";

export interface CarCheck {
  /** false: the photo does not show the car and its surroundings well enough. */
  readable: boolean;
  /** What to do about an unreadable photo, in plain Swedish. */
  problem: string | null;
  items: { kind: CarItemKind; status: CarItemStatus; estimate_m: number | null; text: string }[];
  /** One short sentence for the driver. */
  summary: string;
}

export const CAR_CHECK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["readable", "problem", "items", "summary"],
  properties: {
    readable: { type: "boolean" },
    problem: { type: ["string", "null"] },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "status", "estimate_m", "text"],
        properties: {
          kind: { type: "string", enum: ["crossing", "junction", "bus_stop", "kerb", "driveway", "direction", "other"] },
          status: { type: "string", enum: ["ok", "problem", "unsure", "not_seen"] },
          estimate_m: { type: ["number", "null"] },
          text: { type: "string" },
        },
      },
    },
    summary: { type: "string" },
  },
} as const;

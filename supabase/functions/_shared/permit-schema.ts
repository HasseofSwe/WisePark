/**
 * Structured-output schema for read-permit. Same as PERMIT_READ_SCHEMA in
 * packages/core/src/boende-permit.ts (a test there checks they stay equal).
 * Kept here so the Edge Function bundle has no imports outside supabase/functions.
 */
export interface PermitRead {
  /** false: the picture is not a receipt/confirmation for boendeparkering, or the dates cannot be read. */
  readable: boolean;
  /** What to do instead, in plain Swedish (when readable is false). */
  problem: string | null;
  pay: "period30" | "day" | "subscription" | null;
  /** First valid day, YYYY-MM-DD. */
  from: string | null;
  /** Last valid day, YYYY-MM-DD (inclusive). */
  to: string | null;
  /** Boendekod / zone code as shown, e.g. "30". */
  code: string | null;
  /** Registration number as shown, e.g. "ABC123". */
  plate: string | null;
  /** Residents' parking area as shown, e.g. "Vasastaden". */
  area: string | null;
}

export const PERMIT_READ_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["readable", "problem", "pay", "from", "to", "code", "plate", "area"],
  properties: {
    readable: { type: "boolean" },
    problem: { type: ["string", "null"] },
    pay: { type: ["string", "null"], enum: ["period30", "day", "subscription", null] },
    from: { type: ["string", "null"] },
    to: { type: ["string", "null"] },
    code: { type: ["string", "null"] },
    plate: { type: ["string", "null"] },
    area: { type: ["string", "null"] },
  },
} as const;

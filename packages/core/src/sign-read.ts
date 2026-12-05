/**
 * AI sign reading: what Claude reads off a photographed parking sign, turned
 * into our Rule list, and compared with the city's rules for the same place.
 *
 * Swedish sign conventions (vägmärkesförordningen):
 *  - plain time on a plate = vardagar except the day before a red day
 *  - time in (parentheses) = the day before Sunday/holiday (usually Saturday)
 *  - red time = Sundays and holidays
 * The day types are applied with the real calendar (red days, aftnar) for the
 * coming 7 days, same as ltfRules.
 */
import { addDays, signDayType, weekdayOf, type CalDate, type SignDay } from "./calendar.ts";
import { assess, type Assessment, type LocalTime, type Rule, type Weekday } from "./rules.ts";

export type SignDayToken = SignDay | "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun" | "all";
export type SignRuleKind = "paid" | "max_duration" | "no_parking" | "no_stopping" | "service";

/** One rule as read from the sign (the JSON the read-sign function returns). */
export interface SignRule {
  kind: SignRuleKind;
  days: SignDayToken[];
  /** "08:00" */
  start: string;
  /** "18:00", "24:00" for end of day */
  end: string;
  price_per_hour: number | null;
  max_minutes: number | null;
  /** The plate text this rule comes from, e.g. "Avgift 8–18 (11–17)". */
  text: string;
}

export interface SignReading {
  /** False if the photo is not a readable parking sign. */
  readable: boolean;
  /** Why not readable, in plain Swedish. */
  problem: string | null;
  /** Every sign and plate as written, top to bottom. */
  plates: string[];
  rules: SignRule[];
  /** Things that matter but are not times: "Boende Kungsholmen", "Datumparkering". */
  notes: string[];
}

/** JSON schema for structured outputs (kept in sync with SignReading). */
export const SIGN_READING_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["readable", "problem", "plates", "rules", "notes"],
  properties: {
    readable: { type: "boolean" },
    problem: { type: ["string", "null"] },
    plates: { type: "array", items: { type: "string" } },
    rules: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "days", "start", "end", "price_per_hour", "max_minutes", "text"],
        properties: {
          kind: { type: "string", enum: ["paid", "max_duration", "no_parking", "no_stopping", "service"] },
          days: { type: "array", items: { type: "string", enum: ["weekday", "day_before_red", "red", "mon", "tue", "wed", "thu", "fri", "sat", "sun", "all"] } },
          start: { type: "string" },
          end: { type: "string" },
          price_per_hour: { type: ["number", "null"] },
          max_minutes: { type: ["integer", "null"] },
          text: { type: "string" },
        },
      },
    },
    notes: { type: "array", items: { type: "string" } },
  },
} as const;

const WD: Record<string, Weekday> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 };

/** "8", "08:00", "8.30", "24" -> minutes after midnight, or null. */
export function signClock(s: string): number | null {
  const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*$/.exec(s);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2] ?? 0);
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return null;
  return h * 60 + min;
}

function dayMatches(tokens: SignDayToken[], cls: SignDay, wd: Weekday): boolean {
  if (tokens.length === 0 || tokens.includes("all")) return true;
  return tokens.some((t) => t === cls || WD[t] === wd);
}

/** Rules for the next 7 days from `today`, honouring red days. Unknown price -> `fallbackPrice` or 0. */
export function signRules(reading: SignReading, today: CalDate, fallbackPrice: number | null = null): Rule[] {
  if (!reading.readable) return [];
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => ({ wd: weekdayOf(d) as Weekday, cls: signDayType(d) }));
  const out: Rule[] = [];
  for (const r of reading.rules) {
    const s = signClock(r.start), e = signClock(r.end);
    if (s === null || e === null) continue;
    const allDay = s === e;
    const start = allDay ? 0 : s, end = allDay || e === 1440 ? 1440 : e;
    const days = week.filter((d) => dayMatches(r.days, d.cls, d.wd)).map((d) => d.wd);
    if (!days.length) continue;
    // Overnight windows (22–6) start on the matching day and run into the next.
    const window = { days, start, end: end === 1440 && start === 0 ? 1440 : end };
    const note = r.text || undefined;
    switch (r.kind) {
      case "paid":
        out.push({ kind: "paid", zoneCode: "Avgift", pricePerHourSek: r.price_per_hour ?? fallbackPrice ?? 0, window });
        break;
      case "max_duration":
        if (r.max_minutes && r.max_minutes > 0) out.push({ kind: "max_duration", minutes: r.max_minutes, window });
        break;
      case "no_parking":
      case "no_stopping":
        out.push({ kind: "no_parking", note, window });
        break;
      case "service":
        out.push({ kind: "service_day", note, window });
        break;
    }
  }
  return out;
}

export type SignVerdict =
  /** Sign and city say the same. */
  | "agree"
  /** They differ: the answer uses the strictest of both. */
  | "differ"
  /** No city data here: the answer is the sign alone. */
  | "sign_only";

export interface SignCombined {
  verdict: SignVerdict;
  assessment: Assessment;
  /** What the sign alone says. */
  sign: Assessment;
}

const near = (a: number | null | undefined, b: number | null | undefined, tol = 10) =>
  (a == null && b == null) || (a != null && b != null && Math.abs(a - b) <= tol);

/** Same answer for the user (allowed, fee, deadline) within 10 minutes. */
export function sameAnswer(a: Assessment, b: Assessment): boolean {
  return a.allowedNow === b.allowedNow
    && a.paidNow === b.paidNow
    && near(a.minutesUntilDeadline, b.minutesUntilDeadline)
    && near(a.paidUntil, b.paidUntil)
    && near(a.nextPaidStart, b.nextPaidStart)
    && near(a.blockedUntil, b.blockedUntil);
}

/**
 * Sign + city. If both give the same answer: agree. Otherwise every rule from
 * both counts (any ban blocks, earliest deadline, fee if either has one), so the
 * user is never told more than the strictest of the two allows.
 */
export function combineSignAndCity(sign: Rule[], city: Rule[] | null, now: LocalTime, lookahead = 7 * 24 * 60): SignCombined {
  const signA = assess(sign, now, lookahead);
  if (!city || city.length === 0) return { verdict: "sign_only", assessment: signA, sign: signA };
  // Fee amount: the city knows it, signs rarely show it.
  const cityPrice = city.find((r) => r.kind === "paid")?.pricePerHourSek ?? null;
  const signPriced = cityPrice ? sign.map((r) => (r.kind === "paid" && !r.pricePerHourSek ? { ...r, pricePerHourSek: cityPrice } : r)) : sign;
  const cityA = assess(city, now, lookahead);
  const signP = assess(signPriced, now, lookahead);
  if (sameAnswer(cityA, signP)) return { verdict: "agree", assessment: cityA, sign: signP };
  const both = assess([...city, ...signPriced], now, lookahead);
  return { verdict: "differ", assessment: both, sign: signP };
}

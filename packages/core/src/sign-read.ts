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
import { evaluateSign, groupPlates, type Plate, type PlateTime, type RetakeCode, type SignTranscription } from "./sign-engine.ts";

const hasCondition = (p: Plate) => p.fee || !!p.max_minutes || !!p.disc || p.vehicles_except;

export type SignDayToken = SignDay | "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun" | "all";
export type SignRuleKind = "paid" | "max_duration" | "no_parking" | "no_stopping" | "service" | "reserved";

/** Vehicle / user groups a sign can reserve a spot for (symbol or text on the plate). */
export type SignVehicle = "personbil" | "lastbil" | "buss" | "motorcykel" | "moped" | "husbil" | "taxi" | "laddande_elbil" | "rorelsehindrad" | "lastplats";
export const SIGN_VEHICLES: SignVehicle[] = ["personbil", "lastbil", "buss", "motorcykel", "moped", "husbil", "taxi", "laddande_elbil", "rorelsehindrad", "lastplats"];

/** Swedish plural for "Bara för …". */
const VEHICLE_SV: Record<SignVehicle, string> = {
  personbil: "personbilar", lastbil: "lastbilar", buss: "bussar", motorcykel: "motorcyklar", moped: "mopeder",
  husbil: "husbilar", taxi: "taxi", laddande_elbil: "elbilar som laddar", rorelsehindrad: "rörelsehindrade med tillstånd", lastplats: "lastning och lossning",
};

/** Who is parking: vehicle type plus permits (e.g. "rorelsehindrad"). Default: an ordinary car. */
export interface SignUser {
  vehicle: SignVehicle;
  permits?: SignVehicle[];
}
export const DEFAULT_SIGN_USER: SignUser = { vehicle: "personbil" };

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
  /**
   * Empty: the rule applies to everyone. Otherwise only to these vehicles.
   * For kind "reserved": the spot is ONLY for these, everyone else may not park.
   */
  only_for: SignVehicle[];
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
  /** Vehicles the spot is only for (symbol under the P sign). Empty: all vehicles. */
  spot_for?: SignVehicle[];
  /** May an ordinary car (personbil, no permit) park here at all, at some time? */
  car_allowed?: "yes" | "no" | "unclear";
  /**
   * Schema v2 (2026-12-05): the AI's plate-by-plate transcription. When present, the rule
   * engine (sign-engine.ts) decides everything and the fields above are derived from it.
   */
  transcription?: SignTranscription;
  /** Engine/schema version the server wrote (3 since 2026-12-05 evening). */
  engine?: number;
  /** Set by normalizeReading when not readable: which problem, so the app words it in the user's language. */
  problem_code?: RetakeCode | null;
  /** Set by normalizeReading: times read from a plate with no main sign above it. */
  seen_times?: PlateTime[];
  /** Set by normalizeReading: the photo is fine but one fact is missing or a plate is unknown. */
  missing?: { title: string; detail: string } | null;
  /** Set by normalizeReading: why, one short line per sign/plate that decided something. */
  explain?: string[];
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

const DAY_SV: Record<string, string> = {
  weekday: "vardagar", day_before_red: "dag före röd dag", red: "sön- och helgdagar", all: "",
  mon: "måndag", tue: "tisdag", wed: "onsdag", thu: "torsdag", fri: "fredag", sat: "lördag", sun: "söndag",
};
const two = (m: number) => {
  const h = String(Math.floor(m / 60)).padStart(2, "0");
  return m % 60 ? `${h}:${String(m % 60).padStart(2, "0")}` : h;
};
/** "fredag 00–06", "vardagar 07–19", "" for all days and all day. */
function whenSv(days: SignDayToken[], start: number, end: number): string {
  const d = days.map((x) => DAY_SV[x] ?? "").filter(Boolean).join(", ");
  const t = start === 0 && end === 1440 ? "" : `${two(start)}–${two(end)}`;
  return [d, t].filter(Boolean).join(" ");
}

/** Does a rule limited to `only_for` concern this user? */
function concerns(onlyFor: SignVehicle[] | undefined, user: SignUser): boolean {
  if (!onlyFor || onlyFor.length === 0) return true;
  return onlyFor.includes(user.vehicle) || (user.permits ?? []).some((p) => onlyFor.includes(p));
}

/** "Bara för lastbilar" */
export function reservedText(onlyFor: SignVehicle[]): string {
  return `Bara för ${onlyFor.map((v) => VEHICLE_SV[v] ?? v).join(" och ")}`;
}

/** Rules for the next 7 days from `today` for `user`, honouring red days. Unknown price -> `fallbackPrice` or 0. */
export function signRules(reading: SignReading, today: CalDate, fallbackPrice: number | null = null, user: SignUser = DEFAULT_SIGN_USER): Rule[] {
  if (reading.transcription) {
    const res = evaluateSign(reading.transcription, today, user, fallbackPrice);
    return res.status === "ok" ? res.rules : [];
  }
  if (!reading.readable) return [];
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => ({ wd: weekdayOf(d) as Weekday, cls: signDayType(d) }));
  const out: Rule[] = [];
  // The whole spot is for other vehicles (or the AI says an ordinary car may never park): a ban, always.
  const spotFor = reading.spot_for ?? [];
  const allWeek = { days: week.map((d) => d.wd), start: 0, end: 1440 };
  if (spotFor.length && !concerns(spotFor, user)) out.push({ kind: "no_parking", note: reservedText(spotFor), window: allWeek });
  else if (!spotFor.length && reading.car_allowed === "no" && user.vehicle === "personbil")
    out.push({ kind: "no_parking", note: "Skylten tillåter inte parkering för personbilar", window: allWeek });
  for (const r of reading.rules) {
    const s = signClock(r.start), e = signClock(r.end);
    if (s === null || e === null) continue;
    const allDay = s === e;
    const start = allDay ? 0 : s, end = allDay || e === 1440 ? 1440 : e;
    const days = week.filter((d) => dayMatches(r.days, d.cls, d.wd)).map((d) => d.wd);
    if (!days.length) continue;
    const window = { days, start, end };
    const when = whenSv(r.days, start, end);
    const onlyFor = r.only_for ?? [];
    if (r.kind === "reserved") {
      // Spot reserved for others: a ban for this user. Reserved for this user: nothing extra.
      const whole = start === 0 && end === 1440 && r.days.includes("all");
      if (onlyFor.length && !concerns(onlyFor, user) && !(whole && spotFor.length)) out.push({ kind: "no_parking", note: reservedText(onlyFor) + (when ? ` ${when}` : ""), window });
      continue;
    }
    if (!concerns(onlyFor, user)) continue;
    switch (r.kind) {
      case "paid":
        out.push({ kind: "paid", zoneCode: "Avgift", pricePerHourSek: r.price_per_hour ?? fallbackPrice ?? 0, window });
        break;
      case "max_duration":
        if (r.max_minutes && r.max_minutes > 0) out.push({ kind: "max_duration", minutes: r.max_minutes, window });
        break;
      case "no_parking":
        out.push({ kind: "no_parking", note: `Parkeringsförbud${when ? ` ${when}` : ""}`, window });
        break;
      case "no_stopping":
        out.push({ kind: "no_parking", note: `Stoppförbud${when ? ` ${when}` : ""}`, window });
        break;
      case "service":
        out.push({ kind: "service_day", note: `Städning${when ? ` ${when}` : ""}`, window });
        break;
    }
  }
  return out;
}

/** No answer from this reading: a new photo is needed or something is missing (reading.missing says what). */
export function signUnsure(reading: SignReading): boolean {
  if (reading.missing) return true;
  if (reading.transcription) return evaluateSign(reading.transcription, { y: 2026, m: 1, d: 5 }).status !== "ok";
  return reading.readable && reading.car_allowed === "unclear";
}

/** At most two short notes, never payment info (Betala P, phone numbers, web addresses). */
export function cleanNotes(notes: string[]): string[] {
  return notes
    .map((n) => n.trim())
    .filter((n) => n && n.length <= 60 && !/betala|p-automat|\d{3}\s?\d{3}\s?\d{3}|www\.|\.se\b|taxa\s*\d/i.test(n))
    .slice(0, 2);
}

/** The sign's rules that concern this user (for the "what the sign says" list): reservations for others are kept. */
export function rulesForUser(reading: SignReading, user: SignUser = DEFAULT_SIGN_USER): SignRule[] {
  const rules = reading.transcription ? displayRules(reading.transcription) : reading.rules;
  return rules.filter((r) => r.kind === "reserved" ? !concerns(r.only_for, user) : concerns(r.only_for, user));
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
  /** The sign alone says no (e.g. reserved for lorries) while the city data says yes: the sign wins. */
  signBlocks: boolean;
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
  if (!city || city.length === 0) return { verdict: "sign_only", assessment: signA, sign: signA, signBlocks: false };
  // Fee amount: the city knows it, signs rarely show it.
  const cityPrice = city.find((r) => r.kind === "paid")?.pricePerHourSek ?? null;
  const signPriced = cityPrice ? sign.map((r) => (r.kind === "paid" && !r.pricePerHourSek ? { ...r, pricePerHourSek: cityPrice } : r)) : sign;
  const cityA = assess(city, now, lookahead);
  const signP = assess(signPriced, now, lookahead);
  if (sameAnswer(cityA, signP)) return { verdict: "agree", assessment: cityA, sign: signP, signBlocks: false };
  const both = assess([...city, ...signPriced], now, lookahead);
  return { verdict: "differ", assessment: both, sign: signP, signBlocks: !signP.allowedNow && cityA.allowedNow };
}

// ---------------------------------------------------------------- schema v2 helpers

const TOKEN: Record<PlateTime["format"], SignDayToken> = { plain: "weekday", paren: "day_before_red", red: "red" };
const timeRule = (t: PlateTime) => ({ days: [t.day && t.day !== "none" ? t.day : TOKEN[t.format]] as SignDayToken[], start: t.start, end: t.end });
const ALWAYS = { days: ["all"] as SignDayToken[], start: "00:00", end: "24:00" };

/** The transcription as the old per-rule list, for the "what the sign says" rows. Display only: answers come from evaluateSign. */
export function displayRules(tr: SignTranscription): SignRule[] {
  const groups = groupPlates(tr.plates);
  if (groups === "orphan") return [];
  const out: SignRule[] = [];
  const base = { price_per_hour: null, max_minutes: null };
  for (const g of groups) {
    if (g.main === "zon_slut" || g.main === "datumparkering" || g.main === "sarskilda_villkor") continue;
    const vehicles = [...new Set(g.plates.flatMap((p) => p.vehicles.filter((v): v is SignVehicle => v !== "okand")))];
    const except = g.plates.some((p) => p.vehicles_except && p.vehicles.length);
    const groupTimes = g.plates.filter((p) => p.times.length && !hasCondition(p)).flatMap((p) => p.times);
    const timesOf = (p: Plate) => (p.times.length ? p.times : groupTimes).map(timeRule);
    if (g.main === "parkering" || g.main === "taxi" || g.main === "andamalsplats") {
      const resPlates = g.plates.filter((p) => p.vehicles.length && !p.vehicles_except);
      const reserving = [...new Set([...(g.main === "taxi" ? ["taxi" as SignVehicle] : []), ...resPlates.flatMap((p) => p.vehicles.filter((v): v is SignVehicle => v !== "okand"))])];
      if (reserving.length) {
        const own = resPlates.flatMap((p) => p.times);
        const times = (own.length ? own : groupTimes).map(timeRule);
        for (const t of times.length ? times : [ALWAYS]) out.push({ kind: "reserved", ...t, ...base, only_for: reserving, text: resPlates[0]?.text ?? "Taxi" });
      }
      for (const p of g.plates) {
        if (p.vehicles_except) continue;
        const onlyFor = resPlates.includes(p) ? reserving : [];
        const times = timesOf(p).length ? timesOf(p) : [ALWAYS];
        if (p.fee) for (const t of times) out.push({ kind: "paid", ...t, ...base, price_per_hour: p.price_per_hour, only_for: onlyFor, text: p.text });
        if (p.max_minutes) for (const t of times) out.push({ kind: "max_duration", ...t, ...base, max_minutes: p.max_minutes, only_for: onlyFor, text: p.text });
      }
      continue;
    }
    if (g.plates.some((p) => p.text_kind === "utanfor_markerad_plats" || p.outside_marked)) continue; // shown as the note "Stå bara i en markerad ruta"
    const onlyFor = except ? [] : vehicles;
    const kind: SignRuleKind = g.main === "stoppforbud" || g.main === "ban_tavla_s" ? "no_stopping" : g.plates.some((p) => p.text_kind === "servicetid" || /städ|service|gatusop|rengör/i.test(p.text)) ? "service" : "no_parking";
    const times = g.plates.flatMap((p) => p.times).map(timeRule);
    const text = g.plates.map((p) => p.text).join(" ");
    for (const t of times.length ? times : [ALWAYS]) out.push({ kind, ...t, ...base, only_for: onlyFor, text });
  }
  return out;
}

/**
 * A reading with a v2 transcription, with the old fields filled in from the rule engine, so
 * every screen works the same: a reading the engine cannot use becomes "not readable" with a
 * concrete retake instruction (never "osäkert"). Old (v1) readings are returned as they are.
 */
export function normalizeReading(reading: SignReading, today: CalDate): SignReading {
  const tr = reading.transcription;
  if (!tr) return reading;
  const res = evaluateSign(tr, today);
  if (res.status === "retake") return { ...reading, readable: false, problem: res.retake ?? null, problem_code: res.retakeCode ?? null, seen_times: res.seenTimes, rules: [], notes: [], plates: tr.plates.map((p) => p.text), missing: null, explain: [] };
  if (res.status === "missing") return { ...reading, readable: true, problem: null, rules: [], notes: [], plates: tr.plates.map((p) => p.text), missing: res.missing ?? null, explain: [], car_allowed: "unclear" };
  return {
    ...reading,
    readable: true,
    problem: null,
    missing: null,
    explain: res.explain,
    plates: tr.plates.filter((p: Plate) => p.type !== "betalinfo").map((p) => p.text),
    rules: displayRules(tr),
    notes: res.notes,
    spot_for: res.reservedFor ?? [],
    car_allowed: res.reservedFor ? "no" : "yes",
  };
}

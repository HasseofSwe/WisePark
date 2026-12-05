/**
 * Sign rule engine: the AI only TRANSCRIBES what is on the post (plate by
 * plate, schema below). This file decides what it means for the user, with
 * the rules of Trafikförordningen (1998:1276) and Vägmärkesförordningen
 * (2007:90). The AI never says allowed or forbidden.
 *
 * Principles (Hassan, 2026-12-05):
 *  - Never "osäkert, läs skylten". Either a clear answer, or "retake" with a
 *    concrete instruction (take a clearer photo / the whole post).
 *  - Never green on missing or doubtful data: anything we cannot interpret
 *    gives "retake", and where a reading can mean two things the stricter one
 *    is used.
 *
 * Sign conventions used (VMF 2 kap. 2 §, tilläggstavlor T6/T7):
 *  - plain time "8–18": vardagar utom dag före sön- och helgdag
 *  - time in parentheses "(11–17)": dag före sön- och helgdag (usually Saturday)
 *  - red time: sön- och helgdagar (julafton, midsommarafton, nyårsafton count as helgdag)
 *  - a named day "Fred 0–6": that weekday every week
 *  - no time at all: always
 *  - a time tavla applies to the main sign above it and to the fee/time limit
 *    on the same group; a P sign with a vehicle-type or user tavla means the
 *    spot is reserved for them, and others may not park there (TrF 3 kap. 53 §).
 *  - the small ban tavla Stockholm hangs under P signs (yellow, red-ringed
 *    symbol, "Fred 0–6") is its own parkeringsförbud for all vehicles.
 */
import { addDays, signDayType, weekdayOf, type CalDate } from "./calendar.ts";
import type { Rule, TimeWindow, Weekday } from "./rules.ts";
import { DEFAULT_SIGN_USER, reservedText, type SignUser, type SignVehicle } from "./sign-read.ts";

// ---------------------------------------------------------------- schema

export type PlateType =
  /** E19 P sign */
  | "parkering"
  /** C35 round blue, red ring, one diagonal */
  | "parkeringsforbud"
  /** C39 round blue, red ring, cross */
  | "stoppforbud"
  /** C36 / C37: parking forbidden on odd / even dates */
  | "forbud_udda_datum"
  | "forbud_jamna_datum"
  /** additional plate (tilläggstavla) under a main sign */
  | "tillaggstavla"
  /** how to pay, phone numbers, apps: ignored */
  | "betalinfo"
  /** anything else on the post */
  | "annat";

/** Vehicle and user symbols/words. "okand" = a symbol is there but cannot be identified. */
export type PlateVehicle = SignVehicle | "okand";
export const PLATE_VEHICLES: PlateVehicle[] = ["personbil", "lastbil", "buss", "motorcykel", "moped", "husbil", "taxi", "laddande_elbil", "rorelsehindrad", "lastplats", "okand"];

export type TimeFormat = "plain" | "paren" | "red";
export type DayName = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface PlateTime {
  /** As printed: plain black/white, (in parentheses), or red. */
  format: TimeFormat;
  /** A weekday written before the time ("Fred 0–6"), else "none" (null accepted too). */
  day: DayName | "none" | null;
  /** "HH:MM" */
  start: string;
  /** "HH:MM", "24:00" for end of day */
  end: string;
}

export interface Plate {
  type: PlateType;
  /** Small ban symbol printed ON a tilläggstavla (Stockholm's yellow "Fred 0–6" plate). */
  ban_symbol: "none" | "parkeringsforbud" | "stoppforbud";
  /** Vehicle/user symbols or words on this plate ("Lastplats" text = lastplats). */
  vehicles: PlateVehicle[];
  /** The plate says "Gäller ej …" / "utom …": the vehicles are EXEMPT instead. */
  vehicles_except: boolean;
  /** "30 min" -> 30, "2 tim" -> 120 */
  max_minutes: number | null;
  /** The word "Avgift" is on the plate. */
  fee: boolean;
  /** Only if a kr/tim price is printed ("Taxa 3" is not a price). */
  price_per_hour: number | null;
  times: PlateTime[];
  /** A date period on the plate, "1 nov–15 maj" -> "11-01" / "05-15". */
  date_from: string | null;
  date_to: string | null;
  /** "Boende Kungsholmen" etc. (residents' parking area), else null. */
  boende_area: string | null;
  /** Every character, symbol and time on the plate could be read with certainty. */
  legible: boolean;
  /** The plate's text in one short line. */
  text: string;
}

export interface SignTranscription {
  /** False if the photo is not a parking sign post or is too unclear. */
  readable: boolean;
  /** Short Swedish sentence to the driver when not readable. */
  problem: string | null;
  /** The whole post is visible (top sign to bottom plate, nothing cut off). */
  complete: boolean;
  /** Every sign and plate, top to bottom. */
  plates: Plate[];
}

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
          vehicles: { type: "array", items: { type: "string", enum: PLATE_VEHICLES } },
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

// ---------------------------------------------------------------- result

export type EngineStatus = "ok" | "retake";

export interface EngineResult {
  status: EngineStatus;
  /** Rules for the next 7 days (feed to assess / combineSignAndCity). Empty when retake. */
  rules: Rule[];
  /** retake: what the driver should do, one short Swedish sentence. */
  retake?: string;
  /** The spot is reserved for others than this user: e.g. ["lastbil"]. */
  reservedFor?: SignVehicle[];
  /** Short facts worth showing that are not times (e.g. "Boende Kungsholmen"). */
  notes: string[];
}

export const RETAKE = {
  unreadable: "Ta en tydligare bild. Gå närmare så att hela skylten syns skarpt.",
  partial: "Hela stolpen syns inte. Ta en bild där alla skyltar, uppifrån och ned, kommer med.",
  noRule: "Vi hittar ingen parkeringsskylt på bilden. Fota skylten som gäller där du står.",
  symbol: "En symbol på skylten gick inte att läsa. Ta en bild närmare.",
  time: "En tid på skylten gick inte att läsa. Ta en bild närmare.",
} as const;

// ---------------------------------------------------------------- engine

const DAY_WD: Record<DayName, Weekday> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 };
const DAY_SV: Record<DayName, string> = { mon: "måndag", tue: "tisdag", wed: "onsdag", thu: "torsdag", fri: "fredag", sat: "lördag", sun: "söndag" };

/** "8", "08:00", "8.30", "24" -> minutes after midnight, or null. */
export function plateClock(s: string): number | null {
  const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*$/.exec(s ?? "");
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2] ?? 0);
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return null;
  return h * 60 + min;
}

/** "11-01" -> [11, 1] */
function monthDay(s: string | null): [number, number] | null {
  const m = /^\s*(\d{1,2})-(\d{1,2})\s*$/.exec(s ?? "");
  if (!m) return null;
  const mo = Number(m[1]), d = Number(m[2]);
  return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? [mo, d] : null;
}

/** Is `c` inside the period from–to (may wrap the new year)? No period: always. */
export function inPeriod(c: CalDate, from: string | null, to: string | null): boolean {
  const a = monthDay(from), b = monthDay(to);
  if (!a || !b) return true;
  const k = c.m * 100 + c.d, ka = a[0] * 100 + a[1], kb = b[0] * 100 + b[1];
  return ka <= kb ? k >= ka && k <= kb : k >= ka || k <= kb;
}

interface Day { date: CalDate; wd: Weekday; cls: ReturnType<typeof signDayType> }

/** Does a printed time apply on this day? */
const named = (t: PlateTime): DayName | null => (t.day && t.day !== "none" ? t.day : null);

function timeOn(t: PlateTime, d: Day): boolean {
  const day = named(t);
  if (day) return DAY_WD[day] === d.wd;
  if (t.format === "plain") return d.cls === "weekday";
  if (t.format === "paren") return d.cls === "day_before_red";
  return d.cls === "red";
}

/** Windows (one per matching day) for a set of times, honouring a date period. No times: all day every day. */
function windows(times: PlateTime[], week: Day[], period: { from: string | null; to: string | null }, onlyDates?: (d: Day) => boolean): TimeWindow[] {
  const out: TimeWindow[] = [];
  for (const d of week) {
    if (!inPeriod(d.date, period.from, period.to)) continue;
    if (onlyDates && !onlyDates(d)) continue;
    if (!times.length) {
      out.push({ days: [d.wd], start: 0, end: 1440 });
      continue;
    }
    for (const t of times) {
      if (!timeOn(t, d)) continue;
      const s = plateClock(t.start)!, e = plateClock(t.end)!;
      out.push({ days: [d.wd], start: s === e ? 0 : s, end: s === e || e === 1440 ? 1440 : e });
    }
  }
  return out;
}

const two = (m: number) => {
  const h = String(Math.floor(m / 60)).padStart(2, "0");
  return m % 60 ? `${h}:${String(m % 60).padStart(2, "0")}` : h;
};
function whenSv(times: PlateTime[]): string {
  return times
    .map((t) => {
      const s = plateClock(t.start)!, e = plateClock(t.end)!;
      const span = `${two(s)}–${two(e === 1440 ? 1440 : e)}`;
      const day = named(t);
      if (day) return `${DAY_SV[day]} ${span}`;
      return t.format === "plain" ? `vardagar ${span}` : t.format === "paren" ? `dag före helgdag ${span}` : `sön- och helgdagar ${span}`;
    })
    .join(", ");
}

/** A main sign with its tilläggstavlor. */
export interface PlateGroup { main: PlateType | "ban_tavla_p" | "ban_tavla_s"; plates: Plate[] }

const MAIN: PlateType[] = ["parkering", "parkeringsforbud", "stoppforbud", "forbud_udda_datum", "forbud_jamna_datum"];

export function groupPlates(plates: Plate[]): PlateGroup[] | "orphan" {
  const out: PlateGroup[] = [];
  for (const p of plates) {
    if (p.type === "betalinfo" || p.type === "annat") continue;
    if (MAIN.includes(p.type)) out.push({ main: p.type, plates: [p] });
    else if (p.ban_symbol !== "none") out.push({ main: p.ban_symbol === "stoppforbud" ? "ban_tavla_s" : "ban_tavla_p", plates: [p] });
    else if (!out.length) return "orphan";
    else out[out.length - 1]!.plates.push(p);
  }
  return out;
}

/** Does a vehicle list concern this user? */
function qualifies(list: SignVehicle[], user: SignUser): boolean {
  return list.includes(user.vehicle) || (user.permits ?? []).some((p) => list.includes(p));
}

/**
 * Turns a transcription into rules for `user` for the 7 days from `today`.
 * Pure and deterministic: the same transcription always gives the same answer.
 */
export function evaluateSign(tr: SignTranscription, today: CalDate, user: SignUser = DEFAULT_SIGN_USER, fallbackPrice: number | null = null): EngineResult {
  const retake = (why: string): EngineResult => ({ status: "retake", rules: [], retake: why, notes: [] });
  if (!tr.readable) return retake(tr.problem?.trim() || RETAKE.unreadable);
  const relevant = tr.plates.filter((p) => p.type !== "betalinfo" && p.type !== "annat");
  if (!relevant.length) return retake(RETAKE.noRule);
  if (relevant.some((p) => !p.legible)) return retake(RETAKE.unreadable);
  if (relevant.some((p) => p.vehicles.includes("okand"))) return retake(RETAKE.symbol);
  if (relevant.some((p) => p.times.some((t) => plateClock(t.start) === null || plateClock(t.end) === null))) return retake(RETAKE.time);
  if (relevant.some((p) => (p.date_from || p.date_to) && (!monthDay(p.date_from) || !monthDay(p.date_to)))) return retake(RETAKE.time);
  const groups = groupPlates(tr.plates);
  if (groups === "orphan") return retake(RETAKE.partial);
  if (!tr.complete) return retake(RETAKE.partial);

  const week: Day[] = Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((date) => ({ date, wd: weekdayOf(date) as Weekday, cls: signDayType(date) }));
  const rules: Rule[] = [];
  const notes: string[] = [];
  let reservedFor: SignVehicle[] | undefined;

  for (const g of groups) {
    for (const p of g.plates) if (p.boende_area) notes.push(`Boende ${p.boende_area.replace(/^boende\s*/i, "")}`.trim());
    // Times without their own fee/limit (a separate time tavla) apply to the whole group.
    const groupTimes = g.plates.filter((p) => p.times.length && !p.fee && !p.max_minutes && !p.vehicles.length).flatMap((p) => p.times);
    const groupPeriod = g.plates.find((p) => p.date_from && p.date_to) ?? { date_from: null, date_to: null };
    const period = { from: groupPeriod.date_from, to: groupPeriod.date_to };
    const vehicles = [...new Set(g.plates.flatMap((p) => p.vehicles as SignVehicle[]))];
    const except = g.plates.some((p) => p.vehicles_except && p.vehicles.length);

    if (g.main === "parkering") {
      // Reservation: P + vehicle/user symbol. Others may not park there (TrF 3 kap. 53 § första stycket 8).
      const reserving = vehicles;
      if (reserving.length && !except && !qualifies(reserving, user)) {
        const vp = g.plates.filter((p) => p.vehicles.length);
        // Times on the vehicle tavla limit the reservation, unless they belong to a fee or time limit on the same
        // tavla ("Lastbil 30 min Avgift 7–19"): then the stricter reading, reserved all the time, is used.
        const limited = vp.every((p) => p.times.length && !p.fee && !p.max_minutes);
        const times = limited ? vp.flatMap((p) => p.times) : [];
        const note = reservedText(reserving);
        for (const w of windows(times, week, period)) rules.push({ kind: "no_parking", note: times.length ? `${note} ${whenSv(times)}` : note, window: w });
        reservedFor = reserving;
        continue; // fee and time limits on a spot the user may not use do not matter
      }
      if (except && qualifies(vehicles, user)) {
        // "P – gäller ej lastbil": an exempted user may not use this P at all. Strict reading: not allowed here.
        for (const w of windows(groupTimes, week, period)) rules.push({ kind: "no_parking", note: `Gäller inte ${reservedText(vehicles).replace(/^Bara för /, "")}`, window: w });
        continue;
      }
      for (const p of g.plates) {
        const times = p.times.length ? p.times : groupTimes;
        if (p.fee) for (const w of windows(times, week, period)) rules.push({ kind: "paid", zoneCode: "Avgift", pricePerHourSek: p.price_per_hour ?? fallbackPrice ?? 0, window: w });
        if (p.max_minutes && p.max_minutes > 0) for (const w of windows(times, week, period)) rules.push({ kind: "max_duration", minutes: p.max_minutes, window: w });
      }
      continue;
    }

    // Bans: main sign, or a ban symbol on a tavla. Times: on the ban plate itself or a tavla under it.
    const stop = g.main === "stoppforbud" || g.main === "ban_tavla_s";
    const ownTimes = g.plates.flatMap((p) => p.times);
    // A ban limited to vehicles ("lastbil") or with exemptions ("gäller ej …").
    if (vehicles.length) {
      const hit = qualifies(vehicles, user);
      if (except ? hit : !hit) continue;
    }
    const service = g.plates.some((p) => /städ|service|gatusop|rengör/i.test(p.text));
    const parity = g.main === "forbud_udda_datum" ? 1 : g.main === "forbud_jamna_datum" ? 0 : null;
    const onlyDates = parity === null ? undefined : (d: Day) => d.date.d % 2 === parity;
    const label = parity === 1 ? "Parkeringsförbud udda datum" : parity === 0 ? "Parkeringsförbud jämna datum" : stop ? "Stoppförbud" : service ? "Städning" : "Parkeringsförbud";
    const when = whenSv(ownTimes);
    for (const w of windows(ownTimes, week, period, onlyDates))
      rules.push({ kind: service ? "service_day" : "no_parking", note: when ? `${label} ${when}` : label, window: w });
  }

  if (!groups.length) return retake(RETAKE.noRule);
  return { status: "ok", rules, reservedFor, notes: [...new Set(notes)].slice(0, 2) };
}

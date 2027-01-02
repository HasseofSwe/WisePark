/**
 * How WisePark reads one record of Stockholm's "ptillaten" data (LTF-Tolken).
 *
 * Every field combination found in the full dataset (20 195 records, fetched 2026-12-11) has an
 * explicit meaning here, with the evidence in docs/DATAGRANSKNING.md. Anything we have not
 * seen or cannot explain is "unknown": the answer then asks the user to check the sign
 * instead of guessing. The test `ltf-fulldata.test.ts` runs the whole dataset through this
 * file and fails when a new combination appears.
 */
import { isoWeekNumber, signDayType, weekdayOf, type CalDate, type SignDay } from "./calendar.ts";
import { decisionFor, decisionNotCompared, decisionUnreadable, purposeName, PURPOSE_CODES } from "./ltf-decision.ts";
import type { Weekday } from "./rules.ts";

export interface LtfProps {
  [k: string]: unknown;
}
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** 600 -> 360 minutes, 1930 -> 1170. */
const mins = (v: number) => Math.floor(v / 100) * 60 + (v % 100);

export const WEEKDAYS: Record<string, Weekday> = { måndag: 1, tisdag: 2, onsdag: 3, torsdag: 4, fredag: 5, lördag: 6, söndag: 7 };

// ---- PARKING_RATE: all 11 texts in the dataset ----
export interface RatePart {
  pricePerHourSek: number;
  days: SignDay[];
  start: number;
  end: number;
}
export interface ParsedRate {
  zoneCode: string | null;
  free: boolean;
  parts: RatePart[];
  /** false if the text is not one we have verified. */
  understood: boolean;
  /** The parts we could not read, for the "check the sign" note. */
  unknown: string[];
}
const W: SignDay[] = ["weekday"], B: SignDay[] = ["day_before_red"], BR: SignDay[] = ["day_before_red", "red"];
const ALL: SignDay[] = ["weekday", "day_before_red", "red"];
const h = (a: number, b: number) => ({ start: a * 60, end: b * 60 });
/** Normalised text (without the "Boende: …" tail) -> meaning. "övrig tid" fills the rest of every day class. */
const RATES: Record<string, { zone: string | null; parts: [number, SignDay[], number, number][]; other?: number; assumption?: string }> = {
  "avgiftsfri": { zone: null, parts: [] },
  "taxa 1: 55 kr/tim alla dagar 00-24": { zone: "Taxa 1", parts: [[55, ALL, 0, 24]] },
  "taxa 2: 31 kr/tim vardagar 7-21 och dag före helgdag och helgdag 9-19, 20 kr/tim övrig tid": { zone: "Taxa 2", parts: [[31, W, 7, 21], [31, BR, 9, 19]], other: 20 },
  "taxa 3: 20 kr/tim vardagar 7-19, 15 kr/tim dag före helgdag 11-17": { zone: "Taxa 3", parts: [[20, W, 7, 19], [15, B, 11, 17]] },
  "taxa 4: 10 kr/tim vardagar 7-19, dag före helgdag 11-17": { zone: "Taxa 4", parts: [[10, W, 7, 19], [10, B, 11, 17]] },
  "taxa 5: 5 kr/tim vardagar 7-19": { zone: "Taxa 5", parts: [[5, W, 7, 19]] },
  "taxa 11: vardagar utom vardag före sön- och helgdag, vardag före sön- och helgdag och sön- och helgdag, 13,75 kr/tim.": { zone: "Taxa 11", parts: [[13.75, ALL, 0, 24]], assumption: "tider saknas i texten, vi antar dygnet runt" },
  "taxa 12: vardagar utom vardag före sön- och helgdag klockan 07.00 - 21.00, vardag före sön- och helgdag klockan 9.00 - 19.00 och sön- och helgdag klockan 9.00 - 19.00, 7,75 kr/tim. övrig tid 5 kr/tim.": { zone: "Taxa 12", parts: [[7.75, W, 7, 21], [7.75, BR, 9, 19]], other: 5 },
  "taxa 13: vardagar utom vardag före sön- och helgdag klockan 7.00 - 19.00, 5 kr/tim. vardag före sön- och helgdag klockan 11.00 - 17.00, 3,75 kr/tim.": { zone: "Taxa 13", parts: [[5, W, 7, 19], [3.75, B, 11, 17]] },
  "taxa 14: vardagar utom vardag före sön- och helgdag klockan 07.00 - 19.00 och vardag före sön- och helgdag klockan 11.00 - 17.00, 2,50 kr/tim.": { zone: "Taxa 14", parts: [[2.5, W, 7, 19], [2.5, B, 11, 17]] },
  "taxa 15: vardagar utom vardag före sön- och helgdag klockan 07.00 - 19.00, 2,50 kr/tim.": { zone: "Taxa 15", parts: [[2.5, W, 7, 19]] },
};
const normRate = (t: string) => t.replace(/&lt;|&gt;/g, "").replace(/\s+/g, " ").trim().toLowerCase().replace(/,? ?boende:.*$/, "").trim();

/** Known rate texts only. Anything else: understood=false (the user is asked to read the sign). */
export function lookupRate(text: string): ParsedRate | null {
  const e = RATES[normRate(text)];
  if (!e) return null;
  const parts: RatePart[] = e.parts.map(([p, days, a, b]) => ({ pricePerHourSek: p, days, ...h(a, b) }));
  if (e.other !== undefined) {
    // "övrig tid": every minute of each kind of day that no part covers.
    for (const cls of ALL) {
      const taken = parts.filter((x) => x.days.includes(cls)).map((x) => [x.start, x.end] as const).sort((a, b) => a[0] - b[0]);
      let at = 0;
      for (const [a, b] of taken) {
        if (a > at) parts.push({ pricePerHourSek: e.other, days: [cls], start: at, end: a });
        at = Math.max(at, b);
      }
      if (at < 1440) parts.push({ pricePerHourSek: e.other, days: [cls], start: at, end: 1440 });
    }
  }
  return { zoneCode: e.zone, free: e.parts.length === 0 && e.other === undefined, parts, understood: !e.assumption, unknown: e.assumption ? [e.assumption] : [] };
}
export const KNOWN_RATE_TEXTS = Object.keys(RATES);
export { normRate };

// ---- one record ----
/** VF_PLATS_TYP values we can explain (null = field missing). The numbers 7, 17, 18, 20, 22 are ändamålsplatser (ltf-decision.ts). */
export const KNOWN_PLATS_TYP = new Set([
  "P Avgift, boende", "Avgiftsfri parkering", "Reserverad p-plats rörelsehindrad", "P-avgift endast besök", ...Object.keys(PURPOSE_CODES),
  "Reserverad p-plats motorcykel boende", "Reserverad p-plats cykel", "Reserverad p-plats motorcykel endast besök",
  "Reserverad p-plats beskickningsbil", "Tidsreglerat parkerings-/stoppförbud", "Reserverad p-plats buss",
  "Reserverad p-plats motorcykel", "Reserverad p-plats utryckningsfordon", "Reserverad p-plats personbil", "Reserverad p-plats lastbil",
]);

export type RecordKind =
  /** START_WEEKDAY + times, end < start: allowed from `start` until `end` a week later, so NOT allowed end..start on that weekday (Servicetid). */
  | "service"
  /** Tidsreglerat parkerings-/stoppförbud with weekday + times and end > start: forbidden start..end that weekday. */
  | "ban"
  /** Ändamålsplats (lastplats, taxi, på- och avstigning): ordinary cars may NOT park during its times. Exact times from the decision when we have it. */
  | "purpose"
  /** Ordinary parking where the record leaves something out (time limit, cleaning, only certain times): the rules come from the decision. */
  | "decision"
  /** Times (+ day type, or a weekday) without a ban: the window in which this regulation (fee, time limit, reserved spot) is in force. Forbids nothing. */
  | "window"
  /** No times: in force all the time. */
  | "plain"
  /** Not explained: ask the user to read the sign. */
  | "unknown";

export interface Interp {
  kind: RecordKind;
  why: string;
  /** Short description for "we could not read …", for unknown records. */
  what?: string;
}

export function dayTypeClasses(dt: string): SignDay[] | null {
  if (dt === "vardag utom vardag före sön- och helgdag") return ["weekday"];
  if (dt === "vardag före sön- och helgdag") return ["day_before_red"];
  if (dt === "sön- och helgdag") return ["red"];
  if (dt === "vardag") return ["weekday", "day_before_red"];
  return null;
}

/** "Servicetid onsdag 08:00–16:00 …" in OTHER_INFO. */
export const SERVICE_TEXT = /servicetid\s+(måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag)\s+(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/i;

export function interpret(p: LtfProps): Interp {
  const typ = p.VF_PLATS_TYP === undefined || p.VF_PLATS_TYP === null ? null : String(p.VF_PLATS_TYP);
  const s = num(p.START_TIME), e = num(p.END_TIME);
  const wd = str(p.START_WEEKDAY) ? WEEKDAYS[str(p.START_WEEKDAY).toLowerCase()] : undefined;
  const dt = str(p.DAY_TYPE);
  const unknown = (why: string, what: string): Interp => ({ kind: "unknown", why, what });
  const decision = decisionFor(p);
  if (decision) return decision.bay ? { kind: "purpose", why: "ändamålsplats: tiderna står i stadens beslut" } : { kind: "decision", why: "datan utelämnar något: reglerna kommer från stadens beslut" };
  if (decisionUnreadable(p)) return unknown("beslutstexten går inte att läsa maskinellt", str(p.OTHER_INFO) || "stadens beslut");
  if (decisionNotCompared(p)) return unknown("nytt beslut som inte är jämfört än", "tidsgränsen");
  if (typ !== null && !KNOWN_PLATS_TYP.has(typ)) return unknown("okänd platstyp", `platstyp ${typ}`);
  if (str(p.START_WEEKDAY) && !wd) return unknown("okänd veckodag", str(p.START_WEEKDAY));
  if (dt && !dayTypeClasses(dt)) return unknown("okänd dagtyp", dt);
  const ODD = str(p.ODD_EVEN);
  if (ODD && ODD !== "jämna veckor" && ODD !== "udda veckor") return unknown("okänd veckotyp", ODD);
  const name = purposeName(p);
  if (name) {
    // No decision read yet: only the time in the data is known, the rest of the week buildLtfSegment says "check the sign".
    if (s === null || e === null || mins(s) === mins(e)) return unknown("ändamålsplats utan läsbar tid", name);
    return { kind: "purpose", why: "ändamålsplats utan läst beslut: förbjudet under tiden i datan, övrig tid kontrolleras på skylten" };
  }
  if ((s === null) !== (e === null)) return unknown("bara en av start/sluttid", str(p.OTHER_INFO) || "tid");
  if (s === null || e === null) {
    if (wd) return unknown("veckodag utan tid", str(p.START_WEEKDAY));
    if (dt) return unknown("dagtyp utan tid", dt);
    return { kind: "plain", why: "ingen tid: gäller hela tiden" };
  }
  if (wd) {
    const info = str(p.OTHER_INFO);
    const text = SERVICE_TEXT.exec(info);
    const ts = text ? Number(text[2]) * 60 + Number(text[3]) : null, te = text ? Number(text[4]) * 60 + Number(text[5]) : null;
    const textDay = text ? WEEKDAYS[text[1]!.toLowerCase()] : undefined;
    if (mins(e) < mins(s)) {
      // Cross-check with the city's own text: it must say the forbidden time is exactly end..start on the same weekday.
      if (text && !(textDay === wd && ts === mins(e) && te === mins(s))) return unknown("servicetexten stämmer inte med tiderna", info);
      return { kind: "service", why: "veckodag + tid där slut < start: tillåtet från start till slut en vecka senare, alltså ej tillåtet slut..start (Servicetid)" };
    }
    if (typ === "Tidsreglerat parkerings-/stoppförbud" && (!text || (textDay === wd && ts === mins(s) && te === mins(e)))) return { kind: "ban", why: "Tidsreglerat förbud: veckodag + start..slut är förbudstiden" };
    return unknown("veckodag + tid med slut >= start", info || `${str(p.START_WEEKDAY)} ${s}-${e}`);
  }
  if (!dt) return unknown("tid utan veckodag eller dagtyp", str(p.OTHER_INFO) || `tid ${s}-${e}`);
  return { kind: "window", why: "dagtyp + tid utan veckodag: tiden då bestämmelsen (avgift, tidsgräns, reserverad plats) gäller" };
}

/** VALID_FROM / VALID_TO (UTC instants). 78 records in the dataset end in the future (up to 2027-11): they stop applying then. */
export function validOn(p: LtfProps, d: CalDate): boolean {
  const noon = Date.UTC(d.y, d.m - 1, d.d, 12);
  const from = Date.parse(str(p.VALID_FROM)), to = Date.parse(str(p.VALID_TO));
  if (Number.isFinite(from) && noon < from) return false;
  if (Number.isFinite(to) && noon >= to) return false;
  return true;
}

/** Does the record apply on this date? Season is checked by ltfInSeason; this checks validity, week parity and day type. */
export function appliesOn(p: LtfProps, d: CalDate): boolean {
  if (!validOn(p, d)) return false;
  const odd = str(p.ODD_EVEN);
  if (odd === "jämna veckor" && isoWeekNumber(d) % 2 !== 0) return false;
  if (odd === "udda veckor" && isoWeekNumber(d) % 2 !== 1) return false;
  const dt = str(p.DAY_TYPE);
  if (dt) {
    const cls = dayTypeClasses(dt);
    if (cls && !cls.includes(signDayType(d))) return false;
  }
  return true;
}

/** Time limit of a record in minutes (MAX_HOURS, MAX_MINUTES or MAX_DAYS), or null. */
export function maxMinutes(p: LtfProps): number | null {
  const h = num(p.MAX_HOURS), m = num(p.MAX_MINUTES), d = num(p.MAX_DAYS);
  if (h) return Math.round(h * 60);
  if (m) return Math.round(m);
  if (d) return Math.round(d * 24 * 60);
  return null;
}
export { weekdayOf };

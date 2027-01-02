/**
 * Ändamålsplatser (lastplats, taxi, på- och avstigning, skolskjuts) in Stockholm's data.
 *
 * The open data marks them only with a number (VF_PLATS_TYP 7, 17, 18, 20, 22) and gives ONE of the
 * times in the decision. During those times an ordinary car may NOT park. The exact times come from the
 * city's own decisions (Svensk trafikföreskriftssamling), read by scripts/rdt/ into ltf-decisions.ts and
 * looked up by CITATION. A spot without a known decision: forbidden during the time in the data, and
 * "check the sign" the rest of the week, because the data leaves out parts of the decision.
 */
import { addDays, isoWeekNumber, signDayType, weekdayOf, type CalDate, type SignDay } from "./calendar.ts";
import { DECISIONS, READ_TO } from "./ltf-decisions.ts";
import type { LtfProps } from "./ltf-interpret.ts";
import type { Rule, Weekday } from "./rules.ts";

/** VF_PLATS_TYP codes that are ändamålsplats: verified against every decision in the 2026-12-11 data (docs/DATAGRANSKNING.md). */
export const PURPOSE_CODES: Record<string, string> = {
  "7": "Lastplats",
  "17": "Plats för på- och avstigning",
  "18": "Lastplats",
  "20": "Taxiplats",
  "22": "Plats för på- och avstigning av skolelever",
};
/** Kind letter in the table -> the reason shown while ordinary cars may not park. p/x = ordinary parking whose record in the data is incomplete. */
const KINDS: Record<string, string> = { l: "Lastplats", t: "Taxiplats", s: PURPOSE_CODES["22"]!, a: PURPOSE_CODES["17"]!, o: "Plats för särskilt ändamål", p: "", x: "Parkering förbjuden enligt stadens beslut" };

export interface DecisionTime {
  days: (SignDay | Weekday)[];
  start: number;
  end: number;
  /** [from, to] as month*100+day. */
  season?: [number, number];
  /** ISO week parity: 0 even, 1 odd. */
  parity?: 0 | 1;
}
export interface Decision {
  name: string;
  /** false: ordinary parking (kind p or x), not an ändamålsplats. */
  bay: boolean;
  /** Times the spot is kept for its purpose: ordinary cars may not park. */
  purpose: DecisionTime[];
  /** Other times when parking is forbidden (street cleaning). */
  banned: DecisionTime[];
  /** Time limit in minutes, and when it applies (empty = always). */
  maxMinutes: number | null;
  maxTimes: DecisionTime[];
}

const DAYS: Record<string, SignDay> = { w: "weekday", b: "day_before_red", r: "red" };
function parseTimes(s: string): DecisionTime[] {
  return s.split(";").filter(Boolean).map((x) => {
    const m = /^([wbr1-7]+):(\d+)-(\d+)(?:@(\d+)-(\d+))?(?:~([01]))?$/.exec(x);
    if (!m) throw new Error(`Trasig beslutstid: ${x}`);
    return {
      days: [...m[1]!].map((c) => DAYS[c] ?? (Number(c) as Weekday)),
      start: Number(m[2]), end: Number(m[3]),
      season: m[4] ? [Number(m[4]), Number(m[5])] as [number, number] : undefined,
      parity: m[6] === undefined ? undefined : (Number(m[6]) as 0 | 1),
    };
  });
}
/** "l|w:420-1140;b:660-1020|5:0-360|120" -> Decision. Fields: kind | not for ordinary cars | street cleaning | time limit[,times]. */
export function parseDecision(s: string): Decision {
  const [k, purpose, banned, max] = s.split("|");
  const [m, when] = (max ?? "").split(",");
  const name = KINDS[k!];
  if (name === undefined) throw new Error(`Okänt beslut: ${s}`);
  return { name, bay: k !== "p" && k !== "x", purpose: parseTimes(purpose ?? ""), banned: parseTimes(banned ?? ""), maxMinutes: m ? Number(m) : null, maxTimes: parseTimes(when ?? "") };
}

/** The decision was fetched but its wording is not one we can read: the sign must be checked. */
export const UNREADABLE = "?";
export const decisionUnreadable = (p: LtfProps): boolean => row(p) === UNREADABLE;
const row = (p: LtfProps): string | undefined => {
  const id = String(p.CITATION ?? "").replace(/^0180 /, "").trim();
  return Object.hasOwn(DECISIONS, id) ? DECISIONS[id] : undefined;
};

/**
 * A decision newer than the ones we have compared, without a time limit in the data. The data often leaves the
 * limit out (docs/DATAGRANSKNING.md), so until the decision is read the answer is "check the sign", not green.
 */
export const decisionNotCompared = (p: LtfProps): boolean => {
  const id = String(p.CITATION ?? "").replace(/^0180 /, "").trim();
  return /^\d{4}-\d{5}$/.test(id) && id > READ_TO && !Object.hasOwn(DECISIONS, id)
    && ![p.MAX_HOURS, p.MAX_MINUTES, p.MAX_DAYS].some((x) => typeof x === "number")
    && LIMIT_OFTEN_MISSING.has(String(p.VF_PLATS_TYP ?? ""));
};
/** Place types where the decisions often have a time limit that the data lacks. "" = type missing. */
const LIMIT_OFTEN_MISSING = new Set(["P-avgift endast besök", "Avgiftsfri parkering", ""]);

/** The city's decision behind a record, if we have read it: always for ändamålsplatser, otherwise where the data leaves something out. */
export function decisionFor(p: LtfProps): Decision | null {
  const s = row(p);
  return s && s !== UNREADABLE ? parseDecision(s) : null;
}

/** Name of the ändamålsplats, or null for an ordinary parking spot. */
export function purposeName(p: LtfProps): string | null {
  const d = decisionFor(p);
  if (d) return d.bay ? d.name : null;
  return PURPOSE_CODES[String(p.VF_PLATS_TYP ?? "")] ?? null;
}

function on(t: DecisionTime, d: CalDate): boolean {
  if (!t.days.some((x) => (typeof x === "number" ? x === weekdayOf(d) : x === signDayType(d)))) return false;
  if (t.parity !== undefined && isoWeekNumber(d) % 2 !== t.parity) return false;
  if (!t.season) return true;
  const k = d.m * 100 + d.d, [a, b] = t.season;
  return a <= b ? k >= a && k <= b : k >= a || k <= b;
}

/** The decision's rules for the next 7 days from `today`. */
export function decisionRules(dec: Decision, today: CalDate): Rule[] {
  const out: Rule[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i), days = [weekdayOf(d) as Weekday];
    for (const t of dec.purpose) if (on(t, d)) out.push({ kind: "no_parking", note: dec.name, window: { days, start: t.start, end: t.end } });
    for (const t of dec.banned) if (on(t, d)) out.push({ ...(t.end - t.start >= 1440 ? { kind: "no_parking" as const, note: KINDS.x } : { kind: "service_day" as const, note: "Servicetid" }), window: { days, start: t.start, end: t.end } });
    if (!dec.maxMinutes) continue;
    const when = dec.maxTimes.length ? dec.maxTimes.filter((t) => on(t, d)) : [{ start: 0, end: 1440 }];
    for (const t of when) out.push({ kind: "max_duration", minutes: dec.maxMinutes, window: { days, start: t.start, end: t.end } });
  }
  return out;
}

const WD: Record<string, Weekday> = { måndag: 1, tisdag: 2, onsdag: 3, torsdag: 4, fredag: 5, lördag: 6, söndag: 7 };
const MONTHS = ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"];
const SERVICE = /servicetid\s+(måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag)\s+(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})(.*)$/i;
const SEASON = new RegExp(`(\\d{1,2})(?::[ae])?\\s+(${MONTHS.join("|")})\\s*[–-]\\s*(\\d{1,2})(?::[ae])?\\s+(${MONTHS.join("|")})`, "i");

/**
 * Street cleaning written only as text on a record ("Servicetid tisdag 00:00–06:00 1 november–15 maj",
 * "… utom under tiden udda veckor 1 maj - 31 oktober"). About 200 decisions have it nowhere else.
 * null = no cleaning on that date. Anything after the time that we can't read: the cleaning counts every week.
 */
export function serviceTextBan(info: string, d: CalDate): { start: number; end: number } | null {
  const m = SERVICE.exec(info);
  if (!m || WD[m[1]!.toLowerCase()] !== weekdayOf(d)) return null;
  const start = Number(m[2]) * 60 + Number(m[3]), end = Number(m[4]) * 60 + Number(m[5]) || 1440;
  const rest = m[6]!;
  const sm = SEASON.exec(rest);
  const month = (x: string) => MONTHS.indexOf(x.toLowerCase()) + 1;
  const times: DecisionTime = {
    days: [weekdayOf(d) as Weekday], start, end,
    season: sm ? [month(sm[2]!) * 100 + Number(sm[1]), month(sm[4]!) * 100 + Number(sm[3])] : undefined,
    parity: /jämna veckor/i.test(rest) ? 0 : /udda veckor/i.test(rest) ? 1 : undefined,
  };
  const qualified = times.season !== undefined || times.parity !== undefined;
  const applies = !qualified || (/\butom\b/i.test(rest) ? !on(times, d) : on(times, d));
  return applies ? { start, end } : null;
}

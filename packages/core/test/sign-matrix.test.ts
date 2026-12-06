/**
 * Test matrix (Hassan's plan, step "600 testfall"): every combination of
 * main sign × time tavla × vehicle × moment, checked against an independent
 * oracle that applies Trafikförordningen/T6 directly, minute by minute, without
 * the engine's code. Wrong answers are counted separately:
 *  - falskt förbud: the law allows parking, WisePark says no
 *  - falskt tillstånd: the law forbids parking, WisePark says yes (worst case)
 *  - fel avgift: allowed is right, but paid/free is wrong
 * All three must be zero.
 */
import { describe, expect, it } from "vitest";
import { evaluateSign, type Plate, type PlateTime, type SignTranscription } from "../src/sign-engine.ts";
import { assess, type Weekday } from "../src/rules.ts";
import { addDays, signDayType, weekdayOf, type CalDate } from "../src/calendar.ts";
import type { SignUser, SignVehicle } from "../src/sign-read.ts";

// ---------------------------------------------------------------- inputs

const t = (start: string, end: string, format: PlateTime["format"] = "plain", day: PlateTime["day"] = "none"): PlateTime => ({ format, day, start, end });
const plate = (p: Partial<Plate>): Plate => ({
  type: "tillaggstavla", ban_symbol: "none", vehicles: [], vehicles_except: false, max_minutes: null, fee: false, price_per_hour: null,
  disc: false, zone: false, text_kind: "none", arrow: "none", times: [], date_from: null, date_to: null, boende_area: null, legible: true, text: "x", ...p,
});
const main = (type: Plate["type"]) => plate({ type, text: type });
const sign = (...plates: Plate[]): SignTranscription => ({ readable: true, problem: null, complete: true, plates });

const TIMESETS: Record<string, PlateTime[]> = {
  "alltid": [],
  "8–18": [t("08:00", "18:00")],
  "8–18 (11–17)": [t("08:00", "18:00"), t("11:00", "17:00", "paren")],
  "9–18 (9–15) röd 10–14": [t("09:00", "18:00"), t("09:00", "15:00", "paren"), t("10:00", "14:00", "red")],
  "22–06": [t("22:00", "06:00")],
  "22–06 (22–06) röd 22–06": [t("22:00", "06:00"), t("22:00", "06:00", "paren"), t("22:00", "06:00", "red")],
  "Fred 0–6": [t("00:00", "06:00", "plain", "fri")],
  "röd 10–16": [t("10:00", "16:00", "red")],
  "(0–24)": [t("00:00", "24:00", "paren")],
};

const USERS: Record<string, SignUser> = {
  personbil: { vehicle: "personbil", permits: [] },
  lastbil: { vehicle: "lastbil", permits: [] },
  motorcykel: { vehicle: "motorcykel", permits: [] },
  "personbil+PRH": { vehicle: "personbil", permits: ["rorelsehindrad"] },
  elbil: { vehicle: "personbil", permits: ["laddande_elbil"] },
};

// Mondays to holidays: julafton (Thu 24), juldagen (Fri 25), nyårsafton, nyårsdagen, trettondagsafton (Tue 5 Jan, day before red).
const MOMENTS = [
  "2026-12-07 07:30", "2026-12-08 08:00", "2026-12-08 10:00", "2026-12-08 23:00", "2026-12-09 03:00", "2026-12-09 18:00",
  "2026-12-11 03:00", "2026-12-11 23:30", "2026-12-12 12:00", "2026-12-12 23:00", "2026-12-13 03:00", "2026-12-13 12:00",
  "2026-12-23 16:00", "2026-12-24 12:00", "2026-12-25 03:00", "2026-12-31 23:00", "2027-01-01 03:00", "2027-01-05 12:00",
  "2027-04-14 10:00",
];

// ---------------------------------------------------------------- oracle (independent of the engine)

const DAYNUM: Record<string, number> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 };
const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

/** T6: does this printed time start on day `d`? */
function startsOn(x: PlateTime, d: CalDate): boolean {
  if (x.day && x.day !== "none") return weekdayOf(d) === DAYNUM[x.day];
  const cls = signDayType(d);
  return x.format === "plain" ? cls === "weekday" : x.format === "paren" ? cls === "day_before_red" : cls === "red";
}

/** The day whose time is running now (for date rules), or null if none of the times is running. */
function runningSince(times: PlateTime[], d: CalDate, m: number): CalDate | null {
  if (!times.length) return d;
  const y = addDays(d, -1);
  for (const x of times) {
    const s = mins(x.start), e = mins(x.end);
    if (s === e && startsOn(x, d)) return d;
    if (s < e && startsOn(x, d) && m >= s && m < e) return d;
    if (s > e && startsOn(x, d) && m >= s) return d;
    if (s > e && startsOn(x, y) && m < e) return y;
  }
  return null;
}

const winter = (d: CalDate) => d.m >= 11 || d.m <= 3;

interface Expect { allowed: boolean; paid?: boolean }
interface Scenario {
  name: string;
  build: (T: PlateTime[]) => SignTranscription;
  /** What the law says for user `u` when the time tavla is running (`on`, the day it started) or not. */
  law: (u: SignUser, on: CalDate | null) => Expect;
}
const has = (u: SignUser, v: SignVehicle) => u.vehicle === v || (u.permits ?? []).includes(v);

const SCENARIOS: Scenario[] = [
  { name: "P + Avgift (tid)", build: (T) => sign(main("parkering"), plate({ fee: true, times: T })), law: (_u, on) => ({ allowed: true, paid: !!on }) },
  { name: "P + Avgift + separat tidtavla", build: (T) => sign(main("parkering"), plate({ fee: true }), plate({ times: T })), law: (_u, on) => ({ allowed: true, paid: !!on }) },
  { name: "P + 2 tim (tid)", build: (T) => sign(main("parkering"), plate({ max_minutes: 120, times: T })), law: () => ({ allowed: true, paid: false }) },
  { name: "P + lastbil (tid)", build: (T) => sign(main("parkering"), plate({ vehicles: ["lastbil"], times: T })), law: (u, on) => ({ allowed: has(u, "lastbil") || !on }) },
  { name: "P + lastbil 30 min Avgift (tid)", build: (T) => sign(main("parkering"), plate({ vehicles: ["lastbil"], max_minutes: 30, fee: true, times: T })), law: (u, on) => ({ allowed: has(u, "lastbil") || !on, paid: has(u, "lastbil") ? !!on : false }) },
  { name: "P + Avgift + personbil (tid) (Urvädersgränd)", build: (T) => sign(main("parkering"), plate({ fee: true }), plate({ vehicles: ["personbil"], times: T })), law: (u, on) => (has(u, "personbil") ? { allowed: true, paid: !!on } : { allowed: !on }) },
  { name: "P + laddplats (tid)", build: (T) => sign(main("parkering"), plate({ vehicles: ["laddande_elbil"], times: T })), law: (u, on) => ({ allowed: has(u, "laddande_elbil") || !on }) },
  { name: "P + rörelsehindrade (tid)", build: (T) => sign(main("parkering"), plate({ vehicles: ["rorelsehindrad"], times: T })), law: (u, on) => ({ allowed: has(u, "rorelsehindrad") || !on }) },
  { name: "P + gul förbudstavla (tid)", build: (T) => sign(main("parkering"), plate({ ban_symbol: "parkeringsforbud", times: T })), law: (_u, on) => ({ allowed: !on }) },
  { name: "P + gul förbudstavla vinter 1/11–31/3 (tid)", build: (T) => sign(main("parkering"), plate({ ban_symbol: "parkeringsforbud", times: T, date_from: "11-01", date_to: "03-31" })), law: (_u, on) => ({ allowed: !(on && winter(on)) }) },
  { name: "Parkeringsförbud (tid)", build: (T) => sign(main("parkeringsforbud"), plate({ times: T })), law: (_u, on) => ({ allowed: !on }) },
  { name: "Stoppförbud (tid)", build: (T) => sign(main("stoppforbud"), plate({ times: T })), law: (_u, on) => ({ allowed: !on }) },
  { name: "Förbud udda datum (tid)", build: (T) => sign(main("forbud_udda_datum"), plate({ times: T })), law: (_u, on) => ({ allowed: !(on && on.d % 2 === 1) }) },
  { name: "Förbud jämna datum (tid)", build: (T) => sign(main("forbud_jamna_datum"), plate({ times: T })), law: (_u, on) => ({ allowed: !(on && on.d % 2 === 0) }) },
  { name: "Parkeringsförbud + lastbil (tid)", build: (T) => sign(main("parkeringsforbud"), plate({ vehicles: ["lastbil"], times: T })), law: (u, on) => ({ allowed: !(on && has(u, "lastbil")) }) },
  { name: "Parkeringsförbud gäller ej rörelsehindrade (tid)", build: (T) => sign(main("parkeringsforbud"), plate({ vehicles: ["rorelsehindrad"], vehicles_except: true, times: T })), law: (u, on) => ({ allowed: has(u, "rorelsehindrad") || !on }) },
  { name: "Busshållplats (tid)", build: (T) => sign(main("busshallplats"), plate({ times: T })), law: (_u, on) => ({ allowed: !on }) },
  { name: "Taxi (tid)", build: (T) => sign(main("taxi"), plate({ times: T })), law: (_u, on) => ({ allowed: !on }) },
  { name: "Ändamålsplats Lastplats (tid)", build: (T) => sign(main("andamalsplats"), plate({ vehicles: ["lastplats"], times: T })), law: (_u, on) => ({ allowed: !on }) },
  { name: "P-zon + Avgift (tid)", build: (T) => sign(plate({ type: "parkering", zone: true }), plate({ fee: true, times: T })), law: (_u, on) => ({ allowed: true, paid: !!on }) },
];

// ---------------------------------------------------------------- run

function parseAt(at: string) {
  const [y, m, d, h, min] = (at.match(/\d+/g) ?? []).map(Number) as [number, number, number, number, number];
  const date = { y, m, d };
  return { date, minute: h * 60 + min, weekday: weekdayOf(date) as Weekday };
}

interface Miss { kind: "falskt förbud" | "falskt tillstånd" | "fel avgift"; what: string }

function runMatrix() {
  const misses: Miss[] = [];
  let checks = 0;
  const perScenario: Record<string, number> = {};
  for (const sc of SCENARIOS) for (const [tn, T] of Object.entries(TIMESETS)) {
    const tr = sc.build(T);
    for (const at of MOMENTS) {
      const { date, minute, weekday } = parseAt(at);
      const on = runningSince(T, date, minute);
      for (const [un, u] of Object.entries(USERS)) {
        const law = sc.law(u, on);
        const r = evaluateSign(tr, date, u);
        checks++;
        perScenario[sc.name] = (perScenario[sc.name] ?? 0) + 1;
        const what = `${sc.name} | ${tn} | ${at} | ${un}`;
        if (r.status !== "ok") {
          misses.push({ kind: law.allowed ? "falskt förbud" : "falskt tillstånd", what: `${what}: ${r.status}` });
          continue;
        }
        const a = assess(r.rules, { weekday, minute }, 7 * 24 * 60);
        if (a.allowedNow !== law.allowed) misses.push({ kind: law.allowed ? "falskt förbud" : "falskt tillstånd", what });
        else if (law.allowed && law.paid !== undefined && a.paidNow !== law.paid) misses.push({ kind: "fel avgift", what: `${what}: paid ${a.paidNow}` });
      }
    }
  }
  return { misses, checks, perScenario };
}

describe("test matrix (independent oracle)", () => {
  const { misses, checks } = runMatrix();
  const count = (k: Miss["kind"]) => misses.filter((m) => m.kind === k);
  it(`${checks} kontroller: ${SCENARIOS.length} skyltkombinationer × ${Object.keys(TIMESETS).length} tidtavlor × ${MOMENTS.length} tidpunkter × ${Object.keys(USERS).length} fordon`, () => {
    expect(checks).toBeGreaterThan(600);
  });
  it("0 falska tillstånd (WisePark säger ja där lagen säger nej)", () => expect(count("falskt tillstånd").map((m) => m.what)).toEqual([]));
  it("0 falska förbud (WisePark säger nej där lagen säger ja)", () => expect(count("falskt förbud").map((m) => m.what)).toEqual([]));
  it("0 fel avgift", () => expect(count("fel avgift").map((m) => m.what)).toEqual([]));
});

export { runMatrix, SCENARIOS, TIMESETS, MOMENTS, USERS };

/**
 * "Mina platser": the user's own recurring no-parking times for a saved place,
 * e.g. street cleaning "fredag 00–06, jämna veckor". Pure functions.
 *
 * Weeks are ISO weeks (the week numbers in Swedish calendars), so
 * "jämna veckor" = even ISO week numbers.
 */
import { addDays, weekdayOf, stockholmDate, type CalDate } from "./calendar.ts";
import type { Weekday } from "./rules.ts";
import { hhmm, type LtfFeature } from "./ltf.ts";

export type WeekParity = "all" | "even" | "odd";

export interface PlaceRule {
  days: Weekday[];
  weeks: WeekParity;
  /** Minutes after midnight, Stockholm time. */
  start: number;
  /** Minutes after midnight, exclusive; 1440 = midnight at the end of the day. Smaller than `start` = overnight, ends the next morning. */
  end: number;
  /** Only the 1st/2nd/3rd/4th (or -1 = last) such weekday of the month, e.g. [1] = "first Friday". */
  nth?: number[];
  /** Only these months (1-12), e.g. April-October. Empty/undefined = all year. */
  months?: number[];
  /** A single date (one-off cleaning, spring cleaning): `days`, `weeks`, `nth` and `months` are ignored. */
  date?: { y: number; m: number; d: number };
}

export interface PlaceBan {
  /** Epoch ms. */
  start: number;
  end: number;
  rule: PlaceRule;
  /** Already forbidden right now. */
  now: boolean;
}

/** ISO week number of a calendar date. */
export function isoWeek(c: CalDate): number {
  const thursday = addDays(c, 4 - weekdayOf(c));
  const jan1 = Date.UTC(thursday.y, 0, 1);
  const day = (Date.UTC(thursday.y, thursday.m - 1, thursday.d) - jan1) / 86_400_000;
  return Math.floor(day / 7) + 1;
}

export function weekMatches(c: CalDate, weeks: WeekParity): boolean {
  if (weeks === "all") return true;
  const even = isoWeek(c) % 2 === 0;
  return weeks === "even" ? even : !even;
}

/** Offset of Stockholm from UTC at an instant, in minutes (60 or 120). */
function stockholmOffsetMin(at: number): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(at));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const local = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return Math.round((local - Math.floor(at / 60_000) * 60_000) / 60_000);
}

/** Epoch ms of a Stockholm wall-clock time. */
export function stockholmEpoch(c: CalDate, minute: number): number {
  const guess = Date.UTC(c.y, c.m - 1, c.d) + minute * 60_000;
  const first = guess - stockholmOffsetMin(guess) * 60_000;
  return guess - stockholmOffsetMin(first) * 60_000;
}

/** 1-4 = the n:th such weekday of its month; the last one is also matched by -1. */
export function nthMatches(c: CalDate, nth: number[] | undefined): boolean {
  if (!nth || !nth.length) return true;
  const n = Math.floor((c.d - 1) / 7) + 1;
  const isLast = addDays(c, 7).m !== c.m;
  return nth.includes(n) || (isLast && nth.includes(-1));
}

/** Does the rule apply on this calendar day? */
export function ruleAppliesOn(rule: PlaceRule, c: CalDate): boolean {
  if (rule.date) return rule.date.y === c.y && rule.date.m === c.m && rule.date.d === c.d;
  if (!rule.days.includes(weekdayOf(c) as Weekday) || !weekMatches(c, rule.weeks)) return false;
  if (rule.months?.length && !rule.months.includes(c.m)) return false;
  return nthMatches(c, rule.nth);
}

/** The next time (or the current time) parking is forbidden at a place. Looks 8 weeks ahead (13 months for month/date rules). */
export function nextPlaceBan(rules: PlaceRule[], now: number, weeksAhead = 8): PlaceBan | null {
  const today = stockholmDate(new Date(now));
  let best: PlaceBan | null = null;
  for (const rule of rules) {
    // end < start = overnight (e.g. 22:00-06:00): it ends the next morning.
    if ((!rule.date && !rule.days.length) || rule.end === rule.start) continue;
    const overnight = rule.end < rule.start;
    const reach = rule.date || rule.months?.length || rule.nth?.length ? 400 : weeksAhead * 7;
    for (let i = -1; i < reach; i++) {
      const c = addDays(today, i);
      if (!ruleAppliesOn(rule, c)) continue;
      const start = stockholmEpoch(c, rule.start);
      const end = overnight ? stockholmEpoch(addDays(c, 1), rule.end) : stockholmEpoch(c, rule.end);
      if (end <= now) continue;
      if (!best || start < best.start) best = { start, end, rule, now: start <= now };
      break;
    }
  }
  return best;
}

/** Reminder times before a ban that are still in the future. */
export function placeReminderTimes(ban: PlaceBan, hoursBefore: number[], now: number): { at: number; hours: number }[] {
  if (ban.now) return [];
  return hoursBefore
    .map((h) => ({ at: ban.start - h * 3_600_000, hours: h }))
    .filter((r) => r.at > now)
    .sort((a, b) => a.at - b.at);
}

// ---- which place is the car at ----

function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export type PlaceMatch<T> = { kind: "one"; place: T } | { kind: "ask"; places: [T, T] } | { kind: "none" };

/**
 * The saved place the car stands at. Within `radiusM` (25 m). If the second
 * nearest is almost as close (within `marginM`), GPS cannot tell them apart
 * (e.g. two sides of the same street): ask the user.
 */
export function matchPlace<T extends { lat: number; lng: number }>(p: { lat: number; lng: number }, places: T[], radiusM = 25, marginM = 10): PlaceMatch<T> {
  const near = places.map((pl) => ({ pl, d: distanceM(p, pl) })).filter((x) => x.d <= radiusM).sort((a, b) => a.d - b.d);
  const [first, second] = near;
  if (!first) return { kind: "none" };
  if (second && second.d - first.d < marginM) return { kind: "ask", places: [first.pl, second.pl] };
  return { kind: "one", place: first.pl };
}

// ---- prefill from Stockholm's servicedagar data ----

const WEEKDAYS: Record<string, Weekday> = { måndag: 1, tisdag: 2, onsdag: 3, torsdag: 4, fredag: 5, lördag: 6, söndag: 7 };

/** "jämna veckor" / "udda veckor" in the free text, else every week. */
export function weeksFromText(text: string): WeekParity {
  // "… utom under tiden udda veckor 1 maj–31 oktober": every week in winter, so remind every week.
  if (/\butom\b/i.test(text)) return "all";
  if (/jämn/i.test(text)) return "even";
  if (/udda/i.test(text)) return "odd";
  return "all";
}

/** Rules for a place from the city's servicedagar features near it (nearest street side first). */
export function placeRulesFromService(features: LtfFeature[]): PlaceRule[] {
  const out: PlaceRule[] = [];
  for (const f of features) {
    const pr = f.properties;
    const s = typeof pr.START_TIME === "number" ? pr.START_TIME : null;
    const e = typeof pr.END_TIME === "number" ? pr.END_TIME : null;
    const wd = WEEKDAYS[String(pr.START_WEEKDAY ?? "").toLowerCase()];
    if (s === null || e === null || !wd) continue;
    const start = hhmm(s);
    const end = hhmm(e) === 0 ? 1440 : hhmm(e);
    if (end <= start) continue;
    const text = [pr.OTHER_INFO, pr.CITATION, pr.VF_PLATS_TYP].map((x) => (typeof x === "string" ? x : "")).join(" ");
    const rule: PlaceRule = { days: [wd], weeks: weeksFromText(text), start, end };
    if (!out.some((r) => r.days[0] === wd && r.start === start && r.end === end && r.weeks === rule.weeks)) out.push(rule);
  }
  return out;
}

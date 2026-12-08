/**
 * Boendeparkering: the period the user has paid for, and reminders before it runs out.
 *
 * Stockholm sells residents' parking per 30-day period (one at a time, with an end
 * date, and the city sends no reminder), per day, or as a subscription that runs
 * on by itself. Dates are Stockholm calendar dates "YYYY-MM-DD"; a period is valid
 * from 00:00 on `from` to 23:59 on `to`.
 */
import { addDays, dateKey, stockholmDate, type CalDate } from "./calendar.ts";

export type BoendePay = "period30" | "subscription" | "day";
export const BOENDE_PAYS: BoendePay[] = ["period30", "subscription", "day"];

export interface BoendePeriod {
  pay: BoendePay;
  /** First valid day, "YYYY-MM-DD". */
  from: string;
  /** Last valid day (inclusive). Not used for subscriptions. */
  to?: string | null;
}

/** Which reminders the user wants: 3 days before, 1 day before, the morning of the last day. */
export interface BoendeReminderPrefs { d3: boolean; d1: boolean; d0: boolean }
export type BoendeReminderKind = keyof BoendeReminderPrefs;

export const parseKey = (k: string): CalDate | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k);
  if (!m) return null;
  const c = { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  return dateKey(addDays(c, 0)) === k ? c : null;
};

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, maj: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, dec: 12,
};

/**
 * What the user typed -> "YYYY-MM-DD". Accepts "2026-12-18", "18/12", "18/12 2026",
 * "18.12.2026", "18 dec", "18 december 2027". Without a year: the next such date
 * from `today` (a date more than 60 days back counts as next year).
 */
export function parseDateInput(text: string, today: CalDate): string | null {
  const s = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (!s) return null;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  let y: number | null = null, m: number | null = null, d: number | null = null;
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else {
    const num = /^(\d{1,2})[/.\-](\d{1,2})(?:[/.\- ](\d{2,4}))?$/.exec(s);
    const word = /^(\d{1,2})(?:\.|:e)? ([a-zåäö]+)\.?(?: (\d{4}))?$/.exec(s);
    if (num) [d, m, y] = [Number(num[1]), Number(num[2]), num[3] ? Number(num[3]) : null];
    else if (word && MONTHS[(word[2] ?? "").slice(0, 3)]) [d, m, y] = [Number(word[1]), MONTHS[(word[2] ?? "").slice(0, 3)] ?? null, word[3] ? Number(word[3]) : null];
    else return null;
  }
  if (y !== null && y < 100) y += 2000;
  if (y === null) {
    y = today.y;
    const guess = parseKey(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    if (guess && daysBetween(today, guess) < -60) y += 1;
  }
  return parseKey(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`) ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: CalDate, b: CalDate): number {
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
}

export const shiftKey = (k: string, days: number): string => {
  const c = parseKey(k);
  return c ? dateKey(addDays(c, days)) : k;
};

/** A 30-day purchase ends 29 days after its first day; a day purchase on the same day. */
export function suggestedTo(pay: BoendePay, from: string): string | null {
  if (pay === "subscription") return null;
  return shiftKey(from, pay === "period30" ? 29 : 0);
}

/** "Jag har förnyat": the next period starts the day after the last one ended. */
export function nextPeriod(p: BoendePeriod): BoendePeriod {
  const from = p.to ? shiftKey(p.to, 1) : p.from;
  const len = p.to ? Math.max(0, daysBetween(parseKey(p.from)!, parseKey(p.to)!)) : 29;
  return { pay: p.pay, from, to: shiftKey(from, p.pay === "period30" ? 29 : len) };
}

export type BoendeState =
  | { kind: "none" }
  | { kind: "subscription" }
  | { kind: "upcoming"; startsIn: number }
  | { kind: "active"; daysLeft: number }
  | { kind: "expired"; daysAgo: number };

/** Where the period stands on Stockholm date `today`. daysLeft 0 = last day today. */
export function boendeState(p: BoendePeriod | null | undefined, today: CalDate): BoendeState {
  if (!p) return { kind: "none" };
  if (p.pay === "subscription") return { kind: "subscription" };
  const from = parseKey(p.from), to = p.to ? parseKey(p.to) : null;
  if (!from || !to) return { kind: "none" };
  if (daysBetween(today, from) > 0) return { kind: "upcoming", startsIn: daysBetween(today, from) };
  const left = daysBetween(today, to);
  return left >= 0 ? { kind: "active", daysLeft: left } : { kind: "expired", daysAgo: -left };
}

/**
 * Does the permit count right now? Only a subscription or a saved period that covers today.
 * No saved period = no: the app does not know the permit is paid, so the hourly fee applies
 * and the app asks for the period. It never says "free" on a permit it cannot see is paid.
 */
export function boendePaidOn(p: BoendePeriod | null | undefined, today: CalDate): boolean {
  const s = boendeState(p, today);
  return s.kind === "subscription" || s.kind === "active";
}

export interface BoendeReminder {
  kind: BoendeReminderKind;
  /** Stockholm wall-clock time of the reminder. */
  date: CalDate;
  hour: number;
}

/** 3 days and 1 day before the last day at 18:00, and the last day at 08:00. */
export function boendeReminderPlan(p: BoendePeriod | null | undefined, prefs: BoendeReminderPrefs, now: { date: CalDate; minute: number }): BoendeReminder[] {
  if (!p || p.pay === "subscription" || !p.to) return [];
  const to = parseKey(p.to);
  if (!to) return [];
  const all: BoendeReminder[] = [
    { kind: "d3", date: addDays(to, -3), hour: 18 },
    { kind: "d1", date: addDays(to, -1), hour: 18 },
    { kind: "d0", date: to, hour: 8 },
  ];
  return all.filter((r) => {
    if (!prefs[r.kind]) return false;
    const d = daysBetween(now.date, r.date);
    return d > 0 || (d === 0 && r.hour * 60 > now.minute);
  });
}

/** Today's Stockholm date and minute of day. */
export function stockholmNow(at: Date): { date: CalDate; minute: number } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Stockholm", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const get = (t: string) => Number(parts.find((x) => x.type === t)?.value);
  return { date: stockholmDate(at), minute: get("hour") * 60 + get("minute") };
}

// ---- reading a screenshot of the purchase (Edge Function read-permit) ----

/** What the AI read off the screenshot. Same as supabase/functions/_shared/permit-schema.ts. */
export interface PermitRead {
  readable: boolean;
  problem: string | null;
  pay: BoendePay | null;
  from: string | null;
  to: string | null;
  code: string | null;
  plate: string | null;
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

export type PermitReadResult =
  | { ok: true; period: BoendePeriod; code: string | null; plate: string | null; area: string | null }
  | { ok: false; problem: string | null };

/**
 * Code checks what the AI read: real dates, end not before start, a 30-day period
 * with only one date gets the other one. Nothing is saved until the user confirms.
 */
export function normalizePermitRead(r: PermitRead | null | undefined): PermitReadResult {
  if (!r || !r.readable) return { ok: false, problem: r?.problem ?? null };
  const from = r.from && parseKey(r.from) ? r.from : null;
  const to = r.to && parseKey(r.to) ? r.to : null;
  const pay: BoendePay = r.pay ?? "period30";
  let f = from, t = to;
  if (pay === "subscription") {
    if (!f) return { ok: false, problem: null };
    t = null;
  } else {
    if (!f && t && pay === "period30") f = shiftKey(t, -29);
    if (f && !t) t = suggestedTo(pay, f);
    if (!f || !t || t < f) return { ok: false, problem: null };
  }
  const clean = (s: string | null) => (s && s.trim() ? s.trim() : null);
  return {
    ok: true,
    period: { pay, from: f, to: t },
    code: clean(r.code),
    plate: r.plate ? r.plate.toUpperCase().replace(/[^A-Z0-9]/g, "") || null : null,
    area: clean(r.area),
  };
}

/**
 * Parking rule evaluation for a matched street segment / zone.
 * Pure functions: the data comes from the database (imported from
 * Stockholm's LTF data), time is passed in so it is testable.
 *
 * Times are local Stockholm wall-clock times expressed as minutes after midnight.
 */

export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7; // ISO: 1 = Monday

export interface TimeWindow {
  days: Weekday[];
  /** minutes after midnight, inclusive */
  start: number;
  /** minutes after midnight, exclusive; may be < start for overnight windows */
  end: number;
}

export type Rule =
  | { kind: "no_parking"; window: TimeWindow; note?: string }
  /** Gatusopning / servicedag */
  | { kind: "service_day"; window: TimeWindow; note?: string }
  | { kind: "max_duration"; minutes: number; window: TimeWindow }
  | { kind: "paid"; window: TimeWindow; pricePerHourSek: number; zoneCode: string };

export interface LocalTime {
  weekday: Weekday;
  /** minutes after midnight */
  minute: number;
}

export interface Assessment {
  allowedNow: boolean;
  /** Reasons that parking is not allowed right now. */
  blockers: string[];
  paidNow: boolean;
  pricePerHourSek: number | null;
  zoneCode: string | null;
  /** Minutes from now until the user must act (move car / limit reached), if any. */
  minutesUntilDeadline: number | null;
  deadlineReason: string | null;
  /** Minutes until a rule starts applying (e.g. service day, paid hours). */
  upcoming: { minutesUntil: number; rule: Rule }[];
  /** Paid now: minutes until the fee stops (back-to-back paid windows count as one). */
  paidUntil?: number | null;
  /** Free now: minutes until the fee starts. Paid now: minutes until it starts again after paidUntil. */
  nextPaidStart?: number | null;
  /** Not allowed now: minutes until parking is allowed again. */
  blockedUntil?: number | null;
}

const WEEK = 7 * 24 * 60;

function toWeekMinute(t: LocalTime): number {
  return (t.weekday - 1) * 24 * 60 + t.minute;
}

/** Expand a window into absolute [start, end) intervals in week-minutes. */
function intervals(w: TimeWindow): [number, number][] {
  return w.days.map((d) => {
    const s = (d - 1) * 24 * 60 + w.start;
    const len = w.end > w.start ? w.end - w.start : 24 * 60 - w.start + w.end;
    return [s, s + len];
  });
}

function inWindow(w: TimeWindow, t: LocalTime): boolean {
  const m = toWeekMinute(t);
  return intervals(w).some(([s, e]) => (m >= s && m < e) || (m + WEEK >= s && m + WEEK < e));
}

/** Minutes until the window next starts (0 if active now). Null if never within a week. */
function minutesUntilStart(w: TimeWindow, t: LocalTime): number | null {
  if (inWindow(w, t)) return 0;
  const m = toWeekMinute(t);
  let best: number | null = null;
  for (const [s] of intervals(w)) {
    const diff = (s - m + WEEK) % WEEK;
    if (best === null || diff < best) best = diff;
  }
  return best;
}

/** Minutes until the currently-active window ends. */
function minutesUntilEnd(w: TimeWindow, t: LocalTime): number | null {
  const m = toWeekMinute(t);
  const iv = intervals(w);
  // Back-to-back days (e.g. 00–24 every day) count as one window.
  const extend = (left: number, end: number) => {
    for (let guard = 0; guard < 7 && left < WEEK; guard++) {
      const next = iv.find(([s]) => s % WEEK === end % WEEK);
      if (!next) break;
      left += next[1] - next[0];
      end = next[1];
    }
    return Math.min(left, WEEK);
  };
  for (const [s, e] of iv) {
    if (m >= s && m < e) return extend(e - m, e);
    if (m + WEEK >= s && m + WEEK < e) return extend(e - (m + WEEK), e);
  }
  return null;
}

export function assess(rules: Rule[], now: LocalTime, lookaheadMinutes = 24 * 60): Assessment {
  const blockers: string[] = [];
  let paidNow = false;
  let price: number | null = null;
  let zone: string | null = null;
  let deadline: number | null = null;
  let deadlineReason: string | null = null;
  const upcoming: Assessment["upcoming"] = [];

  const setDeadline = (mins: number, reason: string) => {
    if (deadline === null || mins < deadline) {
      deadline = mins;
      deadlineReason = reason;
    }
  };

  for (const r of rules) {
    const active = inWindow(r.window, now);
    if (active) {
      switch (r.kind) {
        case "no_parking":
          blockers.push(r.note ?? "Parkering förbjuden");
          break;
        case "service_day":
          blockers.push(r.note ?? "Servicedag (gatusopning)");
          break;
        case "max_duration": {
          const end = minutesUntilEnd(r.window, now) ?? r.minutes;
          setDeadline(Math.min(r.minutes, end), `Max ${formatDuration(r.minutes)}`);
          break;
        }
        case "paid":
          paidNow = true;
          price = r.pricePerHourSek;
          zone = r.zoneCode;
          break;
      }
    } else {
      const until = minutesUntilStart(r.window, now);
      if (until !== null && until <= lookaheadMinutes) {
        upcoming.push({ minutesUntil: until, rule: r });
        if (r.kind === "no_parking" || r.kind === "service_day") {
          setDeadline(until, r.kind === "service_day" ? "Servicedag börjar" : "Parkeringsförbud börjar");
        }
      }
    }
  }

  upcoming.sort((a, b) => a.minutesUntil - b.minutesUntil);
  const horizon = Math.max(lookaheadMinutes, 24 * 60);
  const isPaid = (t: LocalTime) => rules.some((r) => r.kind === "paid" && inWindow(r.window, t));
  const isBlocked = (t: LocalTime) => rules.some((r) => (r.kind === "no_parking" || r.kind === "service_day") && inWindow(r.window, t));
  const paidUntil = paidNow ? firstChange(rules, now, horizon, 0, (t) => !isPaid(t)) : null;
  const nextPaidStart = firstChange(rules, now, horizon, paidUntil ?? 0, isPaid);
  const blockedUntil = blockers.length ? firstChange(rules, now, horizon, 0, (t) => !isBlocked(t)) : null;
  return {
    paidUntil,
    nextPaidStart,
    blockedUntil,
    allowedNow: blockers.length === 0,
    blockers,
    paidNow,
    pricePerHourSek: price,
    zoneCode: zone,
    minutesUntilDeadline: deadline,
    deadlineReason,
    upcoming,
  };
}

function shift(now: LocalTime, minutes: number): LocalTime {
  const m = (toWeekMinute(now) + minutes) % WEEK;
  return { weekday: (Math.floor(m / 1440) + 1) as Weekday, minute: m % 1440 };
}

/**
 * First offset (minutes from now, > `after`) where `pred` holds, looking only at
 * the moments where some rule starts or ends. Null if not within `horizon`.
 */
function firstChange(rules: Rule[], now: LocalTime, horizon: number, after: number, pred: (t: LocalTime) => boolean): number | null {
  const m = toWeekMinute(now);
  const offs = new Set<number>();
  for (const r of rules)
    for (const [s, e] of intervals(r.window))
      for (const x of [s, e]) {
        const o = (((x - m) % WEEK) + WEEK) % WEEK;
        offs.add(o === 0 ? WEEK : o);
      }
  const sorted = [...offs].filter((o) => o > after && o <= horizon).sort((a, b) => a - b);
  for (const o of sorted) if (pred(shift(now, o))) return o;
  return null;
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} tim` : `${h} tim ${m} min`;
}

/** Estimated cost in SEK for parking `minutes` at `pricePerHourSek`. */
export function estimateCost(pricePerHourSek: number, minutes: number): number {
  return Math.round((pricePerHourSek * minutes) / 60 * 100) / 100;
}

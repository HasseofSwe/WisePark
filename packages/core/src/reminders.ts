import { formatDuration, type Assessment } from "./rules.ts";
import { addDays } from "./calendar.ts";
import { stockholmNow } from "./boende-permit.ts";
import { stockholmEpoch } from "./place-rules.ts";

export interface PlannedReminder {
  kind: "max_duration" | "service_day" | "no_parking" | "paid_starts";
  /** Minutes from now. */
  inMinutes: number;
  title: string;
  body: string;
}

export const WARN_BEFORE_MIN = 15;

/** Which reminders to send for a parking, shared by app (local) and server (push). */
export function reminderPlan(a: Assessment, street: string, warnBefore = WARN_BEFORE_MIN): PlannedReminder[] {
  const out: PlannedReminder[] = [];
  if (a.minutesUntilDeadline !== null && a.deadlineReason) {
    const kind = a.deadlineReason.startsWith("Servicedag") ? "service_day" : a.deadlineReason.startsWith("Parkeringsförbud") ? "no_parking" : "max_duration";
    out.push({
      kind,
      inMinutes: Math.max(1, a.minutesUntilDeadline - warnBefore),
      title: "Flytta bilen snart",
      body: `${a.deadlineReason} om ${formatDuration(Math.min(warnBefore, a.minutesUntilDeadline))} på ${street}.`,
    });
  }
  const paidStarts = a.upcoming.find((u) => u.rule.kind === "paid");
  if (!a.paidNow && paidStarts && paidStarts.minutesUntil > 0) {
    out.push({
      kind: "paid_starts",
      inMinutes: Math.max(1, paidStarts.minutesUntil - warnBefore),
      title: "Avgift börjar gälla",
      body: `Parkeringen på ${street} blir avgiftsbelagd om ${formatDuration(Math.min(warnBefore, paidStarts.minutesUntil))}.`,
    });
  }
  return out;
}

/**
 * A ban that starts at night (22:00–08:00 Stockholm time) gets a reminder the evening before,
 * so the car can be moved before bedtime instead of 15 minutes before 00:00.
 * Returns epoch ms for `hour`:00 that evening, or null when it is not a night ban,
 * the evening has passed, or it would come too close to the normal reminder.
 */
export function eveningBefore(deadlineAt: number, now: number, hour = 20, warnBefore = WARN_BEFORE_MIN): number | null {
  const local = stockholmNow(new Date(deadlineAt));
  const h = local.minute / 60;
  if (!(h >= 22 || h < 8)) return null;
  const day = h < 8 ? addDays(local.date, -1) : local.date;
  const at = stockholmEpoch(day, hour * 60);
  if (at <= now + 5 * 60_000) return null;
  if (at >= deadlineAt - (warnBefore + 30) * 60_000) return null;
  return at;
}

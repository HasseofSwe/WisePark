import { formatDuration, type Assessment } from "./rules.ts";
import { addDays, stockholmDate } from "./calendar.ts";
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
 * Street cleaning (städdag): remind the evening before at 20:00 and one hour before it starts.
 * Times already past, or too close to each other, are left out.
 */
export function cleaningReminderTimes(deadlineAt: number, now: number): { at: number; kind: "evening" | "hour" }[] {
  const out: { at: number; kind: "evening" | "hour" }[] = [];
  const evening = stockholmEpoch(addDays(stockholmDate(new Date(deadlineAt)), -1), 20 * 60);
  if (evening > now + 60_000 && evening < deadlineAt - 90 * 60_000) out.push({ at: evening, kind: "evening" });
  const hour = deadlineAt - 60 * 60_000;
  if (hour > now + 60_000) out.push({ at: hour, kind: "hour" });
  return out;
}

/**
 * Städpåminnelse för sparade platser: när telefonen ska påminna om nästa städdagar på en plats.
 * Ren funktion. Tiderna är samma som för pågående parkering (kvällen före, en timme före).
 */
import { cleaningReminderTimes } from "./reminders.ts";
import { nextPlaceBan, type PlaceRule } from "./place-rules.ts";

export interface PlaceCleanReminder {
  at: number;
  kind: "evening" | "hour" | "ahead";
  /** Start of the ban the reminder is about. */
  banStart: number;
}

/**
 * Reminders for the next `count` bans at a place (default 4, about a month of weekly cleaning).
 * Bans that already started are skipped: the user is told before, not during.
 */
export function placeCleaningReminders(
  rules: PlaceRule[],
  now: number,
  opts: { eveningMin?: number | null; beforeMin?: number | null; aheadMin?: number | null } = {},
  count = 4,
): PlaceCleanReminder[] {
  const out: PlaceCleanReminder[] = [];
  let from = now;
  let bans = 0;
  for (let i = 0; i < count + 2 && bans < count; i++) {
    const ban = nextPlaceBan(rules, from);
    if (!ban) break;
    if (!ban.now) bans++;
    if (!ban.now) for (const r of cleaningReminderTimes(ban.start, now, opts)) out.push({ at: r.at, kind: r.kind, banStart: ban.start });
    from = ban.end + 60_000;
  }
  return out.sort((a, b) => a.at - b.at);
}

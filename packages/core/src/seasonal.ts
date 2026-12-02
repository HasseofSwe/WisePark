/**
 * Seasonal warnings shown on the start screen.
 * Text is returned as keys + params so the app can translate it.
 */
import { addDays, dateKey, upcomingHolidays, type CalDate } from "./calendar.ts";

/** Streets in Stockholm with a ban on studded tyres. */
export const STUDDED_BAN_STREETS = ["Hornsgatan", "Fleminggatan", "Kungsgatan"];

/** Studded tyres are allowed 1 Oct – 15 Apr (longer if winter conditions). */
export function inStuddedSeason(c: CalDate): boolean {
  const k = dateKey(c).slice(5);
  return k >= "10-01" || k <= "04-15";
}

export type SeasonalWarning =
  | { kind: "studded_ban"; streets: string[] }
  | { kind: "date_parking"; tonightOddDate: boolean }
  | { kind: "holiday_soon"; holidaySv: string; holidayEn: string; date: CalDate; daysUntil: number };

export function seasonalWarnings(today: CalDate, opts: { studdedTyres: boolean }): SeasonalWarning[] {
  const out: SeasonalWarning[] = [];
  if (opts.studdedTyres && inStuddedSeason(today)) out.push({ kind: "studded_ban", streets: STUDDED_BAN_STREETS });
  // Datumparkering: the night belongs to the next date.
  out.push({ kind: "date_parking", tonightOddDate: addDays(today, 1).d % 2 === 1 });
  const next = upcomingHolidays(today, 10)[0];
  if (next) {
    const daysUntil = Math.round((Date.UTC(next.date.y, next.date.m - 1, next.date.d) - Date.UTC(today.y, today.m - 1, today.d)) / 86_400_000);
    out.push({ kind: "holiday_soon", holidaySv: next.sv, holidayEn: next.en, date: next.date, daysUntil });
  }
  return out;
}

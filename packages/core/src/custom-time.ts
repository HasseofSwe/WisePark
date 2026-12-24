/** Hand-typed times: "1", "2:30", "90" (minutes) etc. Shared by the duration picker and reminder settings. */

export const MAX_CUSTOM_MIN = 24 * 60 * 7;

/** Hours and minutes typed in two fields -> total minutes, or null when empty/invalid/zero/too long. */
export function minutesFromFields(hours: string, minutes: string): number | null {
  const h = hours.trim() === "" ? 0 : Number(hours.trim());
  const m = minutes.trim() === "" ? 0 : Number(minutes.trim());
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || m < 0) return null;
  const total = h * 60 + m;
  return total > 0 && total <= MAX_CUSTOM_MIN ? total : null;
}

/** "16:30" or "1630" -> minutes after midnight, or null. */
export function parseClock(input: string): number | null {
  const m = /^\s*(\d{1,2})(?::?(\d{2}))?\s*$/.exec(input);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = m[2] === undefined ? 0 : Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

/** Minutes after midnight -> "20:00". */
export function formatClock(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** Minutes from `now` until the next time the local clock shows `clockMin` (today, else tomorrow). */
export function minutesUntilClock(clockMin: number, nowDate: Date): number {
  const cur = nowDate.getHours() * 60 + nowDate.getMinutes();
  let d = clockMin - cur;
  if (d <= 0) d += 24 * 60;
  return d;
}

/** "45 min", "2 tim", "1 tim 30 min" (sv) / "2 h", "1 h 30 min" (en). */
export function formatMinutes(min: number, lang: "sv" | "en" = "sv"): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const hu = lang === "sv" ? "tim" : "h";
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} ${hu}` : `${h} ${hu} ${m} min`;
}

/** Whole minutes from `nowMs` until `targetMs` (rounded up), or null when the target is not in the future. */
export function minutesUntilDate(targetMs: number, nowMs: number): number | null {
  const m = Math.ceil((targetMs - nowMs) / 60_000);
  return m > 0 ? m : null;
}

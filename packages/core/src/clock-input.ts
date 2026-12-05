/**
 * Typed clock times: "8", "08", "830", "0830", "8:30", "8.30", "08 30" -> minutes after midnight.
 * "24", "24:00" -> 1440 (end of day). Returns null for anything else.
 */
export function parseClock(input: string): number | null {
  const s = input.trim().replace(/\s+/g, ":").replace(/[.,]/g, ":");
  let h: number;
  let m: number;
  let mm: RegExpMatchArray | null;
  if ((mm = s.match(/^(\d{1,2}):(\d{1,2})$/))) {
    h = Number(mm[1]);
    m = Number(mm[2]);
    if (mm[2]!.length === 1) m *= 10;
  } else if ((mm = s.match(/^\d{1,4}$/))) {
    const d = mm[0];
    if (d.length <= 2) { h = Number(d); m = 0; }
    else { h = Number(d.slice(0, d.length - 2)); m = Number(d.slice(-2)); }
  } else return null;
  if (h === 24 && m === 0) return 1440;
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

/** Minutes from `nowMin` (minutes after midnight) until the next time the clock shows `atMin`. 0 -> 24 h. */
export function minutesUntilClock(nowMin: number, atMin: number): number {
  const d = (((atMin % 1440) - nowMin) % 1440 + 1440) % 1440;
  return d === 0 ? 1440 : d;
}

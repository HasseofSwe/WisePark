/**
 * Digital P-skiva (parking disc), as used in e.g. Solna, Sundbyberg,
 * Denmark and Finland: the disc is set to the next full or half hour after
 * arrival, and the time limit counts from that setting.
 */

export interface PDiscResult {
  /** Minutes after midnight the disc should show (may be >= 1440 past midnight). */
  setTo: number;
  /** Minutes after midnight the car must have left. */
  leaveBy: number;
  /** Minutes after midnight to remind the user. */
  remindAt: number;
}

/** `arrival` and results are minutes after midnight (local). */
export function pDisc(arrival: number, maxMinutes: number, warnBefore = 15): PDiscResult {
  const setTo = arrival % 30 === 0 ? arrival : Math.ceil(arrival / 30) * 30;
  const leaveBy = setTo + maxMinutes;
  return { setTo, leaveBy, remindAt: Math.max(arrival, leaveBy - warnBefore) };
}

/** "14:30", wrapping past midnight. */
export function clock(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

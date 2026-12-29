/**
 * "Du har parkerat här 5 gånger": a spot where the car was parked at least [min] times within [days] days
 * (positions within [radiusM] metres count as the same spot). The log stays on the phone.
 */
import { distanceMeters } from "./departure.ts";

export interface ParkPoint { lat: number; lng: number; at: number }
export const REPEAT_MIN = 5;
export const REPEAT_DAYS = 30;
export const REPEAT_RADIUS_M = 40;

/** Adds a parking to the log and drops entries older than [days] (and keeps at most 300). */
export function addParkPoint(log: ParkPoint[] | undefined, p: ParkPoint, days = REPEAT_DAYS): ParkPoint[] {
  const cutoff = p.at - days * 86_400_000;
  return [...(log ?? []).filter((x) => x.at >= cutoff), p].slice(-300);
}

/** How many times the car was parked at [here] in the last [days] days (0 if fewer than [min]). */
export function repeatCount(log: ParkPoint[] | undefined, here: { lat: number; lng: number }, now: number, opts: { min?: number; days?: number; radiusM?: number } = {}): number {
  const { min = REPEAT_MIN, days = REPEAT_DAYS, radiusM = REPEAT_RADIUS_M } = opts;
  const cutoff = now - days * 86_400_000;
  const n = (log ?? []).filter((x) => x.at >= cutoff && distanceMeters(x, here) <= radiusM).length;
  return n >= min ? n : 0;
}

/** Ask only if the spot is not already saved or dismissed. */
export function shouldAskRepeat(log: ParkPoint[] | undefined, here: { lat: number; lng: number }, now: number, known: { lat: number; lng: number }[], radiusM = REPEAT_RADIUS_M): number {
  if (known.some((k) => distanceMeters(k, here) <= radiusM)) return 0;
  return repeatCount(log, here, now, { radiusM });
}

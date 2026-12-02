/**
 * "Har du parkerat?": detects that the car was driven and then stood still.
 * Fed with location samples (background location in the installed app).
 * Bluetooth disconnect from the car can be added as a second signal later.
 */

export interface MotionSample {
  lat: number;
  lng: number;
  timestamp: number;
  /** m/s, null if unknown */
  speed: number | null;
}

export interface ParkDetectState {
  /** Last time we saw driving speed. */
  lastDrivingAt: number | null;
  /** Where/when the car first stood still after driving. */
  stillSince: { lat: number; lng: number; at: number } | null;
  /** Set once a "parked" event fired; reset by driving again. */
  reported: boolean;
}

export const DRIVING_SPEED = 6; // m/s ≈ 22 km/h
export const STILL_RADIUS_M = 40;
export const STILL_FOR_MS = 2 * 60_000;

export const initialParkDetect = (): ParkDetectState => ({ lastDrivingAt: null, stillSince: null, reported: false });

function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Returns the new state and, if it just happened, where the car parked. */
export function updateParkDetect(s: ParkDetectState, x: MotionSample): { state: ParkDetectState; parkedAt: { lat: number; lng: number } | null } {
  if (x.speed !== null && x.speed >= DRIVING_SPEED) {
    return { state: { lastDrivingAt: x.timestamp, stillSince: null, reported: false }, parkedAt: null };
  }
  if (s.lastDrivingAt === null || s.reported) return { state: s, parkedAt: null };
  if (!s.stillSince || distanceM(s.stillSince, x) > STILL_RADIUS_M) {
    return { state: { ...s, stillSince: { lat: x.lat, lng: x.lng, at: x.timestamp } }, parkedAt: null };
  }
  if (x.timestamp - s.stillSince.at >= STILL_FOR_MS) {
    return { state: { ...s, reported: true }, parkedAt: { lat: s.stillSince.lat, lng: s.stillSince.lng } };
  }
  return { state: s, parkedAt: null };
}

/** Is `p` within `radiusM` of a saved place? Returns the closest match. */
export function nearestPlace<T extends { lat: number; lng: number }>(p: { lat: number; lng: number }, places: T[], radiusM = 75): T | null {
  let best: T | null = null, bestD = Infinity;
  for (const pl of places) {
    const d = distanceM(p, pl);
    if (d <= radiusM && d < bestD) { best = pl; bestD = d; }
  }
  return best;
}

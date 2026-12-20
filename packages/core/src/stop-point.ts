/**
 * Where did the car actually stop? While driving, the phone keeps a short trail of positions
 * (about every 5 s, denser when slowing down). When you leave the car, the notice fires a
 * minute or two after the car stopped: the stop point is where the speed fell to about zero
 * at the end of the trail, not where you stand when the notice arrives.
 */
export interface TrailPoint {
  lat: number;
  lng: number;
  /** m/s, or null when the phone gave none (then it is derived from neighbouring points). */
  speed: number | null;
  accuracy: number;
  /** epoch ms */
  t: number;
}

export interface StopPoint {
  lat: number;
  lng: number;
  accuracy: number;
  t: number;
}

/** Faster than a brisk walk: the car is moving. */
export const MOVING_MS = 3;
/** Slower than this at the end of a drive: the car has stopped. */
export const STOPPED_MS = 1.5;
/** A trail whose last point is older than this says nothing about where the car is now. */
export const TRAIL_MAX_AGE_MS = 20 * 60_000;

function metres(a: TrailPoint, b: TrailPoint): number {
  const dLat = (b.lat - a.lat) * 111_320;
  const dLng = (b.lng - a.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
}

/** Speed at point i: the phone's own, else distance to the previous point over time. */
function speedAt(p: TrailPoint[], i: number): number {
  const s = p[i].speed;
  if (s != null && s >= 0) return s;
  if (i === 0) return 0;
  const dt = (p[i].t - p[i - 1].t) / 1000;
  return dt > 0 ? metres(p[i - 1], p[i]) / dt : 0;
}

/**
 * The point where the car stopped, or null when the trail is empty, too old or the car is
 * still moving. `until` (e.g. the moment the car's Bluetooth disconnected) ignores later points.
 */
export function pickStopPoint(trail: TrailPoint[], now: number, until?: number): StopPoint | null {
  const pts = trail.filter((p) => until == null || p.t <= until).sort((a, b) => a.t - b.t);
  if (!pts.length) return null;
  const last = pts[pts.length - 1];
  if (now - last.t > TRAIL_MAX_AGE_MS) return null;
  let lastMoving = -1;
  for (let i = 0; i < pts.length; i++) if (speedAt(pts, i) >= MOVING_MS) lastMoving = i;
  // Never moved in the trail (e.g. a short hop): the car stood at its last known position.
  if (lastMoving === -1) return { lat: last.lat, lng: last.lng, accuracy: last.accuracy, t: last.t };
  // Still moving at the very end: not stopped yet.
  if (lastMoving === pts.length - 1) return null;
  // The first slow point after the last fast one is where the speed fell to about zero.
  for (let i = lastMoving + 1; i < pts.length; i++) {
    if (speedAt(pts, i) <= STOPPED_MS) return { lat: pts[i].lat, lng: pts[i].lng, accuracy: pts[i].accuracy, t: pts[i].t };
  }
  const q = pts[lastMoving + 1];
  return { lat: q.lat, lng: q.lng, accuracy: q.accuracy, t: q.t };
}

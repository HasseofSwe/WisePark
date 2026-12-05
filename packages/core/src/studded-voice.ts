/**
 * Spoken warning before driving onto a street with a studded-tyre ban
 * ("Dubbdäck förbjudet på Hornsgatan"). Fed with location samples while driving.
 *
 * Warns once per street per trip, when the car is moving towards the street
 * and is within WARN_M of it (or already on it). A trip ends after the car has
 * stood still for TRIP_GAP_MS.
 *
 * Street lines are simplified from the map (accurate to roughly 30–50 m) and
 * cover the banned sections. Crossing the streets is allowed; driving along
 * them is not.
 */

export interface BanStreet {
  name: string;
  /** [lat, lng] points along the banned section. */
  line: [number, number][];
}

/** Stockholm, from 2016 (Hornsgatan from 2010). Whole street except Kungsgatan: Sveavägen–Birger Jarlsgatan. */
export const STUDDED_BAN_LINES: BanStreet[] = [
  { name: "Hornsgatan", line: [[59.32000, 18.07170], [59.31890, 18.06750], [59.31750, 18.06280], [59.31700, 18.05800], [59.31640, 18.05000], [59.31600, 18.04200], [59.31580, 18.03440]] },
  { name: "Kungsgatan", line: [[59.33520, 18.06330], [59.33545, 18.06850], [59.33560, 18.07390]] },
  { name: "Fleminggatan", line: [[59.33370, 18.04910], [59.33310, 18.04200], [59.33240, 18.02950]] },
];

export const WARN_M = 200;
export const ON_STREET_M = 25;
/** Below this speed we do not count it as driving (m/s, ≈ 11 km/h). */
export const MOVING_SPEED = 3;
export const TRIP_GAP_MS = 10 * 60_000;

export interface StudSample { lat: number; lng: number; timestamp: number; speed: number | null }

export interface StudWatchState {
  /** Streets already announced this trip. */
  announced: string[];
  /** Last distance to each street (metres), to see if we are closing in. */
  lastDist: Record<string, number>;
  /** Last time the car was moving. */
  lastMovingAt: number | null;
}

export const initialStudWatch = (): StudWatchState => ({ announced: [], lastDist: {}, lastMovingAt: null });

/** Metres from a point to a polyline, flat-earth (fine at city scale). */
export function distanceToLineM(lat: number, lng: number, line: [number, number][]): number {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180);
  const ky = 110_540;
  const pts = line.map(([y, x]) => [(x - lng) * kx, (y - lat) * ky] as const);
  let best = Infinity;
  if (pts.length === 1) return Math.hypot(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]!, [bx, by] = pts[i]!;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/** Returns the new state and the street to announce now, if any. */
export function updateStudWatch(s: StudWatchState, x: StudSample, streets: BanStreet[] = STUDDED_BAN_LINES): { state: StudWatchState; announce: string | null } {
  const moving = x.speed === null ? true : x.speed >= MOVING_SPEED;
  let announced = s.announced;
  // A new trip after standing still for a while.
  if (moving && s.lastMovingAt !== null && x.timestamp - s.lastMovingAt > TRIP_GAP_MS) announced = [];
  const lastDist: Record<string, number> = {};
  let announce: string | null = null;
  for (const st of streets) {
    const d = distanceToLineM(x.lat, x.lng, st.line);
    lastDist[st.name] = d;
    if (!moving || announce || announced.includes(st.name)) continue;
    const prev = s.lastDist[st.name];
    const closing = prev !== undefined && d < prev - 5;
    if (d <= ON_STREET_M || (d <= WARN_M && closing)) announce = st.name;
  }
  return {
    state: { announced: announce ? [...announced, announce] : announced, lastDist, lastMovingAt: moving ? x.timestamp : s.lastMovingAt },
    announce,
  };
}

/**
 * "Glömt att stoppa parkeringen?" – detects that the user has driven away
 * from where they parked, so the app can remind them to stop the paid parking
 * in their parking app (WisePark cannot stop it itself without a partner deal).
 *
 * The hard part is telling DRIVING away from WALKING away from the car,
 * which every user does right after parking. We therefore require either:
 *  - car speed (>= DRIVE_SPEED_MPS) on two consecutive good GPS fixes, both
 *    clearly away from the parking spot, or
 *  - a distance from the spot that nobody walks in the elapsed time, or
 *  - the phone reconnecting to the car's Bluetooth (strong signal on its own).
 *
 * Pure functions only: shared by the app and future background tasks.
 */
import type { Operator } from "./operators.ts";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface LocationSample extends LatLng {
  /** Epoch ms. */
  timestamp: number;
  /** Metres, null if unknown. */
  accuracy: number | null;
  /** m/s from the GPS, null/negative if unknown. */
  speed: number | null;
}

export type DepartureSignal =
  | { type: "location"; sample: LocationSample }
  | { type: "bluetooth_car_connected"; timestamp: number }
  /** Demo mode / manual testing. */
  | { type: "simulated"; timestamp: number };

export interface DepartureState {
  parkedAt: LatLng;
  /** When the parking started, epoch ms. */
  parkedSince: number;
  /** Last good fix that looked like driving (needs a second one to confirm). */
  pendingDriving: LocationSample | null;
  departed: boolean;
  departedAt: number | null;
  reason: DepartureReason | null;
}

export type DepartureReason = "driving_speed" | "far_away" | "bluetooth" | "simulated";

/** ~18 km/h. Faster than running, slower than town driving. */
export const DRIVE_SPEED_MPS = 5;
/** Must be at least this far from the spot before speed counts (GPS jitter, cars passing). */
export const MIN_DISTANCE_M = 150;
/** Fast walking pace used for the "too far to have walked" rule. */
export const MAX_WALK_SPEED_MPS = 2;
/** At least this far away, and further than walkable in the elapsed time, counts as driven away. */
export const FAR_DISTANCE_M = 600;
/** Fixes worse than this are ignored. */
export const MAX_ACCURACY_M = 75;
/** Ignore everything right after parking (still manoeuvring, GPS settling). */
export const GRACE_MS = 2 * 60_000;
/** Two driving fixes must be within this time of each other. */
export const CONFIRM_WINDOW_MS = 90_000;

export function initialDepartureState(parkedAt: LatLng, parkedSince: number): DepartureState {
  return { parkedAt, parkedSince, pendingDriving: null, departed: false, departedAt: null, reason: null };
}

/** Haversine distance in metres. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Feed one signal; returns the new state. Once departed, the state is final. */
export function updateDeparture(state: DepartureState, signal: DepartureSignal): DepartureState {
  if (state.departed) return state;
  const depart = (reason: DepartureReason, at: number): DepartureState => ({ ...state, pendingDriving: null, departed: true, departedAt: at, reason });

  if (signal.type === "simulated") return depart("simulated", signal.timestamp);

  const sinceParked = (signal.type === "location" ? signal.sample.timestamp : signal.timestamp) - state.parkedSince;
  if (sinceParked < GRACE_MS) return state;

  if (signal.type === "bluetooth_car_connected") return depart("bluetooth", signal.timestamp);

  const s = signal.sample;
  if (s.accuracy !== null && s.accuracy > MAX_ACCURACY_M) return state;

  const dist = distanceMeters(state.parkedAt, s);
  // Too far to have walked there since parking (with a margin for GPS error).
  const walkable = (sinceParked / 1000) * MAX_WALK_SPEED_MPS + (s.accuracy ?? 30);
  if (dist >= FAR_DISTANCE_M && dist > walkable) return depart("far_away", s.timestamp);

  const driving = dist >= MIN_DISTANCE_M && s.speed !== null && s.speed >= DRIVE_SPEED_MPS;
  if (!driving) return { ...state, pendingDriving: null };

  const prev = state.pendingDriving;
  if (prev && s.timestamp - prev.timestamp <= CONFIRM_WINDOW_MS && s.timestamp > prev.timestamp) {
    return depart("driving_speed", s.timestamp);
  }
  return { ...state, pendingDriving: s };
}

export interface DepartureNotice {
  title: string;
  body: string;
  /** Label for the action button, e.g. "Stoppa i EasyPark". */
  actionLabel: string;
}

/** Text for the push and the in-app card. */
export function departureNotice(street: string, operator: Operator | null): DepartureNotice {
  return {
    title: "Du har åkt. Glöm inte att stoppa parkeringen!",
    body: operator
      ? `Det verkar som att du har lämnat ${street}. Stoppa parkeringen i ${operator.name} så att du inte betalar i onödan.`
      : `Det verkar som att du har lämnat ${street}. Stoppa parkeringen i din parkeringsapp så att du inte betalar i onödan.`,
    actionLabel: operator ? `Stoppa i ${operator.name}` : "Öppna parkeringsappen",
  };
}

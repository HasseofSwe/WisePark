/**
 * Web (free PWA): only an in-app card while the page is open. No push for
 * departure, since browsers can't track location in the background.
 */
import * as Location from "expo-location";
import { initialDepartureState, updateDeparture, type DepartureNotice, type DepartureReason, type LatLng } from "../../packages/core/src/index.ts";

export async function watchDeparture(parkedAt: LatLng, parkedSince: number, onDeparted: (reason: DepartureReason) => void): Promise<() => void> {
  let state = initialDepartureState(parkedAt, parkedSince);
  let sub: Location.LocationSubscription | null = null;
  try {
    sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 10_000, distanceInterval: 20 }, (pos) => {
      if (state.departed) return;
      state = updateDeparture(state, {
        type: "location",
        sample: { lat: pos.coords.latitude, lng: pos.coords.longitude, timestamp: pos.timestamp, accuracy: pos.coords.accuracy ?? null, speed: pos.coords.speed ?? null },
      });
      if (state.departed && state.reason) {
        sub?.remove();
        onDeparted(state.reason);
      }
    });
  } catch {
    // No permission.
  }
  return () => sub?.remove();
}

export async function notifyDeparture(_notice: DepartureNotice, _inSeconds = 0): Promise<string | null> {
  return null;
}

export function onDepartureTapped(_handler: () => void): () => void {
  return () => {};
}

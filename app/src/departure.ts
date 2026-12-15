/**
 * Native: watches the phone's position while a parking is active and fires a
 * local push when the user drives away ("Glöm inte att stoppa parkeringen!").
 *
 * Expo Go limits (dev build needed for the full version):
 * - Location is only watched while WisePark is open/in the foreground. Real
 *   background tracking needs expo-task-manager + "Always" location permission,
 *   which Expo Go does not support on iOS.
 * - Bluetooth "connected to the car" needs a native module (not in Expo Go).
 *   The core logic already accepts that signal (`bluetooth_car_connected`).
 */
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { CHANNEL_REMINDERS, ensureChannels } from "./channels";
import { initialDepartureState, updateDeparture, type DepartureNotice, type DepartureReason, type LatLng } from "../../packages/core/src/index.ts";

const CATEGORY = "wp-departure";
const ACTION_OPEN = "open-operator";

/** Starts watching. Calls `onDeparted` once. Returns a stop function. */
export async function watchDeparture(parkedAt: LatLng, parkedSince: number, onDeparted: (reason: DepartureReason) => void): Promise<() => void> {
  let state = initialDepartureState(parkedAt, parkedSince);
  let sub: Location.LocationSubscription | null = null;
  try {
    sub = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, timeInterval: 10_000, distanceInterval: 20 },
      (pos) => {
        if (state.departed) return;
        state = updateDeparture(state, {
          type: "location",
          sample: { lat: pos.coords.latitude, lng: pos.coords.longitude, timestamp: pos.timestamp, accuracy: pos.coords.accuracy ?? null, speed: pos.coords.speed ?? null },
        });
        if (state.departed && state.reason) {
          sub?.remove();
          onDeparted(state.reason);
        }
      },
    );
  } catch {
    // No location permission: the reminder simply won't fire.
  }
  return () => sub?.remove();
}

/** Push with a button that opens the user's parking app. `inSeconds` > 0 delays it (demo). */
export async function notifyDeparture(notice: DepartureNotice, inSeconds = 0): Promise<string | null> {
  try {
    await Notifications.setNotificationCategoryAsync(CATEGORY, [
      { identifier: ACTION_OPEN, buttonTitle: notice.actionLabel, options: { opensAppToForeground: true } },
    ]);
  } catch {
    // Categories unsupported: tapping the push still opens the app.
  }
  await ensureChannels();
  return Notifications.scheduleNotificationAsync({
    content: { title: notice.title, body: notice.body, categoryIdentifier: CATEGORY, data: { kind: "departure" } },
    trigger: inSeconds > 0 ? { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: inSeconds, channelId: CHANNEL_REMINDERS } : { channelId: CHANNEL_REMINDERS },
  });
}

/** Called when the user taps the departure push or its button. */
export function onDepartureTapped(handler: () => void): () => void {
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    if (r.notification.request.content.data?.kind === "departure") handler();
  });
  return () => sub.remove();
}

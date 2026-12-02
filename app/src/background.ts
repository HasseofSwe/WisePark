/**
 * Background location (installed app): one task that
 *  - fires "Du har åkt" when the car leaves during an active parking, and
 *  - asks "Har du parkerat?" (or "Du är vid Jobbet") when the car stops.
 *
 * The task runs without the React app, so everything it needs is saved in
 * AsyncStorage under BG_KEY. In Expo Go background location is limited; the
 * app then falls back to watching while it is open (see departure.ts).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import {
  initialDepartureState, initialParkDetect, nearestPlace, updateDeparture, updateParkDetect,
  type DepartureState, type LatLng, type ParkDetectState,
} from "../../packages/core/src/index.ts";

export const BG_TASK = "wp-location";
const BG_KEY = "wp.bg";

export interface BgConfig {
  /** Active parking to watch for departure. */
  parking: { parkedAt: LatLng; since: number; title: string; body: string; actionLabel: string } | null;
  /** Ask "Har du parkerat?" when the car stops. */
  detect: { enabled: boolean; title: string; body: string };
  places: { id: string; name: string; lat: number; lng: number; auto: boolean; title: string; body: string }[];
}
interface BgState { cfg: BgConfig; dep: DepartureState | null; park: ParkDetectState; departedNotified: boolean }

async function read(): Promise<BgState | null> {
  const raw = await AsyncStorage.getItem(BG_KEY);
  return raw ? JSON.parse(raw) : null;
}
async function write(s: BgState) {
  await AsyncStorage.setItem(BG_KEY, JSON.stringify(s));
}

async function push(title: string, body: string, data: Record<string, unknown>) {
  await Notifications.scheduleNotificationAsync({ content: { title, body, data, categoryIdentifier: data.kind === "departure" ? "wp-departure" : undefined }, trigger: null });
}

TaskManager.defineTask(BG_TASK, async ({ data, error }) => {
  if (error) return;
  const locations = (data as { locations?: Location.LocationObject[] })?.locations ?? [];
  const s = await read();
  if (!s || locations.length === 0) return;
  for (const pos of locations) {
    const sample = { lat: pos.coords.latitude, lng: pos.coords.longitude, timestamp: pos.timestamp, accuracy: pos.coords.accuracy ?? null, speed: pos.coords.speed ?? null };
    if (s.cfg.parking && s.dep && !s.departedNotified) {
      s.dep = updateDeparture(s.dep, { type: "location", sample });
      if (s.dep.departed) {
        s.departedNotified = true;
        await push(s.cfg.parking.title, s.cfg.parking.body, { kind: "departure" });
      }
    } else if (!s.cfg.parking) {
      const r = updateParkDetect(s.park, sample);
      s.park = r.state;
      if (r.parkedAt) {
        const place = nearestPlace(r.parkedAt, s.cfg.places.filter((p) => p.auto));
        if (place) await push(place.title, place.body, { kind: "place", placeId: place.id });
        else if (s.cfg.detect.enabled) await push(s.cfg.detect.title, s.cfg.detect.body, { kind: "parked", lat: r.parkedAt.lat, lng: r.parkedAt.lng });
      }
    }
  }
  await write(s);
});

/** Saves the config and starts/stops background location as needed. Returns true if running in the background. */
export async function syncBackground(cfg: BgConfig): Promise<boolean> {
  const prev = await read();
  const sameParking = prev?.cfg.parking && cfg.parking && prev.cfg.parking.since === cfg.parking.since;
  const state: BgState = {
    cfg,
    dep: cfg.parking ? (sameParking && prev?.dep ? prev.dep : initialDepartureState(cfg.parking.parkedAt, cfg.parking.since)) : null,
    park: prev?.park ?? initialParkDetect(),
    departedNotified: sameParking ? prev!.departedNotified : false,
  };
  await write(state);

  const wanted = !!cfg.parking || cfg.detect.enabled || cfg.places.some((p) => p.auto);
  const running = await Location.hasStartedLocationUpdatesAsync(BG_TASK).catch(() => false);
  if (!wanted) {
    if (running) await Location.stopLocationUpdatesAsync(BG_TASK).catch(() => {});
    return false;
  }
  if (running) return true;
  try {
    const fg = await Location.requestForegroundPermissionsAsync();
    if (!fg.granted) return false;
    const bg = await Location.requestBackgroundPermissionsAsync();
    if (!bg.granted) return false;
    await Location.startLocationUpdatesAsync(BG_TASK, {
      accuracy: Location.Accuracy.Balanced,
      distanceInterval: 25,
      timeInterval: 15_000,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: false,
      foregroundService: { notificationTitle: "WisePark", notificationBody: cfg.parking ? "Bevakar din parkering" : "Redo att känna av parkering", notificationColor: "#0a4ea2" },
    });
    return true;
  } catch {
    // Expo Go / no permission: foreground watching only.
    return false;
  }
}

/** Marks the current parking as handled in the background task (e.g. after the app showed the alert itself). */
export async function markDepartedHandled() {
  const s = await read();
  if (s) await write({ ...s, departedNotified: true });
}

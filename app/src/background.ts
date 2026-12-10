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
  initialDepartureState, initialParkDetect, initialStudWatch, matchPlace, nearestPlace, updateDeparture, updateParkDetect, updateStudWatch,
  type DepartureState, type LatLng, type ParkDetectState, type PlaceRule, type StudWatchState,
} from "../../packages/core/src/index.ts";
import { CHANNEL_REMINDERS, ensureChannels } from "./channels";
import { translate, type Lang } from "./i18n";
import { armCarPlace, readCarPlace } from "./place-alerts";
import { banTimeText } from "./place-text";
import { sayStudWarning } from "./stud-voice";

export const BG_TASK = "wp-location";
const BG_KEY = "wp.bg";

export interface BgConfig {
  /** Active parking to watch for departure. */
  parking: { parkedAt: LatLng; since: number; title: string; body: string; actionLabel: string } | null;
  /** Ongoing parking shown in the service notification (Android): "Parkerad på X" / "Flytta senast 14:30". */
  ongoing?: { title: string; body: string } | null;
  /** Ask "Har du parkerat?" when the car stops. */
  detect: { enabled: boolean; title: string; body: string };
  places: { id: string; name: string; lat: number; lng: number; auto: boolean; rules?: PlaceRule[]; title: string; body: string }[];
  lang: Lang;
  /** Mina platser: hours before a ban to remind; empty = off. */
  placeHours: number[];
  /** Speak studded-tyre warnings while driving. */
  studVoice: boolean;
}
interface BgState { cfg: BgConfig; dep: DepartureState | null; park: ParkDetectState; departedNotified: boolean; stud?: StudWatchState; mode?: "drive" | "park"; fgText?: string }

async function read(): Promise<BgState | null> {
  const raw = await AsyncStorage.getItem(BG_KEY);
  return raw ? JSON.parse(raw) : null;
}
async function write(s: BgState) {
  await AsyncStorage.setItem(BG_KEY, JSON.stringify(s));
}

async function push(title: string, body: string, data: Record<string, unknown>) {
  await ensureChannels().catch(() => {});
  await Notifications.scheduleNotificationAsync({ content: { title, body, data, categoryIdentifier: data.kind === "departure" ? "wp-departure" : undefined }, trigger: { channelId: CHANNEL_REMINDERS } });
}

TaskManager.defineTask(BG_TASK, async ({ data, error }) => {
  if (error) return;
  const locations = (data as { locations?: Location.LocationObject[] })?.locations ?? [];
  const s = await read();
  if (!s || locations.length === 0) return;
  for (const pos of locations) {
    const sample = { lat: pos.coords.latitude, lng: pos.coords.longitude, timestamp: pos.timestamp, accuracy: pos.coords.accuracy ?? null, speed: pos.coords.speed ?? null };
    if (s.cfg.studVoice) {
      const r = updateStudWatch(s.stud ?? initialStudWatch(), sample);
      s.stud = r.state;
      if (r.announce) sayStudWarning(r.announce, s.cfg.lang);
    }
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
        if (await placeStop(s.cfg, r.parkedAt)) continue;
        const place = nearestPlace(r.parkedAt, s.cfg.places.filter((p) => p.auto));
        if (place) await push(place.title, place.body, { kind: "place", placeId: place.id });
        else if (s.cfg.detect.enabled) await push(s.cfg.detect.title, s.cfg.detect.body, { kind: "parked", lat: r.parkedAt.lat, lng: r.parkedAt.lng });
      }
    }
  }
  await write(s);
});

/**
 * The car stopped: is it at a saved place with rules? Then remind before the
 * next ban there (or ask which place, if two are very close). Returns true if
 * a push about the place was sent.
 */
async function placeStop(cfg: BgConfig, at: LatLng): Promise<boolean> {
  const withRules = cfg.places.filter((p) => p.rules?.length);
  const m = matchPlace(at, withRules);
  const cur = await readCarPlace();
  if (m.kind === "none") {
    if (cur.placeId) await armCarPlace(null, cfg.placeHours, cfg.lang);
    return false;
  }
  if (!cfg.placeHours.length) return false;
  if (m.kind === "ask") {
    if (cur.placeId) await armCarPlace(null, cfg.placeHours, cfg.lang);
    const [a, b] = m.places;
    await push(translate(cfg.lang, "push.placeAskTitle", { a: a.name, b: b.name }), translate(cfg.lang, "push.placeAskBody"), { kind: "place-ask", a: a.id, b: b.id });
    return true;
  }
  const armed = await armCarPlace(m.place, cfg.placeHours, cfg.lang);
  if (!armed.banStart) return false;
  await push(translate(cfg.lang, "push.placeArmedTitle", { place: m.place.name }), translate(cfg.lang, "push.placeArmedBody", { time: banTimeText(cfg.lang, armed.banStart) }), { kind: "place-armed", placeId: m.place.id });
  return true;
}

function serviceText(cfg: BgConfig): { notificationTitle: string; notificationBody: string } {
  if (cfg.ongoing) return { notificationTitle: cfg.ongoing.title, notificationBody: cfg.ongoing.body };
  return { notificationTitle: "WisePark", notificationBody: translate(cfg.lang, cfg.parking ? "bg.watching" : cfg.studVoice ? "bg.driving" : "bg.ready") };
}

/** Saves the config and starts/stops background location as needed. Returns true if running in the background. */
export async function syncBackground(cfg: BgConfig): Promise<boolean> {
  const prev = await read();
  const sameParking = prev?.cfg.parking && cfg.parking && prev.cfg.parking.since === cfg.parking.since;
  const state: BgState = {
    cfg,
    dep: cfg.parking ? (sameParking && prev?.dep ? prev.dep : initialDepartureState(cfg.parking.parkedAt, cfg.parking.since)) : null,
    park: prev?.park ?? initialParkDetect(),
    departedNotified: sameParking ? prev!.departedNotified : false,
    stud: prev?.stud,
    mode: cfg.studVoice ? "drive" : "park",
    fgText: JSON.stringify(serviceText(cfg)),
  };
  await write(state);

  const wanted = !!cfg.parking || cfg.detect.enabled || cfg.places.some((p) => p.auto || (p.rules?.length && cfg.placeHours.length)) || cfg.studVoice;
  const running = await Location.hasStartedLocationUpdatesAsync(BG_TASK).catch(() => false);
  // Voice warnings need frequent updates (200 m at 50 km/h is 15 s).
  const mode = cfg.studVoice ? "drive" : "park";
  // The service notification can only change by restarting it (new parking, new end time).
  const modeChanged = running && ((prev?.mode !== undefined && prev.mode !== mode) || (prev?.fgText !== undefined && prev.fgText !== state.fgText));
  if (!wanted || modeChanged) {
    if (running) await Location.stopLocationUpdatesAsync(BG_TASK).catch(() => {});
    if (!wanted) return false;
  } else if (running) return true;
  try {
    const fg = await Location.requestForegroundPermissionsAsync();
    if (!fg.granted) return false;
    const bg = await Location.requestBackgroundPermissionsAsync();
    if (!bg.granted) return false;
    await Location.startLocationUpdatesAsync(BG_TASK, {
      accuracy: Location.Accuracy.Balanced,
      distanceInterval: mode === "drive" ? 15 : 25,
      timeInterval: mode === "drive" ? 4_000 : 15_000,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: false,
      foregroundService: { ...serviceText(cfg), notificationColor: "#0a4ea2" },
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

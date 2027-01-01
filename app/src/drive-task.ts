/**
 * Headless task "WpDriveExit": the native module starts it when you leave the car (activity
 * recognition or the car's Bluetooth) and the app is closed. It fixes your position, looks up
 * the rules for that spot with the same code as "Jag har parkerat", and replaces the plain
 * reminder with one that has the street, the rules and a "Betala i <app>" button.
 * Every failure leaves the plain reminder from the native side in place.
 */
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { FixWait, pickStopPoint } from "../../packages/core/src/index.ts";
import { checkLocation, setVehicleProfile, stopParking, streetNameAt } from "./api";
import { cancelReminders } from "./reminders";
import { CHANNEL_REMINDERS, ensureChannels } from "./channels";
import { dismissParkNotice, driveTrail } from "./drive-watch";
import { deviceLang, translate, type Key } from "./i18n";
import { loadState, saveState, userProfile } from "./store";

export const DRIVE_CATEGORY = "wp-drive-exit";

type Fix = { lat: number; lng: number; accuracy: number };

async function goodFix(maxMs = 25_000): Promise<Fix | null> {
  const perm = await Location.getForegroundPermissionsAsync();
  if (!perm.granted) return null;
  const w = new FixWait(Date.now(), { maxMs });
  let sub: Location.LocationSubscription | null = null;
  try {
    await new Promise<void>((resolve) => {
      const tick = setInterval(() => { if (w.done(Date.now())) { clearInterval(tick); resolve(); } }, 500);
      Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 }, (p) => {
        const f = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? 50, timestamp: p.timestamp };
        if (w.offer(f, Date.now())) { clearInterval(tick); resolve(); }
      }).then((s) => { sub = s; }).catch(() => { clearInterval(tick); resolve(); });
    });
  } finally {
    (sub as Location.LocationSubscription | null)?.remove();
  }
  const b = w.best();
  return b ? { lat: b.lat, lng: b.lng, accuracy: b.accuracy } : null;
}

/**
 * You drove off: the native side has sent the one "Har du stängt av parkeringen?" notice. The parking stays (clock
 * running) but is marked departed and its reminders stop; the user ends it with one of two buttons on the parking screen
 * ("Avsluta i parkeringsappen" or "Jag har redan avslutat"). The parking app itself is the user's.
 */
export async function endParkingAfterDrive(): Promise<void> {
  const st = await loadState();
  const a = st.active;
  if (!a || a.departed) return;
  await cancelReminders(a.departureNoticeId ? [...a.reminderIds, a.departureNoticeId] : a.reminderIds, a.sessionId).catch(() => {});
  await saveState({ ...(await loadState()), active: { ...a, departed: true, reminderIds: [], reminders: [], departureNoticeId: undefined } });
}

export async function runDriveExit(mode: string = "exit"): Promise<void> {
  if (mode === "stop") return endParkingAfterDrive();
  const st = await loadState();
  if (!st.detectParking || (st.active && !st.active.departed)) return;
  const lang = st.lang ?? deviceLang();
  const t = (k: Key, v?: Record<string, string | number>) => translate(lang, k, v);
  // Where the car stopped (where the speed fell to zero), else where you stand now.
  const { trail, btAt } = driveTrail();
  const stop = pickStopPoint(trail, Date.now(), btAt ? btAt + 20_000 : undefined);
  const fix = stop ? { lat: stop.lat, lng: stop.lng, accuracy: stop.accuracy } : await goodFix();
  if (!fix) return;
  const stoppedAt = stop?.t ?? Date.now();
  // Remember where the car stands at once, before any network lookup can fail.
  const at = stoppedAt;
  await saveState({ ...(await loadState()), lastExit: { lat: fix.lat, lng: fix.lng, at, street: "", zoneCode: null } });
  setVehicleProfile(userProfile(st));
  const check = await checkLocation(fix.lat, fix.lng, fix.accuracy);
  const street = check.streetName ?? (await streetNameAt(fix.lat, fix.lng).catch(() => ""));
  await saveState({ ...(await loadState()), lastExit: { lat: fix.lat, lng: fix.lng, at, street, zoneCode: check.zoneCode } });
  // The notice has no buttons: tapping it opens WisePark on the place card ("Har du parkerat?").
  const body = t("drive.parkBody");
  await Notifications.setNotificationCategoryAsync(DRIVE_CATEGORY, []);
  await ensureChannels(lang);
  await Notifications.scheduleNotificationAsync({
    identifier: "wp-drive-exit",
    content: {
      title: t("drive.parkTitle"),
      body,
      categoryIdentifier: DRIVE_CATEGORY,
      autoDismiss: false, // stays until the user removes it
      sticky: false,
      data: { kind: "driveExit", zone: check.zoneCode ?? "" },
      ...({ channelId: CHANNEL_REMINDERS } as object),
    },
    trigger: null,
  });
  dismissParkNotice();
}

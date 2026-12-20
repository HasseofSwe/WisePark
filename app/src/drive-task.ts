/**
 * Headless task "WpDriveExit": the native module starts it when you leave the car (activity
 * recognition or the car's Bluetooth) and the app is closed. It fixes your position, looks up
 * the rules for that spot with the same code as "Jag har parkerat", and replaces the plain
 * reminder with one that has the street, the rules and a "Betala i <app>" button.
 * Every failure leaves the plain reminder from the native side in place.
 */
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { FixWait, getOperator, pickStopPoint } from "../../packages/core/src/index.ts";
import { answerFor } from "./answer";
import { checkLocation, setVehicleProfile, streetNameAt } from "./api";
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

export async function runDriveExit(): Promise<void> {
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
  const op = getOperator(st.operatorId);
  const haveRules = !!check.assessment && check.match.confidence === "high" && !check.problem && !check.unclear;
  let body: string;
  if (haveRules) {
    const a = answerFor(check.assessment, lang, t);
    body = `${a.big}. ${a.sub}`.replace(/\.\.+/g, ".").trim();
    if (check.assessment?.allowedNow) body += ` ${t("warn.banShort")}`;
    if (check.zoneCode && op) {
      const pr = check.assessment?.pricePerHourSek;
      body += ` ${t("zc.notif", { zone: check.zoneCode, price: pr ? t("zc.price", { price: pr }) : "" })}`;
    }
  } else {
    body = t("drive.noRules");
  }
  const actions = [
    ...(haveRules && op ? [{ identifier: "pay", buttonTitle: t("pay.open", { app: op.name }), options: { opensAppToForeground: true } }] : []),
    ...(!haveRules ? [{ identifier: "sign", buttonTitle: t("drive.signBtn"), options: { opensAppToForeground: true } }] : []),
    { identifier: "open", buttonTitle: t("drive.openBtn"), options: { opensAppToForeground: true } },
  ];
  await Notifications.setNotificationCategoryAsync(DRIVE_CATEGORY, actions);
  await ensureChannels(lang);
  await Notifications.scheduleNotificationAsync({
    identifier: "wp-drive-exit",
    content: {
      title: street ? t("drive.richTitle", { street }) : t("drive.parkTitle"),
      body,
      categoryIdentifier: DRIVE_CATEGORY,
      data: { kind: "driveExit", zone: check.zoneCode ?? "" },
      ...({ channelId: CHANNEL_REMINDERS } as object),
    },
    trigger: null,
  });
  dismissParkNotice();
}

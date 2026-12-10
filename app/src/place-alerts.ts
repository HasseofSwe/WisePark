/**
 * Mina platser: which saved place the car stands at, and the reminders before
 * the next ban there ("Flytta bilen senast fredag 00:00", 24 h and 12 h before).
 *
 * Kept in AsyncStorage (not in the React state) so the background task can set
 * it when the car stops at a place while the app is closed. Reminders are local
 * notifications, so they work offline.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { nextPlaceBan, placeReminderTimes, type PlaceRule } from "../../packages/core/src/index.ts";
import { CHANNEL_REMINDERS, ensureChannels } from "./channels";
import { duration, translate, type Lang } from "./i18n";
import { banTimeText, ruleText } from "./place-text";

const KEY = "wp.carplace";

export interface CarPlace {
  placeId: string | null;
  /** Start/end of the ban the reminders are for (epoch ms). */
  banStart: number | null;
  banEnd: number | null;
  ids: string[];
}
const EMPTY: CarPlace = { placeId: null, banStart: null, banEnd: null, ids: [] };

export interface ArmPlace { id: string; name: string; rules?: PlaceRule[] }

export async function readCarPlace(): Promise<CarPlace> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v: CarPlace = raw ? { ...EMPTY, ...JSON.parse(raw) } : EMPTY;
    // The ban has passed: the car has been moved (or the reminders are done).
    if (v.placeId && v.banEnd !== null && v.banEnd < Date.now()) return EMPTY;
    return v;
  } catch {
    return EMPTY;
  }
}

/**
 * The car now stands at `place` (null = not at any saved place). Cancels the
 * old reminders and schedules new ones for the next ban there.
 */
export async function armCarPlace(place: ArmPlace | null, hours: number[], lang: Lang): Promise<CarPlace> {
  const prev = await readCarPlace();
  const raw = await AsyncStorage.getItem(KEY).catch(() => null);
  const oldIds = raw ? ((JSON.parse(raw) as CarPlace).ids ?? []) : prev.ids;
  await Promise.all(oldIds.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {})));
  let next: CarPlace = { ...EMPTY, placeId: place?.id ?? null };
  const now = Date.now();
  const ban = place?.rules?.length ? nextPlaceBan(place.rules, now) : null;
  if (place && ban) {
    next = { placeId: place.id, banStart: ban.start, banEnd: ban.end, ids: [] };
    const granted = (await Notifications.getPermissionsAsync().catch(() => ({ granted: false }))).granted;
    if (granted) {
      await ensureChannels().catch(() => {});
      for (const r of placeReminderTimes(ban, hours, now)) {
        const title = translate(lang, "rem.placeTitle", { time: banTimeText(lang, ban.start, now) });
        const body = translate(lang, "rem.placeBody", { place: place.name, rule: ruleText(lang, ban.rule), left: duration(lang, r.hours * 60) });
        const id = await Notifications.scheduleNotificationAsync({
          content: { title, body, data: { kind: "place-reminder", placeId: place.id } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: Math.max(1, Math.round((r.at - Date.now()) / 1000)), channelId: CHANNEL_REMINDERS },
        }).catch(() => null);
        if (id) next.ids.push(id);
      }
    }
  }
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

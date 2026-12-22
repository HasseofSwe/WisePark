/**
 * Remembers the latest notification WisePark showed, so the app can say what it was and when it came,
 * also when the phone's red badge is the only thing the user saw.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";

export interface LastNotif { title: string; body: string; at: number }
const KEY = "wp.lastNotif";
const SEEN = "wp.lastNotifSeen";

function pick(n: Notifications.Notification): LastNotif | null {
  const c = n.request.content;
  if (c.data?.kind === "ongoing") return null; // the quiet "parking active" notice is not news
  const title = c.title ?? "";
  const body = c.body ?? "";
  if (!title && !body) return null;
  return { title, body, at: n.date > 1e12 ? n.date : n.date * 1000 };
}

async function save(n: LastNotif) {
  const old = await load();
  if (old && old.at >= n.at) return;
  await AsyncStorage.setItem(KEY, JSON.stringify(n));
}

export async function load(): Promise<LastNotif | null> {
  try { const r = await AsyncStorage.getItem(KEY); return r ? (JSON.parse(r) as LastNotif) : null; } catch { return null; }
}

/** The last notification that the user has not dismissed in the app. */
export async function loadUnseen(): Promise<LastNotif | null> {
  const n = await load();
  if (!n) return null;
  const seen = Number(await AsyncStorage.getItem(SEEN).catch(() => null)) || 0;
  return n.at > seen ? n : null;
}

export async function markSeen(n: LastNotif) { await AsyncStorage.setItem(SEEN, String(n.at)).catch(() => {}); }

/** Reads notifications still in the phone's notification bar (also those that arrived while the app was closed). */
export async function syncPresented() {
  if (Platform.OS === "web") return;
  try {
    for (const n of await Notifications.getPresentedNotificationsAsync()) { const p = pick(n); if (p) await save(p); }
  } catch { /* not supported: fine */ }
}

/** Starts listening; returns a stop function. */
export function watchNotifications(onChange: () => void): () => void {
  if (Platform.OS === "web") return () => {};
  const sub = Notifications.addNotificationReceivedListener((n) => { const p = pick(n); if (p) save(p).then(onChange); });
  return () => sub.remove();
}

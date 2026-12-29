/**
 * Native reminders.
 * - With the server (Supabase + push token): the server sends them as push,
 *   so they arrive on time even if Android delays the phone's own alarms or
 *   the app was closed. Ids of these start with "srv:".
 * - Otherwise: local notifications on the phone (work offline).
 */
import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { reminderPlan, type Assessment, type PlannedReminder } from "../../packages/core/src/index.ts";
import { BACKEND, supabase } from "./api";
import { CHANNEL_REMINDERS, ensureChannels, ensurePermission } from "./channels";

Notifications.setNotificationHandler({
  // The ongoing parking sits quietly in the notification bar: no banner or sound.
  handleNotification: async (n) => n.request.content.data?.kind === "ongoing"
    ? { shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }
    : { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false },
});

export async function ensureNotificationPermission(): Promise<boolean> {
  const granted = await ensurePermission();
  if (granted && !remoteReady) await registerRemotePush();
  return granted;
}

/** True once this phone's push token is saved for the signed-in user. */
let remoteReady = false;
let registering: Promise<boolean> | null = null;

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);

/**
 * Saves the Expo push token for the signed-in user. Only when notifications are
 * already allowed (never asks). Fails quietly if push is not set up for the build
 * (e.g. no Firebase config on Android): then reminders stay on the phone.
 */
export function registerRemotePush(): Promise<boolean> {
  if (!BACKEND || Platform.OS === "web") return Promise.resolve(false);
  registering ??= (async () => {
    try {
      if (!(await Notifications.getPermissionsAsync()).granted) return false;
      const projectId = Constants.easConfig?.projectId ?? (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
      if (!projectId) return false;
      const { data: token } = await withTimeout(Notifications.getExpoPushTokenAsync({ projectId }), 8000);
      const { error } = await supabase!.rpc("register_push_token", { p_token: token, p_platform: Platform.OS });
      if (error) throw error;
      remoteReady = true;
    } catch (e) {
      console.warn("[push] remote push not available", e);
      remoteReady = false;
    } finally {
      registering = null;
    }
    return remoteReady;
  })();
  return registering;
}

/** After signing out/in the token belongs to another user: register again. */
export function resetRemotePush() {
  remoteReady = false;
}

/** Native: local notifications, work offline. Returns ids to cancel later. */
export async function scheduleReminders(
  a: Assessment, street: string, _sessionId: string,
  text: (r: PlannedReminder) => { title: string; body: string } = (r) => r,
): Promise<string[]> {
  const ids: string[] = [];
  await ensureChannels();
  for (const r of reminderPlan(a, street)) {
    const { title, body } = text(r);
    ids.push(
      await Notifications.scheduleNotificationAsync({
        content: { title, body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: r.inMinutes * 60, channelId: CHANNEL_REMINDERS },
      }),
    );
  }
  return ids;
}

export async function cancelReminders(ids: string[], _sessionId: string) {
  const server = ids.filter((id) => id.startsWith("srv:")).map((id) => id.slice(4));
  const local = ids.filter((id) => !id.startsWith("srv:"));
  await Promise.all([
    ...local.map((id) => Notifications.cancelScheduledNotificationAsync(id)),
    server.length && supabase ? supabase.from("scheduled_pushes").delete().in("id", server).then(({ error }) => { if (error) throw error; }) : null,
  ]);
}

async function scheduleOnServer(at: number, title: string, body: string, extra?: Record<string, string>): Promise<string | null> {
  if (!remoteReady) return null;
  try {
    const { data, error } = await withTimeout(
      Promise.resolve(supabase!.from("scheduled_pushes").insert({ fire_at: new Date(at).toISOString(), title, body, ...(extra ? { data: extra } : {}) }).select("id").single()),
      6000,
    );
    if (error) throw error;
    return `srv:${data.id}`;
  } catch (e) {
    console.warn("[push] server reminder failed, using the phone", e);
    return null;
  }
}

/** One reminder at an absolute time (e.g. P-skiva). */
export async function scheduleAt(at: number, title: string, body: string, data?: Record<string, string>): Promise<string | null> {
  const seconds = Math.round((at - Date.now()) / 1000);
  if (seconds < 1) return null;
  const server = await scheduleOnServer(at, title, body, data);
  if (server) return server;
  await ensureChannels();
  return Notifications.scheduleNotificationAsync({ content: { title, body, ...(data ? { data } : {}) }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: CHANNEL_REMINDERS } });
}

/** Settings test: asks for permission if needed and shows a notification after 3 seconds. Returns false if notifications are blocked. */
export async function sendTestNotification(title: string, body: string): Promise<boolean> {
  if (!(await ensureNotificationPermission().catch(() => false))) return false;
  await ensureChannels();
  await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3, channelId: CHANNEL_REMINDERS } });
  return true;
}

/** Right now (1 s): "Du får inte stå här". Only called when we have evidence of a ban. Silent if notifications are off. */
export async function notifyNow(title: string, body: string): Promise<boolean> {
  if (!(await ensureNotificationPermission().catch(() => false))) return false;
  await ensureChannels();
  await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 1, channelId: CHANNEL_REMINDERS } });
  return true;
}

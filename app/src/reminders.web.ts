/**
 * Web reminders.
 * - With backend: Web Push. The browser subscribes, the subscription is stored
 *   in Supabase, and the server sends the reminders (works with the tab closed,
 *   and on iPhone when WisePark is added to the home screen, iOS 16.4+).
 * - Demo mode (no backend): timers in the open page only.
 */
import { reminderPlan, type Assessment } from "../../packages/core/src/index.ts";
import { DEMO, supabase } from "./api";
import { BASE_URL } from "./web";

const VAPID_PUBLIC_KEY = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY ?? "";

async function swRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration(`${BASE_URL}/`)) ?? null;
}

export function webPushSupport(): "ok" | "needs_install" | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) {
    // iOS Safari only exposes push to home-screen web apps
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    return ios ? "needs_install" : "unsupported";
  }
  return "ok";
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (webPushSupport() !== "ok") return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  return (await Notification.requestPermission()) === "granted";
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** Subscribe this browser to push and store the subscription server-side. */
export async function registerPush(): Promise<boolean> {
  if (DEMO || !VAPID_PUBLIC_KEY) return false;
  const reg = await swRegistration();
  if (!reg) return false;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource }));
  const json = sub.toJSON();
  const { data } = await supabase!.auth.getUser();
  if (!data.user) return false;
  const { error } = await supabase!.from("web_push_subscriptions").upsert(
    { user_id: data.user.id, endpoint: json.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth, user_agent: navigator.userAgent },
    { onConflict: "endpoint" },
  );
  return !error;
}

const timers = new Map<string, number[]>();

export async function scheduleReminders(a: Assessment, street: string, sessionId: string): Promise<string[]> {
  if (!DEMO) {
    // Server already planned the reminders for this session; make sure we can receive them.
    await registerPush();
    return [];
  }
  const reg = await swRegistration();
  const ids = reminderPlan(a, street).map((r) =>
    window.setTimeout(() => {
      if (reg) reg.showNotification(r.title, { body: r.body, icon: `${BASE_URL}/icon-192.png`, tag: `${sessionId}-${r.kind}` });
      else new Notification(r.title, { body: r.body });
    }, r.inMinutes * 60_000),
  );
  timers.set(sessionId, ids);
  return ids.map(String);
}

export async function cancelReminders(_ids: string[], sessionId: string) {
  // Server deletes unsent reminders when the session stops; locally clear demo timers.
  for (const t of timers.get(sessionId) ?? []) window.clearTimeout(t);
  timers.delete(sessionId);
}

/** One reminder at an absolute time (e.g. P-skiva). Web: only while the page is open. */
export async function scheduleAt(at: number, title: string, body: string, _data?: Record<string, string>): Promise<string | null> {
  const ms = at - Date.now();
  // setTimeout fires at once beyond ~24.8 days.
  if (ms < 1000 || ms > 2_147_000_000 || typeof Notification === "undefined" || Notification.permission !== "granted") return null;
  window.setTimeout(() => new Notification(title, { body }), ms);
  return null;
}

/** Native only (Expo push). On the web, Web Push is used via registerPush(). */
export async function registerRemotePush(): Promise<boolean> {
  return false;
}
export function resetRemotePush() {}

export async function sendTestNotification(_title: string, _body: string): Promise<boolean> {
  return ensureNotificationPermission();
}

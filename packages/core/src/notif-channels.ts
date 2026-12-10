/**
 * Notification channels + permission flow, written against a small interface so it
 * can be unit-tested without the native module.
 *
 * Why this exists: on Android 13+ the "Allow notifications" dialog is NEVER shown
 * until the app has created at least one notification channel. WisePark only
 * created its channel lazily when a parking was already active, so the permission
 * was never asked for and no reminder ever appeared.
 */
export const CHANNEL_REMINDERS = "wp-reminders";
export const CHANNEL_ONGOING = "ongoing";

export interface NotifApi {
  os: string;
  setChannel(id: string, opts: { name: string; importance: "high" | "low"; vibrate: boolean }): Promise<unknown>;
  getPermissions(): Promise<{ granted: boolean }>;
  requestPermissions(): Promise<{ granted: boolean }>;
}

let done = false;
/** Android: creates the channels (idempotent). Always before asking for permission. */
export async function ensureChannelsWith(n: NotifApi, lang: "sv" | "en" = "sv"): Promise<void> {
  if (n.os !== "android" || done) return;
  const sv = lang === "sv";
  await n.setChannel(CHANNEL_REMINDERS, { name: sv ? "Påminnelser" : "Reminders", importance: "high", vibrate: true });
  await n.setChannel(CHANNEL_ONGOING, { name: sv ? "Pågående parkering" : "Ongoing parking", importance: "low", vibrate: false });
  done = true;
}

export function resetChannelsForTest() { done = false; }

/** Channels first, then the permission dialog. Returns whether notifications are allowed. */
export async function ensurePermissionWith(n: NotifApi): Promise<boolean> {
  await ensureChannelsWith(n).catch(() => {});
  const current = await n.getPermissions();
  return current.granted || (await n.requestPermissions()).granted;
}

/** App facts for Om WisePark, feedback and "Hitta till bilen". */
import Constants from "expo-constants";
import { Linking, Platform } from "react-native";
import { BACKEND, supabase } from "./api";
import { ensureUser } from "./account";
import type { Lang } from "./i18n";

/** "0.8.0 (11)" on Android, "0.8.0" elsewhere. */
export function appVersion(): string {
  const cfg = Constants.expoConfig;
  const v = cfg?.version ?? "";
  const code = Platform.OS === "android" ? cfg?.android?.versionCode : undefined;
  // The build's commit (set by the GitHub APK workflow), so it is easy to see which build is installed.
  const sha = (process.env.EXPO_PUBLIC_BUILD_SHA ?? "").slice(0, 7);
  const base = code ? `${v} (${code})` : v;
  return sha ? `${base} · ${sha}` : base;
}

export type FeedbackKind = "idea" | "bug" | "wrong_answer" | "other";

/** Saves feedback in the account backend. Throws if it could not be sent. */
export async function sendFeedback(kind: FeedbackKind, message: string, replyTo: string | null, lang: Lang): Promise<void> {
  if (!BACKEND) throw new Error("no backend");
  const uid = await ensureUser();
  if (!uid) throw new Error("offline");
  const { error } = await supabase!.from("feedback").insert({
    user_id: uid,
    kind,
    message: message.trim().slice(0, 4000),
    reply_to: replyTo?.trim() || null,
    app_version: appVersion().slice(0, 40),
    platform: `${Platform.OS} ${String(Platform.Version ?? "")}`.trim().slice(0, 40),
    lang,
  });
  if (error) throw error;
}

/** Walking directions to the car in the phone's map app. */
export async function openDirections(lat: number, lng: number): Promise<void> {
  const dest = `${lat},${lng}`;
  const web = `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=walking`;
  const url = Platform.OS === "ios" ? `maps://?daddr=${dest}&dirflg=w` : web;
  try {
    await Linking.openURL(url);
  } catch {
    await Linking.openURL(web);
  }
}

/** The phone's settings page for this app (to turn on location or notifications). */
export function openAppSettings(): void {
  if (Platform.OS !== "web") Linking.openSettings().catch(() => {});
}

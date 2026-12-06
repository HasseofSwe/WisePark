/**
 * Crash reports: JavaScript errors are saved on the phone and sent to our
 * database (table crash_reports) the next time the app has network. No
 * personal data beyond the anonymous user id, app version and phone model.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { appVersion } from "./about";
import { BACKEND, supabase } from "./api";
import { ensureUser } from "./account";

const KEY = "wp.crashes";
const MAX = 20;
type Report = { at: string; fatal: boolean; message: string; stack: string | null; screen: string | null };

let screen: string | null = null;
/** Which screen was open, saved with a report. */
export function setCrashScreen(name: string | null): void {
  screen = name;
}

export async function recordCrash(error: unknown, fatal: boolean): Promise<void> {
  const e = error instanceof Error ? error : new Error(String(error));
  const r: Report = { at: new Date().toISOString(), fatal, message: `${e.name}: ${e.message}`.slice(0, 1000), stack: e.stack?.slice(0, 8000) ?? null, screen };
  try {
    const list: Report[] = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "[]");
    await AsyncStorage.setItem(KEY, JSON.stringify([r, ...list].slice(0, MAX)));
  } catch {
    // storage full or broken: nothing more to do
  }
  flushCrashes().catch(() => {});
}

let flushing = false;
/** Sends saved reports. Called at start and after each new report. */
export async function flushCrashes(): Promise<void> {
  if (!BACKEND || flushing) return;
  flushing = true;
  try {
    const list: Report[] = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "[]");
    if (!list.length) return;
    const uid = await ensureUser();
    if (!uid) return;
    const platform = `${Platform.OS} ${String(Platform.Version ?? "")}`.trim().slice(0, 40);
    const { error } = await supabase!.from("crash_reports").insert(list.map((r) => ({
      user_id: uid, happened_at: r.at, fatal: r.fatal, message: r.message, stack: r.stack, screen: r.screen?.slice(0, 80) ?? null, app_version: appVersion().slice(0, 40), platform,
    })));
    if (!error) await AsyncStorage.removeItem(KEY);
  } catch {
    // try again next start
  } finally {
    flushing = false;
  }
}

/** Catches errors outside React (timers, listeners). Keeps React Native's own handling. */
export function installCrashHandler(): void {
  const g = globalThis as unknown as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void } };
  const eu = g.ErrorUtils;
  if (!eu) return;
  const prev = eu.getGlobalHandler();
  eu.setGlobalHandler((e, fatal) => {
    recordCrash(e, !!fatal);
    prev(e, fatal);
  });
}

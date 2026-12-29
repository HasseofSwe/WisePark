/**
 * "Glöm inte att starta/stänga av parkeringen" (Android): the native module WpDrive watches
 * when the user leaves or enters a vehicle (Google Activity Recognition) and posts a local
 * notification even when the app is closed. iPhone and web: nothing (yet).
 */
import { PermissionsAndroid, Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";

type Native = {
  hasPermission(): boolean;
  start(): Promise<boolean>;
  stop(): void;
  isEnabled(): boolean;
  setParkingActive(on: boolean): void;
  setTexts(json: string): void;
  hasBtPermission(): boolean;
  bondedDevices(): string;
  setBtDevice(address: string | null, name: string | null): void;
  getBtDevice(): string | null;
  hasBgLocation(): boolean;
  dismissPark(): void;
  getTrail(): string;
  getBtAt(): number;
  getStopAt(): number;
  dismissStop(): void;
  setExitDelay(sec: number): void;
  setExitGap(sec: number): void;
  setReminderMin(min: number): void;
  cancelReminder(): void;
  clearAutoParked(): void;
  getLog(): string;
  clearLog(): void;
};

let mod: Native | null | undefined;
function native(): Native | null {
  if (Platform.OS !== "android") return null;
  if (mod === undefined) {
    try { mod = requireNativeModule<Native>("WpDrive"); } catch { mod = null; }
  }
  return mod;
}

export const driveWatchAvailable = () => native() !== null;

/** Asks for the activity permission (once) and starts watching. Returns false when it can't run. */
export async function enableDriveWatch(): Promise<boolean> {
  const m = native();
  if (!m) return false;
  if (!m.hasPermission()) {
    const r = await PermissionsAndroid.request("android.permission.ACTIVITY_RECOGNITION" as never).catch(() => "denied");
    if (r !== PermissionsAndroid.RESULTS.GRANTED) return false;
  }
  return m.start().catch(() => false);
}

export function disableDriveWatch() { try { native()?.stop(); } catch { /* ignore */ } }

/** Keeps the native side in step with the app: is a parking active, and the notification texts. */
export function syncDriveWatch(opts: { on: boolean; parkingActive: boolean; exitDelaySec: number; exitGapMin: number; reminderMin: number; texts: { parkTitle: string; parkBody: string; stopTitle: string; stopBody: string; reminderTitle: string; reminderBody: string; doneBtn: string } }) {
  const m = native();
  if (!m) return;
  try {
    m.setParkingActive(opts.parkingActive);
    m.setTexts(JSON.stringify(opts.texts));
    m.setExitDelay(Math.max(0, Math.round(opts.exitDelaySec)));
    m.setReminderMin(Math.max(0, Math.round(opts.reminderMin)));
    m.setExitGap(Math.max(0, Math.round(opts.exitGapMin)) * 60);
    // Register again at every start so a lost registration heals itself.
    if (opts.on && m.hasPermission()) m.start().catch(() => {});
    else if (!opts.on && m.isEnabled()) m.stop();
  } catch { /* ignore */ }
}

export function driveLog(): string[] {
  try { return JSON.parse(native()?.getLog() ?? "[]"); } catch { return []; }
}
export function clearDriveLog() { try { native()?.clearLog(); } catch { /* ignore */ } }

/** Bluetooth: the user picks their car once; its disconnect means "just left the car". */
export type BtDevice = { name: string; address: string };
export async function btDevices(): Promise<BtDevice[] | null> {
  const m = native();
  if (!m) return null;
  if (!m.hasBtPermission()) {
    const r = await PermissionsAndroid.request("android.permission.BLUETOOTH_CONNECT" as never).catch(() => "denied");
    if (r !== PermissionsAndroid.RESULTS.GRANTED) return null;
  }
  try { return JSON.parse(m.bondedDevices()); } catch { return []; }
}
export function btCar(): string | null { try { return native()?.getBtDevice() ?? null; } catch { return null; } }
export function setBtCar(d: BtDevice | null) { try { native()?.setBtDevice(d?.address ?? null, d?.name ?? null); } catch { /* ignore */ } }

/** "Tillåt alltid" for location: lets the closed app look up the rules when you leave the car. */
export async function ensureBackgroundLocation(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  try {
    const Location = await import("expo-location");
    const fg = await Location.getForegroundPermissionsAsync();
    if (!fg.granted && !(await Location.requestForegroundPermissionsAsync()).granted) return false;
    if ((await Location.getBackgroundPermissionsAsync()).granted) return true;
    return (await Location.requestBackgroundPermissionsAsync()).granted;
  } catch { return false; }
}
export function hasBackgroundLocation(): boolean { try { return native()?.hasBgLocation() ?? false; } catch { return false; } }
/** Removes the plain "left the car" notice once the richer one is shown. */
export function dismissParkNotice() { try { native()?.dismissPark(); } catch { /* ignore */ } }

/** The rolling trail of positions kept while driving (empty if none), and when the car's Bluetooth disconnected (0 if not). */
export function driveTrail(): { trail: import("../../packages/core/src/index.ts").TrailPoint[]; btAt: number } {
  try { return { trail: JSON.parse(native()?.getTrail() ?? "[]"), btAt: native()?.getBtAt() ?? 0 }; } catch { return { trail: [], btAt: 0 }; }
}

/** "Jag har redan parkerat": no reminder for this stop. */
export function cancelDriveReminder() { try { native()?.cancelReminder(); } catch { /* ignore */ } }

/** The user took over: no automatic "stop the parking" notice for the last time they left the car. */
export function clearAutoParked() { try { native()?.clearAutoParked(); } catch { /* ignore */ } }

/** When the "have you stopped the parking?" notice last went out (0 = never). */
export function lastStopNotice(): number { try { return native()?.getStopAt() ?? 0; } catch { return 0; } }
export function dismissStopNotice() { try { native()?.dismissStop(); } catch { /* ignore */ } }

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState as RNAppState, BackHandler, useColorScheme, KeyboardAvoidingView, Linking, Platform, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { FixWait, addParkPoint, ruleLines, cleaningReminderTimes, distanceMeters, nextPlaceBan, getOperator, reminderPlan } from "../packages/core/src/index.ts";
import { whenText } from "./src/answer";
import { BACKEND, checkLocation, setVehicleProfile, type CheckResult, ensureVehicle, startParking, stopParking } from "./src/api";
import { confirmedEmail, deleteAccount, ensureUser, handleAuthLink, hasUnsavedChanges, mergedState, pullAccount, pullIfSignedIn, pushAccount, syncKey } from "./src/account";
import { setupPwa } from "./src/web";
import { setCrashScreen } from "./src/crash";
import { hideOngoing, showOngoing } from "./src/ongoing";
import * as Clipboard from "expo-clipboard";
import { operatorOf } from "./src/operator-link";
import { cancelDriveReminder, clearAutoParked, dismissStopNotice, lastStopNotice, syncDriveWatch } from "./src/drive-watch";
import { openOperatorApp } from "./src/operator-link";
import { cancelReminders, ensureNotificationPermission, registerRemotePush, resetRemotePush, scheduleAt, notifyNow } from "./src/reminders";
import { ensureChannels } from "./src/channels";
import { LangContext, deviceLang, duration, reasonText, translate, type Key, type Lang } from "./src/i18n";
import { syncPlaceCleaning } from "./src/place-clean";
import { clearState, initialState, loadState, newId, recentExit, saveState, userProfile, type AppState } from "./src/store";
import type { Ctl, Fix, Overlay } from "./src/ctl";
import { C, applyTheme, themed, type Tab } from "./src/ui/kit";
import { TabBar, groupOf } from "./src/ui/TabBar";
import { ExitScreen } from "./src/ui/ExitScreen";
import { Intro } from "./src/ui/Intro";
import { Home } from "./src/screens/Home";
import { Nearby } from "./src/screens/Nearby";
import { Zone } from "./src/screens/Zone";
import { Active } from "./src/screens/Active";
import { Account } from "./src/screens/Account";
import { Sign } from "./src/screens/Sign";
import { Places } from "./src/screens/Places";
import { Onboarding } from "./src/screens/Onboarding";
import { CarGate } from "./src/screens/CarGate";
import { keepPhoto } from "./src/photos";
import { About } from "./src/screens/About";

const uuid = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
  const r = (Math.random() * 16) | 0;
  return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
});

/** The last good GPS fix and when it came. */
let lastFix: { fix: Fix; at: number } | null = null;
/** A fix this fresh and precise is used again instead of waiting for the GPS (e.g. "Jag har parkerat" right after the start screen). */
const REUSE_FIX_MS = 20_000;
const REUSE_FIX_ACC = 25;
/** Where the map starts before any GPS: the last place we knew (saved between starts). */
const LAST_POS_KEY = "wp.lastPos";

async function currentFix(ask: boolean): Promise<Fix | "denied"> {
  const perm = ask ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
  if (!perm.granted) return "denied";
  if (lastFix && Date.now() - lastFix.at < REUSE_FIX_MS && lastFix.fix.accuracy <= REUSE_FIX_ACC) return lastFix.fix;
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  const fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? 50 };
  lastFix = { fix, at: Date.now() };
  AsyncStorage.setItem(LAST_POS_KEY, JSON.stringify({ lat: fix.lat, lng: fix.lng })).catch(() => {});
  return fix;
}

/** The phone's last known position, instantly (no GPS wait), if it is recent. Only for showing the map. */
async function quickFix(): Promise<Fix | null> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const pos = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000 });
    return pos ? { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? 100 } : null;
  } catch {
    return null;
  }
}

/**
 * Watches the GPS until the position is fresh and accurate (or time runs out), so rules are
 * looked up for where the car really is, not for a cached or cell-tower guess.
 * onFix is called with each better position, to show it on the map while waiting.
 */
async function waitFix(ask: boolean, onFix?: (f: Fix) => void, maxMs = 15000): Promise<Fix | "denied"> {
  const perm = ask ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
  if (!perm.granted) return "denied";
  // A precise fix from a few seconds ago is still where the car is.
  if (lastFix && Date.now() - lastFix.at < 10_000 && lastFix.fix.accuracy <= 15) return lastFix.fix;
  const w = new FixWait(Date.now(), { maxMs });
  let shown: number | null = null;
  const toFix = (p: Location.LocationObject): Fix => ({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? 50 });
  let stop: (() => void) | null = null;
  try {
    await new Promise<void>((resolve) => {
      let over = false;
      const finish = () => { if (!over) { over = true; clearInterval(tick); resolve(); } };
      const tick = setInterval(() => { if (w.done(Date.now())) finish(); }, 500);
      const onPos = (f: Fix, timestamp: number) => {
        if (over) return;
        const doneNow = w.offer({ ...f, timestamp }, Date.now());
        const b = w.best();
        if (b && b.accuracy !== shown) { shown = b.accuracy; onFix?.({ lat: b.lat, lng: b.lng, accuracy: b.accuracy }); }
        if (doneNow) finish();
      };
      if (Platform.OS === "web") {
        // expo-location's web watch never calls back (it loses its own watch id): use the browser directly.
        const id = navigator.geolocation.watchPosition(
          (p) => onPos({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? 50 }, p.timestamp),
          () => {},
          { enableHighAccuracy: true, maximumAge: 0 },
        );
        stop = () => navigator.geolocation.clearWatch(id);
      } else {
        Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 }, (p) => onPos(toFix(p), p.timestamp))
          .then((x) => { stop = () => x.remove(); if (over) x.remove(); }, finish);
      }
    });
  } finally {
    (stop as (() => void) | null)?.();
  }
  const b = w.best();
  if (b) {
    const fix = { lat: b.lat, lng: b.lng, accuracy: b.accuracy };
    lastFix = { fix, at: Date.now() };
    AsyncStorage.setItem(LAST_POS_KEY, JSON.stringify({ lat: fix.lat, lng: fix.lng })).catch(() => {});
    return fix;
  }
  // The watch gave nothing (location services off?): one plain request, which throws a clear error.
  return currentFix(false);
}

export default function App() {
  const [loaded, setLoaded] = useState(false);
  const [st, setSt] = useState<AppState>(initialState);
  const [lang, setLangState] = useState<Lang>(deviceLang());
  // Light or dark: the user's choice, or the phone's. Colours switch before anything draws.
  const system = useColorScheme();
  const themePref = st.theme ?? "system";
  const dark = themePref === "dark" || (themePref === "system" && system === "dark");
  applyTheme(dark ? "dark" : "light");
  const [tab, setTab] = useState<Tab>("home");
  useEffect(() => { if (typeof location !== "undefined" && location.hash === "#notis") setTimeout(() => setTab("active"), 1500); }, []);
  /** Tapping the tab you are already on goes back to its first page (the key remounts it). */
  const tabNow = useRef(tab);
  tabNow.current = tab;
  const [tabKey, setTabKey] = useState(0);
  const [overlay, setOverlay] = useState<Overlay>(null);
  /** Where each page was opened from, for its back arrow (e.g. Notiser from Konto or from Mina platser). */
  const backTo = useRef<Partial<Record<Tab, Tab>>>({});
  // The brand screen is shown on the very first start only; after that the map comes straight away.
  const [intro, setIntro] = useState(true);
  // Android 13+: the permission dialog only appears once a channel exists, so create them at start.
  useEffect(() => { if (Platform.OS !== "web") ensureChannels().catch(() => {}); }, []);

  useEffect(() => {
    if (!loaded) return;
    if (st.onboarded) return setIntro(false);
    const id = setTimeout(() => setIntro(false), 1400);
    return () => clearTimeout(id);
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Confirmations ("Parkering avslutad") disappear by themselves; errors stay until tapped.
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(id);
  }, [message]);
  const [here, setHere] = useState<Ctl["here"]>(null);
  const [hereStatus, setHereStatus] = useState<Ctl["hereStatus"]>("idle");
  const hereStatus0 = useRef<Ctl["hereStatus"]>("idle");
  hereStatus0.current = hereStatus;
  const hereRef = useRef<Ctl["here"]>(null);
  hereRef.current = here;

  const [seek, setSeek] = useState<Ctl["seek"]>(null);
  /** Where to show the map before the rules are in (last known position). */
  const [mapPos, setMapPos] = useState<Ctl["mapPos"]>(null);
  const [parkCheck, setParkCheck] = useState<Ctl["parkCheck"]>(null);
  const parkCheckRef = useRef<Ctl["parkCheck"]>(null);
  parkCheckRef.current = parkCheck;
  const t = useCallback((k: Key, v?: Record<string, string | number>) => translate(lang, k, v), [lang]);

  // ---- load / save ----
  useEffect(() => {
    if (Platform.OS === "web") setupPwa();
    AsyncStorage.getItem(LAST_POS_KEY).then((v) => {
      const p = v ? JSON.parse(v) : null;
      if (p && typeof p.lat === "number") setMapPos((cur) => cur ?? p);
    }).catch(() => {});
    loadState().then((s) => {
      setSt(s);
      if (s.lang) setLangState(s.lang);
      setLoaded(true);
    });
  }, []);
  useEffect(() => {
    if (loaded) saveState(st).catch(() => {});
  }, [st, loaded]);

  // Städpåminnelse för sparade platser: schemalägg om vid start och när platser eller tider ändras.
  const placeCleanKey = st.places.map((p) => `${p.id}:${p.cleanRemind ? 1 : 0}:${p.lat}:${p.rules?.length ?? 0}:${JSON.stringify(p.cleanTimes ?? null)}`).join("|") + `|${st.notif.cleanEveMin}|${st.notif.cleanBeforeMin}|${st.notif.cleanAheadMin}`;
  useEffect(() => {
    if (!loaded || Platform.OS === "web") return;
    const cur = latest.current.st;
    if (!cur.places.some((p) => p.cleanRemind || p.cleanIds?.length)) return;
    let dead = false;
    (async () => {
      const ids: Record<string, string[]> = {};
      for (const p of cur.places) {
        if (!p.cleanRemind && !p.cleanIds?.length) continue;
        ids[p.id] = await syncPlaceCleaning(p, cur.notif, latest.current.t as never, lang).catch(() => p.cleanIds ?? []);
      }
      if (!dead) setSt((c) => ({ ...c, places: c.places.map((p) => (ids[p.id] ? { ...p, cleanIds: ids[p.id] } : p)) }));
    })();
    return () => { dead = true; };
  }, [loaded, placeCleanKey, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- account (Supabase): sign in anonymously, register for push, back up ----
  useEffect(() => {
    if (!loaded || !BACKEND) return;
    ensureUser().then((uid) => (uid ? registerRemotePush() : false)).catch(() => {});
  }, [loaded]);
  // Email confirmed elsewhere (link tapped on a computer): show it as logged in.
  useEffect(() => {
    if (!loaded || !BACKEND) return;
    const check = () => {
      if (latest.current.st.email) return;
      confirmedEmail().then((email) => { if (email) setSt((cur) => (cur.email ? cur : { ...cur, email })); }).catch(() => {});
    };
    check();
    const sub = RNAppState.addEventListener("change", (x) => { if (x === "active") check(); });
    return () => sub.remove();
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  // The link in the sign-in email opens the app: finish signing in.
  useEffect(() => {
    if (!loaded || !BACKEND) return;
    const onUrl = async (url: string | null | undefined) => {
      if (!url) return;
      const r = await handleAuthLink(url).catch((e) => ({ email: null, switched: false, error: String(e) }));
      if (!r) return;
      if (r.error || !r.email) return setError(latest.current.t("account.linkFailed"));
      const email = r.email;
      setTab("account");
      // Always fetch: the account may already hold places etc. (e.g. after a reinstall).
      signedIn(email, r.reset ? { askNewPassword: true } : {}, (hadData) =>
        setMessage(latest.current.t(r.reset ? "pw.resetLink" : hadData ? "account.restored" : "account.linked", { email })));
    };
    Linking.getInitialURL().then(onUrl);
    const sub = Linking.addEventListener("url", (e) => onUrl(e.url));
    return () => sub.remove();
  }, [loaded]);
  // Signed in with an email: fetch the account first (other phone, reinstall), then start saving.
  const [pulled, setPulled] = useState(false);
  useEffect(() => {
    if (!loaded || !BACKEND) return;
    pullIfSignedIn()
      // A change that never reached the account (app closed within seconds) must not be undone by the older copy there.
      .then((remote) => { if (remote) setSt((cur) => ({ ...cur, ...mergedState(cur, remote, hasUnsavedChanges(cur)) })); })
      .catch((e) => console.warn("[account] fetch on start failed", e))
      .finally(() => setPulled(true));
  }, [loaded]);
  /**
   * Signed in (password, code or email link): show it at once. The account's
   * own data is fetched in the background and merged when it arrives; nothing
   * is saved to the account before that, so the phone can't overwrite it.
   */
  const signedIn = useCallback((email: string, patch: Partial<AppState>, after?: (hadData: boolean) => void) => {
    setPulled(false);
    setSt((cur) => ({ ...cur, email, ...patch }));
    resetRemotePush();
    registerRemotePush().catch(() => {});
    pullAccount().catch(() => null).then((remote) => {
      if (remote) {
        setSt((cur) => ({ ...cur, ...mergedState(cur, remote) }));
        const remoteLang = remote.settings?.lang;
        if (remoteLang === "sv" || remoteLang === "en") setLangState(remoteLang);
      }
      setPulled(true);
      after?.(!!remote && remote.places.length + remote.cars.length + remote.history.length > 0);
    });
  }, []);
  const accountKey = syncKey(st);
  useEffect(() => {
    if (!loaded || !pulled || !BACKEND) return;
    const id = setTimeout(() => pushAccount(latest.current.st, (syncedKey) => setSt((cur) => (cur.syncedKey === syncedKey ? cur : { ...cur, syncedKey }))).catch(() => {}), 2000);
    return () => clearTimeout(id);
  }, [accountKey, loaded, pulled]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = useCallback((patch: Partial<AppState>) => setSt((cur) => ({ ...cur, ...patch })), []);

  // Latest values for listeners registered once.
  const latest = useRef({ st, t });
  latest.current = { st, t };

  // ---- where am I (start screen) ----
  const [manual, setManual] = useState(false);
  const manualFix = useRef<Fix | null>(null);
  /** Newest look-up wins: a slow GPS answer or an older rules answer never replaces a place the user has chosen since. */
  const hereSeq = useRef(0);
  const setManualPlace = useCallback(async (lat: number, lng: number) => {
    const fix = { lat, lng, accuracy: 5 };
    const my = ++hereSeq.current;
    manualFix.current = fix;
    setManual(true);
    setHereStatus("locating");
    try {
      const check = await checkLocation(lat, lng, 5);
      if (my !== hereSeq.current) return;
      setHere({ fix, check });
      setHereStatus("ok");
    } catch {
      if (my === hereSeq.current) setHereStatus("error");
    }
  }, []);

  const locateHere = useCallback(async (ask: boolean) => {
    const my = ++hereSeq.current;
    manualFix.current = null;
    setManual(false);
    setHereStatus("locating");
    try {
      // Show the map where the phone last was at once, and start fetching the city data there,
      // while the GPS gets a precise fix.
      const quick = await quickFix();
      if (my !== hereSeq.current) return;
      if (quick) {
        setMapPos({ lat: quick.lat, lng: quick.lng });
        if (quick.accuracy <= 60) checkLocation(quick.lat, quick.lng, quick.accuracy).catch(() => {});
      }
      const f = await waitFix(ask, (fx) => setSeek((cur) => (cur && cur.for === "park" ? cur : { for: "here", stage: "gps", fix: fx })), 10000);
      if (my !== hereSeq.current) return;
      if (f === "denied") return setHereStatus("denied");
      setMapPos({ lat: f.lat, lng: f.lng });
      setSeek((cur) => (cur && cur.for === "park" ? cur : { for: "here", stage: "rules", fix: f }));
      const check = await checkLocation(f.lat, f.lng, f.accuracy);
      if (my !== hereSeq.current) return;
      setHere({ fix: f, check });
      setHereStatus("ok");
    } catch {
      if (my === hereSeq.current) setHereStatus("error");
    } finally {
      setSeek((cur) => (cur?.for === "here" ? null : cur));
    }
  }, []);
  useEffect(() => {
    if (loaded) locateHere(false);
  }, [loaded, locateHere]);
  // Back from the phone's settings with location turned on: look again.
  const hereStatusRef = useRef(hereStatus);
  hereStatusRef.current = hereStatus;
  useEffect(() => {
    if (!loaded) return;
    const sub = RNAppState.addEventListener("change", (x) => { if (x === "active" && hereStatusRef.current !== "locating" && !manualFix.current && !latest.current.st.active) locateHere(false); });
    return () => sub.remove();
  }, [loaded, locateHere]);

  // The answer depends on what the user drives: re-check when the car or its permits change.
  const profile = userProfile(st);
  setVehicleProfile(profile);
  const profileKey = JSON.stringify(profile);
  const lastProfile = useRef(profileKey);
  useEffect(() => {
    if (lastProfile.current === profileKey) return;
    lastProfile.current = profileKey;
    const fix = here?.fix;
    if (!fix) return;
    checkLocation(fix.lat, fix.lng, fix.accuracy).then((check) => setHere({ fix, check })).catch(() => {});
  }, [profileKey, here?.fix]);

  // ---- "Jag har parkerat" ----
  // First a good GPS position (shown on the map), then the city's rules for it, then the answer.
  const seekRun = useRef(0);
  /** What to do once the car has been entered (car + plate are asked only when first needed). */
  const afterCar = useRef<(() => void) | null>(null);
  const iParkedRef = useRef<() => void>(() => {});
  const confirmRef = useRef<(minutes?: number, override?: { fix: Fix; check: CheckResult }) => Promise<void>>(async () => {});
  const parkWithCheckRef = useRef<(c: CheckResult, p?: { lat: number; lng: number }) => void>(() => {});
  const lookupRules = useCallback(async (f: Fix, run: number) => {
    setSeek({ for: "park", stage: "rules", fix: f });
    const check = await checkLocation(f.lat, f.lng, f.accuracy);
    if (seekRun.current !== run) return;
    setParkCheck({ fix: f, check });
    setHere({ fix: f, check });
    setHereStatus("ok");
  }, []);
  const iParked = useCallback(async () => {
    setError(null);
    setMessage(null);
    if (!latest.current.st.selectedPlate) {
      afterCar.current = () => iParkedRef.current();
      setOverlay("car");
      return;
    }
    const run = ++seekRun.current;
    setBusy(true);
    setParkCheck(null);
    setSeek({ for: "park", stage: "gps", fix: manualFix.current });
    setOverlay("zone");
    try {
      const f = manualFix.current ?? (await waitFix(true, (fx) => { if (seekRun.current === run) setSeek({ for: "park", stage: "gps", fix: fx }); }));
      if (seekRun.current !== run) return;
      if (f === "denied") throw new Error(t("err.location"));
      await lookupRules(f, run);
    } catch (e) {
      if (seekRun.current !== run) return;
      setOverlay(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (seekRun.current === run) {
        setSeek(null);
        setBusy(false);
      }
    }
  }, [t, lookupRules]);
  /** Tell the user at once when we have evidence that the car may not stand here. Never when rules are missing. */
  const warnIfBanned = useCallback((check: CheckResult) => {
    const a = check.assessment;
    if (!a || a.allowedNow || !a.blockers.length) return;
    const tt = latest.current.t;
    const lang0 = latest.current.st.lang ?? "sv";
    notifyNow(tt("warn.title"), tt("warn.body", { reason: a.blockers.map((b) => reasonText(lang0 as Lang, b)).join(". "), street: check.streetName ?? "" })).catch(() => {});
  }, []);
  /** The parking app opens at once; nothing below waits for GPS, rules or the network, and any failure is silent. */
  const startNow = useCallback(async () => {
    const st0 = latest.current.st;
    const tt = latest.current.t;
    const op = operatorOf(st0);
    const addr = hereRef.current?.check.streetName ?? recentExit(st0)?.street ?? "";
    if (addr) { Clipboard.setStringAsync(addr).catch(() => {}); setError(null); setMessage(tt("exit.toastCopied")); }
    if (!op) {
      // First time: no parking app chosen yet. Send the user to pick one (once) instead of doing nothing.
      setError(null); setMessage(tt("start.pickFirst"));
      setTab("account");
      return;
    }
    if (op) {
      openOperatorApp(op, null).catch(() => {});
      if (op.id === "other") { setError(null); setMessage(tt("other.manual", { app: op.name })); }
    }
    if (st0.active || !st0.selectedPlate) return;
    try {
      const known = hereRef.current;
      const f = manualFix.current ?? (known && hereStatus0.current === "ok" ? known.fix : await waitFix(true, undefined, 8000));
      if (f === "denied") return;
      const check = known && f === known.fix ? known.check : await checkLocation(f.lat, f.lng, f.accuracy);
      await confirmRef.current(undefined, { fix: f, check });
      warnIfBanned(check);
      if (check.sides && !check.problem) update({ sideAsk: { lat: f.lat, lng: f.lng, accuracy: f.accuracy, sides: check.sides } });
    } catch { /* the parking app is already open; WisePark just does not save this one */ }
  }, [update, warnIfBanned]);
  /** The city's data could not be fetched: same position, ask again. */
  const retryRules = useCallback(async () => {
    const f = parkCheckRef.current?.fix;
    if (!f) return iParked();
    const run = ++seekRun.current;
    setBusy(true);
    try {
      await lookupRules(f, run);
    } finally {
      if (seekRun.current === run) {
        setSeek(null);
        setBusy(false);
      }
    }
  }, [iParked, lookupRules]);
  /** Leave the "Jag har parkerat" view while it is still looking. */
  const cancelSeek = useCallback(() => {
    seekRun.current++;
    setSeek(null);
    setBusy(false);
    setOverlay(null);
  }, []);
  iParkedRef.current = iParked;
  const [pickReq, setPickReq] = useState(0);

  /** "Jag har parkerat här" after a sign photo: park with the sign's answer at the photo's place. */
  const parkWithCheck = useCallback(async (check: CheckResult, place?: { lat: number; lng: number }) => {
    setError(null);
    setMessage(null);
    if (!latest.current.st.selectedPlate) {
      afterCar.current = () => parkWithCheckRef.current(check, place);
      setOverlay("car");
      return;
    }
    let f = place ? { ...place, accuracy: 10 } : manualFix.current;
    if (!f) {
      const cur = await currentFix(true);
      if (cur === "denied") return setError(t("err.location"));
      f = cur;
    }
    setParkCheck({ fix: f, check });
    setOverlay("zone");
  }, [t]);
  parkWithCheckRef.current = parkWithCheck;

  // ---- start watching / paying ----
  const confirm = useCallback(async (minutes?: number, override?: { fix: Fix; check: CheckResult }) => {
    const pc = override ?? parkCheck;
    const plate = latest.current.st.selectedPlate;
    if (!pc || !plate) return;
    // No city data here (or no network): the parking still starts, just without rule-based reminders.
    const a = pc.check.assessment;
    const street = pc.check.streetName ?? "gatan";
    setBusy(true);
    try {
      const vehicleId = await ensureVehicle(plate);
      const res = await startParking({ ...pc.fix, licensePlate: plate, vehicleId, pay: false, idempotencyKey: uuid() });
      if (res.status !== "active") {
        setMessage(res.message);
        return;
      }
      const now = Date.now();
      const hm = (ms: number) => new Date(ms).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" });
      const ns = latest.current.st.notif;
      const warn = ns.soonMinutes;
      const plan = (a ? reminderPlan(a, street, warn) : []).filter((r) => (r.kind === "paid_starts" || r.kind === "max_duration" ? ns.soon : ns.move));
      const text = (r: (typeof plan)[number]) =>
        r.kind === "paid_starts"
          ? { title: t("rem.paidTitle"), body: t("rem.paidBody", { street, in: duration(lang, warn) }) }
          : { title: t("rem.moveTitle"), body: t("rem.moveBody", { reason: reasonText(lang, a?.deadlineReason ?? ""), time: hm(now + (a?.minutesUntilDeadline ?? 0) * 60_000), street }) };
      let deadlineAt = a && a.minutesUntilDeadline !== null ? now + a.minutesUntilDeadline * 60_000 : null;
      let deadlineReason = a?.deadlineReason ?? null;
      // A saved place with own cleaning times: warn right away and use the time as deadline when it comes first.
      const ownPlace = latest.current.st.places
        .filter((p) => p.rules?.length && distanceMeters({ lat: p.lat, lng: p.lng }, pc.fix) <= 50)
        .sort((x, y) => distanceMeters(x, pc.fix) - distanceMeters(y, pc.fix))[0];
      const ownBan = ownPlace?.rules ? nextPlaceBan(ownPlace.rules, now) : null;
      if (ownBan && (!deadlineAt || ownBan.start < deadlineAt || ownBan.now)) {
        deadlineAt = ownBan.now ? now : ownBan.start;
        deadlineReason = "Städning (din sparade tid)";
      }
      // Street cleaning: the evening before (20:00) and one hour before, instead of only 15 minutes before.
      const cleaning = deadlineAt && ns.move && !ownBan?.now && (ownBan || plan.some((r) => r.kind === "service_day") || /^Städning/.test(a?.deadlineReason ?? "")) ? cleaningReminderTimes(deadlineAt, now, { eveningMin: ns.cleanEveMin, beforeMin: ns.cleanBeforeMin, aheadMin: ns.cleanAheadMin }) : [];
      const reminders: { at: number; title: string; body: string; kind: "end" | "move" | "paid" }[] = plan
        .filter((r) => !(cleaning.length && r.kind === "service_day"))
        .map((r) => ({ at: now + r.inMinutes * 60_000, ...text(r), kind: r.kind === "paid_starts" ? "paid" : "move" }));
      for (const c of cleaning)
        reminders.push({
          at: c.at,
          title: c.kind === "hour" ? t("rem.cleanHourTitle") : c.kind === "ahead" ? t("rem.cleanAheadTitle") : t("rem.cleanEveTitle"),
          body: c.kind === "hour" ? t("rem.cleanHourBody", { street, time: hm(deadlineAt!) }) : t("rem.cleanEveBody", { street, when: whenText(lang, t, deadlineAt!, c.at), time: hm(deadlineAt!) }),
          kind: "move",
        });
      if (ownBan && ns.move) {
        const when = ownBan.now ? t("rem.ownNow", { time: hm(ownBan.end) }) : t("rem.ownSoon", { when: whenText(lang, t, ownBan.start, now), time: hm(ownBan.start) });
        reminders.push({ at: now + 3_000, title: t("rem.ownTitle"), body: `${ownPlace!.name}: ${when}`, kind: "move" });
      }
      // A chosen parking time: "Tiden går ut snart" before it ends (never past the rules' own deadline).
      let endAt: number | null = minutes && minutes > 0 ? now + minutes * 60_000 : null;
      if (endAt && deadlineAt && endAt > deadlineAt) endAt = deadlineAt;
      if (endAt && ns.soon && endAt - warn * 60_000 > now + 60_000)
        reminders.push({ at: endAt - warn * 60_000, title: t("rem.endTitle"), body: t("rem.endBody", { street, time: hm(endAt) }), kind: "end" });
      reminders.sort((x, y) => x.at - y.at);
      const reminderIds: string[] = [];
      // Always ask for notification permission here: without it the "ongoing parking" notice never shows either.
      const notifOk = await ensureNotificationPermission().catch(() => false);
      if (reminders.length && notifOk) {
        for (const r of reminders) {
          const id = await scheduleAt(r.at, r.title, r.body);
          if (id) reminderIds.push(id);
        }
      }
      // Never fail silently: tell the user when a wanted reminder could not be set.
      if (reminders.length && reminderIds.length < reminders.length) setTimeout(() => setMessage(t("rem.notSet")), 600);
      update({
        active: {
          sessionId: res.sessionId, partnerSessionId: res.partnerSessionId, status: res.status, paid: res.paid, startedAt: now,
          deadlineAt, endAt,
          deadlineReason, reminderIds,
          reminders,
          street, zoneCode: a?.zoneCode ?? null, parkedAt: { lat: pc.fix.lat, lng: pc.fix.lng }, watchSince: now, departed: false,
          ruleLines: ruleLines(a, lang), ruleWarn: a ? "city" : "none",
        },
        parkLog: addParkPoint(latest.current.st.parkLog, { lat: pc.fix.lat, lng: pc.fix.lng, at: now }),
      });
      setParkCheck(null);
      setOverlay(null);
      setTab("active");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [parkCheck, t, lang, update]);


  confirmRef.current = confirm;

  /** Move the chosen end time (never past the rules' deadline) and re-plan the "Tiden går ut snart" reminder. */
  const moveEnd = useCallback(async (wanted: number | null) => {
    const a = latest.current.st.active;
    if (!a) return;
    const now = Date.now();
    let endAt = wanted;
    if (endAt !== null && a.deadlineAt && endAt > a.deadlineAt) endAt = a.deadlineAt;
    const ns = latest.current.st.notif;
    const hm = (ms: number) => new Date(ms).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" });
    const keep = a.reminders.filter((r) => r.kind !== "end" && r.at > now);
    if (endAt !== null && ns.soon && endAt - ns.soonMinutes * 60_000 > now + 60_000)
      keep.push({ at: endAt - ns.soonMinutes * 60_000, title: t("rem.endTitle"), body: t("rem.endBody", { street: a.street, time: hm(endAt) }), kind: "end" });
    keep.sort((x, y) => x.at - y.at);
    await cancelReminders(a.reminderIds, a.sessionId).catch(() => {});
    const ids: string[] = [];
    if (keep.length && (await ensureNotificationPermission().catch(() => false)))
      for (const r of keep) { const id = await scheduleAt(r.at, r.title, r.body); if (id) ids.push(id); }
    setSt((cur) => (cur.active && cur.active.sessionId === a.sessionId ? { ...cur, active: { ...cur.active, endAt, reminders: keep, reminderIds: ids } } : cur));
  }, [lang, t]);

  /** Lengthen the chosen parking time. */
  const extend = useCallback(async (minutes: number) => {
    const a = latest.current.st.active;
    if (!a) return;
    const now = Date.now();
    await moveEnd(Math.max(a.endAt ?? now, now) + minutes * 60_000);
  }, [moveEnd]);

  /** Set the time from now (or none). */
  const setDuration = useCallback(async (minutes: number | null) => {
    await moveEnd(minutes && minutes > 0 ? Date.now() + minutes * 60_000 : null);
  }, [moveEnd]);

  const stop = useCallback(async () => {
    const a = latest.current.st.active;
    if (!a) return;
    setBusy(true);
    try {
      const r = await stopParking(a.sessionId, a.partnerSessionId);
      await cancelReminders(a.departureNoticeId ? [...a.reminderIds, a.departureNoticeId] : a.reminderIds, a.sessionId);
      clearAutoParked();
      setSt((cur) => ({ ...cur, active: null, lastExit: null }));
      // Ingen "Parkeringen avslutad"-remsa: det som hände syns i Historik, inte som kvarglömd rad på skärmen.
      void r;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [t]);

  // You drove off and the one "Har du stängt av parkeringen?" notice went out: WisePark's own parking ends by itself.
  useEffect(() => {
    if (!loaded || Platform.OS !== "android") return;
    const check = () => {
      dismissStopNotice();
      const a = latest.current.st.active;
      if (a && lastStopNotice() > a.startedAt + 60_000) void stop().then(() => update({ endedNotice: { street: a.street, at: Date.now() } }));
    };
    check();
    const sub = RNAppState.addEventListener("change", (x) => { if (x === "active") check(); });
    return () => sub.remove();
  }, [loaded, stop, update]);

  // The parking in the notification bar (Android): street and until when.
  const ongoing = useMemo(() => {
    const a = st.active;
    if (!a || a.departed) return null;
    const until = a.endAt ?? a.deadlineAt;
    const loc = lang === "sv" ? "sv-SE" : "en-GB";
    const sameDay = until !== null && new Date(until).toDateString() === new Date().toDateString();
    const time = until === null ? "" : new Date(until).toLocaleString(loc, sameDay ? { hour: "2-digit", minute: "2-digit" } : { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    return {
      title: t("ongoing.title", { street: a.street }),
      body: until === null ? t("ongoing.noLimit") : a.endAt ? t("ongoing.until", { time }) : t("ongoing.moveBy", { time }),
    };
  }, [st.active, lang, t]);
  const ongoingKey = JSON.stringify(ongoing);
  useEffect(() => {
    if (!loaded || Platform.OS === "web") return;
    if (ongoing) showOngoing(ongoing.title, ongoing.body);
    else hideOngoing();
  }, [ongoingKey, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  // "Du har klivit ur bilen / börjar åka" (Android): tell the native watcher whether a parking is active and the texts.
  const parkingActive = !!st.active && !st.active.departed;
  useEffect(() => {
    if (!loaded) return;
    syncDriveWatch({
      on: st.detectParking,
      parkingActive,
      exitDelaySec: st.notif.exitDelaySec ?? 60,
      exitGapMin: st.notif.exitGapMin ?? 5,
      reminderMin: st.notif.reminderMin ?? 15,
      texts: { parkTitle: t("drive.parkTitle"), parkBody: t("drive.parkBody"), stopTitle: t("drive.stopTitle"), stopBody: t("drive.stopBody"), reminderTitle: t("drive.parkTitle"), reminderBody: t("drive.reminderBody"), doneBtn: t("drive.doneBtn") },
    });
  }, [loaded, st.detectParking, parkingActive, st.notif.exitDelaySec, st.notif.exitGapMin, st.notif.reminderMin, t]);

  // Tapping the ongoing-parking notification opens the parking page.
  useEffect(() => {
    if (Platform.OS === "web") return;
    const resp = Notifications.addNotificationResponseReceivedListener((r) => {
      if (r.notification.request.content.data?.kind === "driveExit") {
        if (r.actionIdentifier === "done") {
          // "Jag har redan parkerat": remove the notice and cancel the reminder; no screen change.
          cancelDriveReminder();
          Notifications.dismissNotificationAsync(r.notification.request.identifier).catch(() => {});
          return;
        }
        setOverlay(null);
        if (r.actionIdentifier === "pay") {
          const op = operatorOf(latest.current.st);
          if (op) openOperatorApp(op, String(r.notification.request.content.data?.zone || "") || null);
          // Parking is started in the parking app, so start watching here too: otherwise "Glöm inte stoppa parkeringen" would never come.
          const spot = recentExit(latest.current.st);
          if (spot && !latest.current.st.active && latest.current.st.selectedPlate) {
            checkLocation(spot.lat, spot.lng, 15)
              .then((check) => (check.assessment?.allowedNow ? confirmRef.current(undefined, { fix: { lat: spot.lat, lng: spot.lng, accuracy: 15 }, check }) : undefined))
              .catch(() => {});
          }
        } else if (r.actionIdentifier === "sign") setTab("sign");
        else setTab("home");
      } else if (r.notification.request.content.data?.kind === "ongoing") {
        setOverlay(null);
        setTab(latest.current.st.active ? "active" : "home");
      } else if (!latest.current.st.active && recentExit(latest.current.st)) {
        // "Har du stängt av parkeringen?" after an automatic parking: the place card with "Öppna parkeringsapp".
        setOverlay(null);
        setTab("home");
      } else if (latest.current.st.active) {
        // Any other reminder ("Glöm inte stänga av parkeringen", "Snart slut") opens the parking page with its big button.
        setOverlay(null);
        setTab("active");
      }
    });
    return () => resp.remove();
  }, []);

  // ---- places ----
  const fixNow = useCallback(async () => {
    try {
      const f = await currentFix(true);
      if (f === "denied") {
        setError(t("err.location"));
        return null;
      }
      return f;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, [t]);
  const deleteAll = useCallback(async () => {
    try {
      await deleteAccount();
    } catch {
      setError(t("account.deleteFailed"));
      return;
    }
    const a = latest.current.st.active;
    if (a) await cancelReminders(a.reminderIds, a.sessionId).catch(() => {});
    await clearState();
    setSt({ ...initialState, lang });
    setMessage(t("account.deleted"));
  }, [lang, t]);

  const showTab = useCallback((x: Tab) => {
    setOverlay(null);
    if (x === tabNow.current && (x === "places" || x === "sign")) setTabKey((k) => k + 1);
    setTab((cur) => {
      if (x !== cur && !TOP_TABS.includes(x)) backTo.current[x] = cur;
      return x;
    });
  }, []);
  const back = useCallback(() => {
    setOverlay(null);
    setTab((cur) => backTo.current[cur] ?? DEFAULT_BACK[cur] ?? "home");
  }, []);

  // Android back button: overlays close, pages under a tab go back, the tabs go to the map.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (overlay === "zone" && seek?.for === "park") {
        cancelSeek();
        return true;
      }
      if (overlay) {
        setOverlay(null);
        return true;
      }
      if (tab !== "home") {
        if (TOP_TABS.includes(tab)) showTab("home");
        else back();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [overlay, parkCheck, tab, showTab, back, seek, cancelSeek]);

  const addSignPhoto = useCallback(async (uri: string): Promise<{ check: CheckResult | null; place?: { lat: number; lng: number } }> => {
    const a = latest.current.st.active;
    let pos: { lat: number; lng: number; accuracy: number } | undefined = a ? { ...a.parkedAt, accuracy: 10 } : manualFix.current ?? undefined;
    let street = a?.street;
    let check: CheckResult | null = null;
    try {
      if (!pos) {
        const f = await currentFix(false);
        if (f !== "denied") pos = f;
      }
      if (pos) {
        check = await checkLocation(pos.lat, pos.lng, pos.accuracy);
        street = street ?? check.streetName ?? undefined;
      }
    } catch {
      // photo is still saved without place
    }
    const id = newId();
    const kept = await keepPhoto(uri, id);
    const place = pos ? { lat: pos.lat, lng: pos.lng } : {};
    setSt((cur) => ({ ...cur, signPhotos: [{ id, uri: kept, at: Date.now(), ...place, street, sessionId: a?.sessionId }, ...cur.signPhotos].slice(0, 50) }));
    return { check, place: pos ? { lat: pos.lat, lng: pos.lng } : undefined };
  }, []);

  const ctl: Ctl = {
    st, busy, error, message, here, hereStatus, mapPos, parkCheck, signedIn, seek, retryRules, cancelSeek,
    pickReq, requestPick: () => { cancelSeek(); setTab("home"); setPickReq((n) => n + 1); },
    setManualPlace, manualPlace: manual,
    update, go: setOverlay, showTab, back, locateHere, iParked, startNow, warnIfBanned, confirm, extend, setDuration, stop, fixNow,
    deleteAll, addSignPhoto, parkWithCheck,
    clearMessages: () => { setError(null); setMessage(null); },
    toast: (text: string) => { setError(null); setMessage(text); },
  };

  useEffect(() => { setCrashScreen(overlay ?? tab); }, [overlay, tab]);

  const langValue = useMemo(() => ({ lang, t, setLang: (l: Lang) => setLangState(l) }), [lang, t]);

  if (!loaded || intro) return <Intro onSkip={loaded ? () => setIntro(false) : undefined} />;

  if (!st.onboarded)
    return (
      <LangContext.Provider value={langValue}>
        <SafeAreaProvider>
          <SafeAreaView style={s.root} edges={["top", "bottom"]}>
            <StatusBar style={dark ? "light" : "dark"} />
            <KeyboardAvoidingView key={dark ? "dark" : "light"} style={s.column} behavior={KB_BEHAVIOR}>
              <Onboarding ctl={ctl} onDone={() => { update({ onboarded: true }); locateHere(false); }} />
            </KeyboardAvoidingView>
          </SafeAreaView>
        </SafeAreaProvider>
      </LangContext.Provider>
    );

  const screen = overlay === "car" ? <CarGate ctl={ctl} onCancel={() => { afterCar.current = null; setOverlay(null); }} onDone={() => { setOverlay(null); const f = afterCar.current; afterCar.current = null; if (f) setTimeout(f, 0); }} />
    : overlay === "zone" ? <Zone ctl={ctl} />
    : overlay === "nearby" ? <Nearby ctl={ctl} />
    : (tab === "home" || tab === "active") && ctl.st.active ? <ExitScreen ctl={ctl} />
    : tab === "active" && !ctl.st.active && recentExit(ctl.st) ? <ExitScreen ctl={ctl} />
    : tab === "home" ? <Home ctl={ctl} />
    : tab === "sign" ? <Sign key={tabKey} ctl={ctl} />
    : tab === "places" ? <Places key={tabKey} ctl={ctl} />
    : tab === "active" ? <Active ctl={ctl} />
    : tab === "about" ? <About ctl={ctl} />
    : <Account ctl={ctl} />;

  return (
    <LangContext.Provider value={langValue}>
      <SafeAreaProvider>
        <SafeAreaView style={s.root} edges={["top", "bottom"]}>
          <StatusBar style={dark ? "light" : "dark"} />
          <View key={dark ? "dark" : "light"} style={s.column}>
            {/* Lyfter innehållet över tangentbordet (Android är edge-to-edge, så fönstret krymper inte av sig självt). */}
            <KeyboardAvoidingView style={{ flex: 1 }} behavior={KB_BEHAVIOR}>{screen}</KeyboardAvoidingView>
            {<TabBar ctl={ctl} current={groupOf(tab, overlay)} />}
            {(error || message) && (
              <Text style={[s.toast, error ? { backgroundColor: C.red } : null]} onPress={ctl.clearMessages}>
                {error ?? message}
              </Text>
            )}
            {busy && <ActivityIndicator style={s.busy} color={C.blue} />}
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </LangContext.Provider>
  );
}

/** The four bottom tabs (Karta, Min parkering, Kontrollera, Mina platser): no back arrow. */
const TOP_TABS: Tab[] = ["home", "active", "sign", "places"];
/** Back from a page when we don't know where it was opened from (e.g. a notification). */
const DEFAULT_BACK: Partial<Record<Tab, Tab>> = { about: "account", account: "home" };

const KB_BEHAVIOR = Platform.OS === "web" ? undefined : "padding";

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  column: { flex: 1, width: "100%", maxWidth: 520, alignSelf: "center" },
  toast: { position: "absolute", top: 70, left: 14, right: 14, zIndex: 60, padding: 12, borderRadius: 14, backgroundColor: C.ink, color: "#fff", fontSize: 15, overflow: "hidden" },
  busy: { position: "absolute", top: 14, alignSelf: "center" },
}));

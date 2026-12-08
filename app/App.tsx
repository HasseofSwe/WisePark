import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState as RNAppState, BackHandler, useColorScheme, KeyboardAvoidingView, Linking, Platform, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { FixWait, pruneHistory, addDays, boendeReminderPlan, getOperator, stockholmEpoch, stockholmNow, inStuddedSeason, isRedDay, reminderPlan, eveningBefore, stockholmDate, upcomingHolidays, type DepartureNotice, type Operator } from "../packages/core/src/index.ts";
import { BACKEND, checkLocation, setVehicleProfile, type CheckResult, ensureVehicle, startParking, stopParking } from "./src/api";
import { confirmedEmail, deleteAccount, ensureUser, handleAuthLink, hasUnsavedChanges, mergedState, pullAccount, pullIfSignedIn, pushAccount, syncKey } from "./src/account";
import { setupPwa } from "./src/web";
import { setCrashScreen } from "./src/crash";
import { hideOngoing, showOngoing } from "./src/ongoing";
import { openOperatorApp } from "./src/operator-link";
import { cancelReminders, ensureNotificationPermission, registerRemotePush, resetRemotePush, scheduleAt } from "./src/reminders";
import { notifyDeparture, onDepartureTapped, watchDeparture } from "./src/departure";
import { markDepartedHandled, syncBackground } from "./src/background";
import { LangContext, deviceLang, duration, reasonText, translate, type Key, type Lang } from "./src/i18n";
import { clearState, initialState, loadState, newId, saveState, userProfile, type AppState, type Place } from "./src/store";
import type { Ctl, Fix, Overlay } from "./src/ctl";
import { C, applyTheme, themed, type Tab } from "./src/ui/kit";
import { TabBar, groupOf } from "./src/ui/TabBar";
import { Check } from "./src/screens/Check";
import { Intro } from "./src/ui/Intro";
import { Notif } from "./src/screens/Notif";
import { Home } from "./src/screens/Home";
import { Zone } from "./src/screens/Zone";
import { Active } from "./src/screens/Active";
import { PDisc } from "./src/screens/PDisc";
import { Seasonal } from "./src/screens/Seasonal";
import { Places } from "./src/screens/Places";
import { Account } from "./src/screens/Account";
import { OperatorPicker } from "./src/screens/Operator";
import { Sign } from "./src/screens/Sign";
import { Onboarding } from "./src/screens/Onboarding";
import { keepPhoto } from "./src/photos";
import { historyEntry, historyStart } from "./src/history";
import { History } from "./src/screens/History";
import { About } from "./src/screens/About";
import { armCarPlace, readCarPlace, type CarPlace } from "./src/place-alerts";
import { banTimeText } from "./src/place-text";
import { watchStudded } from "./src/stud-voice";
import { PlaceAsk } from "./src/screens/Places";
import { checkSpacing } from "./src/spacing";
import { Spacing } from "./src/screens/Spacing";
import { Measure } from "./src/screens/Measure";
import { CarPhoto } from "./src/screens/CarPhoto";
import { Boende, dayLabel } from "./src/screens/Boende";
import type { HazardKind } from "../packages/core/src/index.ts";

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
  const [overlay, setOverlay] = useState<Overlay>(null);
  /** Where each page was opened from, for its back arrow (e.g. Notiser from Konto or from Mina platser). */
  const backTo = useRef<Partial<Record<Tab, Tab>>>({});
  // The brand screen is shown on the very first start only; after that the map comes straight away.
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    if (!loaded) return;
    if (st.onboarded) return setIntro(false);
    const id = setTimeout(() => setIntro(false), 1400);
    return () => clearTimeout(id);
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [here, setHere] = useState<Ctl["here"]>(null);
  const [hereStatus, setHereStatus] = useState<Ctl["hereStatus"]>("idle");
  const [seek, setSeek] = useState<Ctl["seek"]>(null);
  /** Where to show the map before the rules are in (last known position). */
  const [mapPos, setMapPos] = useState<Ctl["mapPos"]>(null);
  const [parkCheck, setParkCheck] = useState<Ctl["parkCheck"]>(null);
  const parkCheckRef = useRef<Ctl["parkCheck"]>(null);
  parkCheckRef.current = parkCheck;
  const [bgRunning, setBgRunning] = useState(false);
  const [spacing, setSpacing] = useState<Ctl["spacing"]>({ status: "idle", check: null });
  const [measureKind, setMeasureKind] = useState<HazardKind>("crossing");
  const spacingFor = useRef("");
  /** Distance to crossings etc. Runs beside the rule check, never blocks it. */
  const runSpacing = useCallback(async (lat: number, lng: number, force = false) => {
    const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    if (!force && spacingFor.current === key) return;
    spacingFor.current = key;
    setSpacing({ status: "checking", check: null });
    try {
      const check = await checkSpacing(lat, lng);
      if (spacingFor.current === key) setSpacing({ status: "done", check });
    } catch {
      if (spacingFor.current === key) setSpacing({ status: "error", check: null });
    }
  }, []);
  /** After picking an operator from the zone screen, continue to pay. */
  const payAfterPick = useRef(false);

  const t = useCallback((k: Key, v?: Record<string, string | number>) => translate(lang, k, v), [lang]);
  const operator = getOperator(st.operatorId);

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
  const setActive = useCallback((fn: (a: AppState["active"]) => AppState["active"]) => setSt((cur) => ({ ...cur, active: fn(cur.active) })), []);

  // Latest values for listeners registered once.
  const latest = useRef({ st, operator, t, carPlaceId: null as string | null });
  latest.current = { st, operator, t, carPlaceId: latest.current.carPlaceId };

  const notice = useCallback((street: string, op: Operator | null): DepartureNotice => ({
    title: t("active.departedTitle"),
    body: t("active.departedBody", { street }),
    actionLabel: op ? t("push.stopIn", { app: op.name }) : t("push.openApp"),
  }), [t]);

  // ---- where am I (start screen) ----
  const [manual, setManual] = useState(false);
  const manualFix = useRef<Fix | null>(null);
  const setManualPlace = useCallback(async (lat: number, lng: number) => {
    const fix = { lat, lng, accuracy: 5 };
    manualFix.current = fix;
    setManual(true);
    setHereStatus("locating");
    try {
      setHere({ fix, check: await checkLocation(lat, lng, 5) });
      setHereStatus("ok");
    } catch {
      setHereStatus("error");
    }
  }, []);

  const locateHere = useCallback(async (ask: boolean) => {
    manualFix.current = null;
    setManual(false);
    setHereStatus("locating");
    try {
      // Show the map where the phone last was at once, and start fetching the city data there,
      // while the GPS gets a precise fix.
      const quick = await quickFix();
      if (quick) {
        setMapPos({ lat: quick.lat, lng: quick.lng });
        if (quick.accuracy <= 60) checkLocation(quick.lat, quick.lng, quick.accuracy).catch(() => {});
      }
      const f = await waitFix(ask, (fx) => setSeek((cur) => (cur && cur.for === "park" ? cur : { for: "here", stage: "gps", fix: fx })), 10000);
      if (f === "denied") return setHereStatus("denied");
      setMapPos({ lat: f.lat, lng: f.lng });
      setSeek((cur) => (cur && cur.for === "park" ? cur : { for: "here", stage: "rules", fix: f }));
      setHere({ fix: f, check: await checkLocation(f.lat, f.lng, f.accuracy) });
      setHereStatus("ok");
    } catch {
      setHereStatus("error");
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
    const sub = RNAppState.addEventListener("change", (x) => { if (x === "active" && hereStatusRef.current === "denied") locateHere(false); });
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
  const lookupRules = useCallback(async (f: Fix, run: number) => {
    setSeek({ for: "park", stage: "rules", fix: f });
    runSpacing(f.lat, f.lng);
    const check = await checkLocation(f.lat, f.lng, f.accuracy);
    if (seekRun.current !== run) return;
    setParkCheck({ fix: f, check });
    setHere({ fix: f, check });
    setHereStatus("ok");
  }, [runSpacing]);
  const iParked = useCallback(async () => {
    setError(null);
    setMessage(null);
    if (!latest.current.st.selectedPlate) {
      setError(t("err.needCar"));
      setOverlay(null);
      setTab("account");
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
  const [pickReq, setPickReq] = useState(0);
  const [extendReq, setExtendReq] = useState(0);

  // During parking: keep the distance check for where the car stands (also after a restart).
  useEffect(() => {
    const p = st.active?.parkedAt;
    if (loaded && p) runSpacing(p.lat, p.lng);
  }, [loaded, st.active?.parkedAt?.lat, st.active?.parkedAt?.lng, runSpacing]); // eslint-disable-line react-hooks/exhaustive-deps

  const recheckSpacing = useCallback(async () => {
    const p = latest.current.st.active?.parkedAt ?? parkCheckRef.current?.fix ?? manualFix.current ?? null;
    if (p) return runSpacing(p.lat, p.lng, true);
    const f = await currentFix(true).catch(() => "denied" as const);
    if (f === "denied") return setSpacing({ status: "error", check: null });
    await runSpacing(f.lat, f.lng, true);
  }, [runSpacing]);

  /** "Jag har parkerat här" after a sign photo: park with the sign's answer at the photo's place. */
  const parkWithCheck = useCallback(async (check: CheckResult, place?: { lat: number; lng: number }) => {
    setError(null);
    setMessage(null);
    if (!latest.current.st.selectedPlate) {
      setError(t("err.needCar"));
      setOverlay(null);
      setTab("account");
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

  const openOperator = useCallback(async (zone: string | null, op: Operator | null = latest.current.operator) => {
    if (!op) return setOverlay("operator");
    try {
      await openOperatorApp(op, zone);
    } catch {
      setError(t("err.openApp", { app: op.name }));
    }
  }, [t]);

  const endText = useCallback((street: string, endAt: number) => ({
    title: t("rem.endTitle"),
    body: t("rem.endBody", { street, time: new Date(endAt).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" }) }),
  }), [t, lang]);

  // ---- start watching / paying ----
  const confirm = useCallback(async ({ pay, openOperator: andOpen, minutes = null, paidIn = null }: { pay: boolean; openOperator: boolean; minutes?: number | null; paidIn?: string | null }) => {
    const pc = parkCheck;
    const plate = latest.current.st.selectedPlate;
    if (!pc?.check.assessment || !plate) return;
    const a = pc.check.assessment;
    const street = pc.check.streetName ?? "gatan";
    // Browsers only allow opening a new tab directly in the tap, so open first.
    const opening = andOpen && Platform.OS === "web" ? openOperator(a.zoneCode) : null;
    setBusy(true);
    try {
      const vehicleId = await ensureVehicle(plate);
      const res = await startParking({ ...pc.fix, licensePlate: plate, vehicleId, pay: pay && Platform.OS !== "web", idempotencyKey: uuid() });
      if (res.status !== "active") {
        setMessage(res.message);
        return;
      }
      const now = Date.now();
      const hm = (ms: number) => new Date(ms).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" });
      const ns = latest.current.st.notif;
      const warn = ns.soonMinutes;
      const plan = reminderPlan(a, street, warn).filter((r) =>
        r.kind === "paid_starts" || r.kind === "max_duration" ? ns.soon : ns.move);
      const text = (r: (typeof plan)[number]) =>
        r.kind === "paid_starts"
          ? { title: t("rem.paidTitle"), body: t("rem.paidBody", { street, in: duration(lang, warn) }) }
          : { title: t("rem.moveTitle"), body: t("rem.moveBody", { reason: reasonText(lang, a.deadlineReason ?? ""), time: hm(now + (a.minutesUntilDeadline ?? 0) * 60_000), street }) };
      const deadlineAt = a.minutesUntilDeadline !== null ? now + a.minutesUntilDeadline * 60_000 : null;
      const endAt = minutes !== null && (deadlineAt === null || now + minutes * 60_000 < deadlineAt) ? now + minutes * 60_000 : null;
      const reminders: { at: number; title: string; body: string; kind: "end" | "move" | "paid" | "evening" }[] = plan.map((r) => ({ at: now + r.inMinutes * 60_000, ...text(r), kind: r.kind === "paid_starts" ? "paid" : "move" }));
      if (endAt && ns.soon) reminders.push({ at: endAt - warn * 60_000, ...endText(street, endAt), kind: "end" });
      // A ban at night: also remind the evening before, 20:00, so the car is moved before bedtime.
      const evening = deadlineAt && ns.move ? eveningBefore(deadlineAt, now, 20, warn) : null;
      if (evening) reminders.push({ at: evening, title: t("rem.eveningTitle"), body: t("rem.eveningBody", { reason: reasonText(lang, a.deadlineReason ?? ""), time: hm(deadlineAt!), street }), kind: "evening" });
      reminders.sort((x, y) => x.at - y.at);
      const reminderIds: string[] = [];
      if (reminders.length && (await ensureNotificationPermission())) {
        for (const r of reminders) {
          const id = await scheduleAt(r.at, r.title, r.body);
          if (id) reminderIds.push(id);
        }
      }
      update({
        active: {
          sessionId: res.sessionId, partnerSessionId: res.partnerSessionId, status: res.status, paid: res.paid, startedAt: now,
          deadlineAt, endAt,
          deadlineReason: a.deadlineReason, reminderIds,
          reminders,
          street, zoneCode: a.zoneCode, parkedAt: { lat: pc.fix.lat, lng: pc.fix.lng }, watchSince: now, departed: false,
          paidSaid: paidIn,
          ...historyStart(pc, plate, andOpen || paidIn ? latest.current.operator?.id ?? null : null, lang, t, now, userProfile(latest.current.st).boende),
        },
      });
      setParkCheck(null);
      setOverlay(null);
      // Back to the map, which now shows the parking (the assistant's "Vi bevakar din bil").
      setTab("home");
      setMessage(t("park.watchingNow"));
      if (andOpen && Platform.OS !== "web") await openOperator(a.zoneCode);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      await opening;
    }
  }, [parkCheck, openOperator, t, lang, update, endText]);


  // ---- förläng ----
  const extend = useCallback(async (minutes: number, openApp: boolean) => {
    const a = latest.current.st.active;
    if (!a) return;
    if (openApp) await openOperator(a.zoneCode);
    const now = Date.now();
    const base = Math.max(now, a.endAt ?? a.deadlineAt ?? now);
    let endAt: number | null = base + minutes * 60_000;
    if (a.deadlineAt !== null && endAt >= a.deadlineAt) endAt = null;
    const ns = latest.current.st.notif;
    await cancelReminders(a.reminderIds, a.sessionId).catch(() => {});
    const reminders = a.reminders.filter((r) => r.kind !== "end" && r.at > now);
    if (endAt && ns.soon) reminders.push({ at: endAt - ns.soonMinutes * 60_000, ...endText(a.street, endAt), kind: "end" });
    reminders.sort((x, y) => x.at - y.at);
    const ids: string[] = [];
    if (await ensureNotificationPermission()) for (const r of reminders) {
      if (r.at <= now) continue;
      const id = await scheduleAt(r.at, r.title, r.body);
      if (id) ids.push(id);
    }
    setActive((cur) => (cur ? { ...cur, endAt, reminders, reminderIds: ids } : cur));
    const until = endAt ?? a.deadlineAt;
    if (until) setMessage(t("extend.done", { time: new Date(until).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" }) }));
  }, [openOperator, endText, setActive, t, lang]);

  const stop = useCallback(async () => {
    const a = latest.current.st.active;
    if (!a) return;
    setBusy(true);
    try {
      const r = await stopParking(a.sessionId, a.partnerSessionId);
      await cancelReminders(a.departureNoticeId ? [...a.reminderIds, a.departureNoticeId] : a.reminderIds, a.sessionId);
      setSt((cur) => ({ ...cur, active: null, history: pruneHistory([historyEntry(a, Date.now(), r.totalSek, cur.signPhotos), ...cur.history], Date.now()) }));
      setMessage(r.totalSek !== undefined ? t("active.endedCost", { cost: r.totalSek.toFixed(2) }) : t("active.ended"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [t]);

  const pickOperator = useCallback((op: Operator) => {
    update({ operatorId: op.id });
    setOverlay(parkCheck ? "zone" : null);
    if (payAfterPick.current) payAfterPick.current = false;
  }, [parkCheck, update]);

  // ---- "Du har åkt" ----
  const simulateDeparture = useCallback(async () => {
    const a = latest.current.st.active;
    if (!a) return;
    const id = (await ensureNotificationPermission()) ? await notifyDeparture(notice(a.street, latest.current.operator), 10) : null;
    await markDepartedHandled();
    setActive((cur) => (cur ? { ...cur, departed: true, departureNoticeId: id } : cur));
    if (Platform.OS !== "web") setMessage(id ? t("active.simulated") : t("active.notifOff"));
  }, [notice, setActive, t]);

  const stillParked = useCallback(() => {
    setActive((cur) => (cur ? { ...cur, departed: false, departureNoticeId: null, watchSince: Date.now() } : cur));
    setMessage(null);
  }, [setActive]);

  // Background task (installed app): keep its config in sync.
  const placeHours = useMemo(() => [st.notif.place24 && 24, st.notif.place12 && 12, st.notif.place2 && 2].filter((h): h is number => !!h), [st.notif.place24, st.notif.place12, st.notif.place2]);
  const studVoiceOn = st.studded && st.studVoice && inStuddedSeason(stockholmDate(new Date()));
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
  const bgKey = JSON.stringify([st.active?.startedAt, st.active?.departed, st.active?.street, st.detectParking, st.places, lang, st.operatorId, st.notif.parked, st.notif.departure, placeHours, studVoiceOn, ongoing]);
  useEffect(() => {
    if (!loaded || Platform.OS === "web") return;
    const a = st.active;
    const n = a ? notice(a.street, operator) : null;
    syncBackground({
      parking: a && !a.departed && n && st.notif.departure ? { parkedAt: a.parkedAt, since: a.watchSince, title: n.title, body: n.body, actionLabel: n.actionLabel } : null,
      detect: { enabled: st.detectParking && st.notif.parked, title: t("push.parkedTitle"), body: t("push.parkedBody") },
      places: st.places.map((p) => ({ ...p, auto: p.auto && st.notif.parked, title: t("push.placeTitle", { place: p.name }), body: t("push.placeBody") })),
      lang,
      placeHours,
      studVoice: studVoiceOn,
      ongoing,
    }).then((running) => {
      setBgRunning(running);
      // The background service shows the parking itself; otherwise post our own.
      if (ongoing && !running) showOngoing(ongoing.title, ongoing.body);
      else hideOngoing();
    }, () => setBgRunning(false));
  }, [bgKey, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Foreground fallback (Expo Go / web): watch while the app is open.
  useEffect(() => {
    const a = st.active;
    if (!a || a.departed || bgRunning || !st.notif.departure) return;
    let cancelled = false;
    let stopWatching = () => {};
    watchDeparture(a.parkedAt, a.watchSince, async () => {
      if (cancelled) return;
      const cur = latest.current.st.active;
      const id = await notifyDeparture(notice(cur?.street ?? "", latest.current.operator)).catch(() => null);
      setActive((x) => (x ? { ...x, departed: true, departureNoticeId: id } : x));
      setTab("active");
    }).then((s) => (cancelled ? s() : (stopWatching = s)));
    return () => {
      cancelled = true;
      stopWatching();
    };
  }, [st.active?.sessionId, st.active?.departed, st.active?.watchSince, bgRunning, st.notif.departure]); // eslint-disable-line react-hooks/exhaustive-deps

  // Studded tyres: speak the warning while the app is open (when there is no background task).
  useEffect(() => {
    if (!loaded || !studVoiceOn || bgRunning) return;
    let stop = () => {};
    let cancelled = false;
    watchStudded(lang).then((s) => (cancelled ? s() : (stop = s)));
    return () => {
      cancelled = true;
      stop();
    };
  }, [loaded, studVoiceOn, bgRunning, lang]);

  // ---- Mina platser: where the car stands, reminders before the ban there ----
  const [carPlace, setCarPlace] = useState<CarPlace>({ placeId: null, banStart: null, banEnd: null, ids: [] });
  const [askPlaces, setAskPlaces] = useState<[string, string] | null>(null);
  latest.current.carPlaceId = carPlace.placeId;
  useEffect(() => {
    if (!loaded) return;
    readCarPlace().then(setCarPlace);
    const sub = RNAppState.addEventListener("change", (x) => { if (x === "active") readCarPlace().then(setCarPlace); });
    return () => sub.remove();
  }, [loaded]);
  const setCarAt = useCallback(async (placeId: string | null, given?: Place) => {
    const place = given ?? (placeId ? latest.current.st.places.find((p) => p.id === placeId) ?? null : null);
    if (place && placeHours.length && Platform.OS !== "web") await ensureNotificationPermission();
    const r = await armCarPlace(place, placeHours, lang);
    setCarPlace(r);
    if (place && r.banStart) setMessage(t("pl.armed", { place: place.name, time: banTimeText(lang, r.banStart) }));
  }, [placeHours, lang, t]);
  // Rules or reminder settings changed for the place the car stands at: plan again.
  const carRulesKey = JSON.stringify([carPlace.placeId, st.places.find((p) => p.id === carPlace.placeId)?.rules, placeHours]);
  const armedKey = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded || !carPlace.placeId) return;
    if (armedKey.current === null) { armedKey.current = carRulesKey; return; }
    if (armedKey.current === carRulesKey) return;
    armedKey.current = carRulesKey;
    const place = latest.current.st.places.find((p) => p.id === carPlace.placeId) ?? null;
    armCarPlace(place, placeHours, lang).then(setCarPlace);
  }, [carRulesKey, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pushes: departure → open parking app; "Har du parkerat?" / saved place → check rules.
  useEffect(() => {
    if (Platform.OS === "web") return;
    const off = onDepartureTapped(() => {
      setActive((x) => (x ? { ...x, departed: true } : x));
      setTab("active");
      openOperator(latest.current.st.active?.zoneCode ?? null);
    });
    const recv = Notifications.addNotificationReceivedListener((n) => {
      if (n.request.content.data?.kind === "departure") {
        setActive((x) => (x ? { ...x, departed: true } : x));
        setTab("active");
      }
    });
    const resp = Notifications.addNotificationResponseReceivedListener((r) => {
      const kind = r.notification.request.content.data?.kind;
      if (kind === "parked" || kind === "place") {
        setTab("home");
        iParked();
      } else if (kind === "place-ask") {
        const d = r.notification.request.content.data as { a?: string; b?: string };
        if (d.a && d.b) setAskPlaces([d.a, d.b]);
        setOverlay(null);
        setTab("places");
      } else if (kind === "ongoing") {
        setOverlay(null);
        setTab(latest.current.st.active ? "active" : "home");
      } else if (kind === "boende") {
        setTab("home");
        setOverlay("boende");
      } else if (kind === "place-armed" || kind === "place-reminder") {
        readCarPlace().then(setCarPlace);
        setOverlay(null);
        setTab("places");
      }
    });
    return () => {
      off();
      recv.remove();
      resp.remove();
    };
  }, [iParked, openOperator, setActive]);

  // Seasonal: a push the evening before the next holiday (red times apply tomorrow).
  useEffect(() => {
    if (!loaded || Platform.OS === "web") return;
    let cancelled = false;
    (async () => {
      const prev = latest.current.st.seasonalNoticeId;
      if (prev) await cancelReminders([prev], "seasonal").catch(() => {});
      let id: string | null = null;
      if (st.notif.seasonal) {
        const today = stockholmDate(new Date());
        const next = upcomingHolidays(today, 30).find((h) => !isRedDay(addDays(h.date, -1)));
        if (next) {
          const eve = addDays(next.date, -1);
          const at = new Date(eve.y, eve.m - 1, eve.d, 18, 0).getTime();
          const name = lang === "sv" ? next.sv : next.en;
          if (at > Date.now()) id = await scheduleAt(at, t("rem.holidayTitle", { name }), t("rem.holidayBody"));
        }
      }
      if (!cancelled) update({ seasonalNoticeId: id });
    })();
    return () => { cancelled = true; };
  }, [loaded, st.notif.seasonal, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  // Boendeparkering: reminders before each car's paid period runs out.
  // Re-planned only when a period, the area or the settings change.
  const boendeKey = JSON.stringify([
    st.cars.filter((c) => c.boende != null && c.boendePeriod).map((c) => [c.plate, c.boende, c.boendePeriod]),
    st.notif.boende3, st.notif.boende1, st.notif.boende0, lang,
  ]);
  useEffect(() => {
    if (!loaded || Platform.OS === "web" || latest.current.st.boendeKey === boendeKey) return;
    let cancelled = false;
    (async () => {
      const prev = latest.current.st.boendeNoticeIds ?? [];
      if (prev.length) await cancelReminders(prev, "boende").catch(() => {});
      const ids: string[] = [];
      const n = latest.current.st.notif;
      const now = stockholmNow(new Date());
      for (const c of latest.current.st.cars) {
        if (c.boende == null || !c.boendePeriod?.to) continue;
        for (const r of boendeReminderPlan(c.boendePeriod, { d3: n.boende3, d1: n.boende1, d0: n.boende0 }, now)) {
          const title = t(r.kind === "d3" ? "boende.remTitle3" : r.kind === "d1" ? "boende.remTitle1" : "boende.remTitle0");
          const body = t("boende.remBody", { plate: c.plate.replace(/^([A-Z]{3})(.+)$/, "$1 $2"), area: c.boende || "", date: dayLabel(c.boendePeriod.to, lang) });
          const id = await scheduleAt(stockholmEpoch(r.date, r.hour * 60), title, body, { kind: "boende" }).catch(() => null);
          if (id) ids.push(id);
        }
      }
      if (!cancelled) update({ boendeNoticeIds: ids, boendeKey });
    })();
    return () => { cancelled = true; };
  }, [loaded, boendeKey]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const savePlace = useCallback((p: Place) => {
    setSt((cur) => ({ ...cur, places: cur.places.some((x) => x.id === p.id) ? cur.places.map((x) => (x.id === p.id ? p : x)) : [...cur.places, p] }));
  }, []);

  const setPlace = useCallback((id: string, patch: Partial<Place> | null) => {
    if (patch === null && latest.current.carPlaceId === id) armCarPlace(null, [], lang).then(setCarPlace);
    setSt((cur) => ({ ...cur, places: patch === null ? cur.places.filter((p) => p.id !== id) : cur.places.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  }, [lang]);

  const startPDisc = useCallback(async (leaveBy: number, remindAt: number) => {
    const hm = new Date(leaveBy).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" });
    if (latest.current.st.notif.pdisc && (await ensureNotificationPermission())) await scheduleAt(remindAt, t("rem.pdiscTitle"), t("rem.pdiscBody", { time: hm }));
    setMessage(t("pdisc.started", { time: new Date(remindAt).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" }) }));
    setOverlay(null);
  }, [lang, t]);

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

  // Tapping the tab you are on brings that tab back to its first page (e.g. closes the place editor).
  const [tabReset, setTabReset] = useState(0);
  const showTab = useCallback((x: Tab) => {
    setOverlay(null);
    setTab((cur) => {
      if (x === cur && x !== "home") setTabReset((n) => n + 1);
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
        setOverlay(parkCheck && overlay === "operator" ? "zone" : overlay === "measure" || overlay === "carphoto" ? "spacing" : null);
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
    st, operator, busy, error, message, here, hereStatus, mapPos, parkCheck, bgRunning, signedIn, seek, retryRules, cancelSeek,
    pickReq, requestPick: () => { cancelSeek(); setTab("home"); setPickReq((n) => n + 1); },
    extendReq, requestExtend: () => { setOverlay(null); setTab("active"); setExtendReq((n) => n + 1); },
    spacing, recheckSpacing, measureKind, setMeasureKind,
    extend, setManualPlace, manualPlace: manual,
    update, go: setOverlay, showTab, back, locateHere, iParked, confirm, stop, openOperator: (z) => openOperator(z), pickOperator,
    simulateDeparture, stillParked, fixNow, savePlace, setPlace, carPlace, setCarAt, placeHours,
    askPlaces, answerAsk: async (id) => { setAskPlaces(null); await setCarAt(id); }, startPDisc, deleteAll, addSignPhoto, parkWithCheck,
    clearMessages: () => { setError(null); setMessage(null); },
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

  const screen = overlay === "zone" ? <Zone ctl={ctl} />
    : overlay === "pdisc" ? <PDisc ctl={ctl} />
    : overlay === "season" ? <Seasonal ctl={ctl} />
    : overlay === "operator" ? <OperatorPicker ctl={ctl} />
    : overlay === "spacing" ? <Spacing ctl={ctl} />
    : overlay === "measure" ? <Measure ctl={ctl} />
    : overlay === "carphoto" ? <CarPhoto ctl={ctl} />
    : overlay === "boende" ? <Boende ctl={ctl} />
    : tab === "home" ? <Home ctl={ctl} />
    : tab === "check" ? <Check ctl={ctl} />
    : tab === "sign" ? <Sign ctl={ctl} />
    : tab === "active" ? <Active ctl={ctl} />
    : tab === "places" ? <Places ctl={ctl} />
    : tab === "notif" ? <Notif ctl={ctl} />
    : tab === "history" ? <History ctl={ctl} />
    : tab === "about" ? <About ctl={ctl} />
    : <Account ctl={ctl} />;

  return (
    <LangContext.Provider value={langValue}>
      <SafeAreaProvider>
        <SafeAreaView style={s.root} edges={["top", "bottom"]}>
          <StatusBar style={dark ? "light" : "dark"} />
          <View key={dark ? "dark" : "light"} style={s.column}>
            {/* Lyfter innehållet över tangentbordet (Android är edge-to-edge, så fönstret krymper inte av sig självt). */}
            <KeyboardAvoidingView style={{ flex: 1 }} behavior={KB_BEHAVIOR}><Fragment key={overlay ? "o" : `t${tabReset}`}>{screen}</Fragment></KeyboardAvoidingView>
            {overlay !== "measure" && <TabBar ctl={ctl} current={groupOf(tab, overlay)} />}
            {(error || message) && (
              <Text style={[s.toast, error ? { backgroundColor: C.red } : null]} onPress={ctl.clearMessages}>
                {error ?? message}
              </Text>
            )}
            {busy && <ActivityIndicator style={s.busy} color={C.blue} />}
            {askPlaces && <PlaceAsk ctl={ctl} />}
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </LangContext.Provider>
  );
}

/** The four bottom tabs (Karta, Min parkering, Kontrollera, Mina platser): no back arrow. */
const TOP_TABS: Tab[] = ["home", "active", "check", "places"];
/** Back from a page when we don't know where it was opened from (e.g. a notification). */
const DEFAULT_BACK: Partial<Record<Tab, Tab>> = { sign: "check", history: "active", about: "account", notif: "account", account: "home" };

const KB_BEHAVIOR = Platform.OS === "web" ? undefined : "padding";

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  column: { flex: 1, width: "100%", maxWidth: 520, alignSelf: "center" },
  toast: { position: "absolute", top: 70, left: 14, right: 14, zIndex: 60, padding: 12, borderRadius: 14, backgroundColor: C.ink, color: "#fff", fontSize: 15, overflow: "hidden" },
  busy: { position: "absolute", top: 14, alignSelf: "center" },
}));

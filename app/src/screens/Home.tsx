import { useEffect, useMemo, useRef, useState } from "react";
import { EXTRAS } from "../extras";
import { ActivityIndicator, Animated, PanResponder, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Path, Text as SvgText } from "react-native-svg";
import { answerFor, permitNote, whenText } from "../answer";
import { currentCar, recentExit, userProfile } from "../store";
import { vehicleSummary } from "../ui/VehicleForm";
import { reasonText, useT } from "../i18n";
import type { Ctl } from "../ctl";
import { AppHeader } from "../ui/AppHeader";
import { operatorOf } from "../operator-link";
import { AnswerBox, Btn, C, Chip, LinkBtn, Icon, RoundBtn, T, themed, isDark } from "../ui/kit";
import { BanWarning } from "../ui/BanWarning";
import { distanceMeters, nextPlaceBan } from "../../../packages/core/src/index.ts";
import { AddressSearch } from "../ui/AddressSearch";
import * as Location from "expo-location";
import { BACKEND } from "../api";
import { openAppSettings, openDirections } from "../about";

/** The last "choose on the map" request the start screen has opened. */
let pickHandled = 0;
/** The pull-up hint bounces until the user has opened the panel once. */
let unfoldedOnce = false;

const STOCKHOLM = { lat: 59.3326, lng: 18.0649 };

/** The yellow P pin, standing on the map centre while picking a place. */
function CenterPin() {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
      <Svg width={44} height={56} viewBox="116 74 280 400" style={{ marginTop: -56 }}>
        <Path d="M256 462 C226 400 126 330 126 214 A130 130 0 0 1 386 214 C386 330 286 400 256 462Z" fill={C.yellow} stroke={C.ink} strokeWidth={10} />
        <Circle cx={256} cy={214} r={84} fill={C.ink} />
        <SvgText x={256} y={250} textAnchor="middle" fontWeight="900" fontSize={112} fill={C.yellow}>P</SvgText>
      </Svg>
    </View>
  );
}
import { ColorKey } from "../ui/kit";
import { addressAt } from "../address-api";
import { Map, type MapZoom } from "../ui/Map";
import { DriveBanner } from "../ui/DriveCard";
import type { MapPoint } from "../ui/map-html";

/** Start screen: the map fills the screen, one panel at the bottom, one yellow button. */
export function Home({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const [picking, setPicking] = useState(false);
  /** Height of the bottom panel: the map and its centre pin live only in the part above it. */
  const [sheetH, setSheetH] = useState(0);
  /** The colour-key text opens over the map corner, so the "nearest parking" button steps aside while it is open. */
  const [keyOpen, setKeyOpen] = useState(false);
  const zoomRef = useRef<MapZoom>(null);
  /** Search field focused or suggestions open: the keyboard and list cover the map, so the zoom buttons step aside. */
  const [searching, setSearching] = useState(false);
  /** The bottom panel can be folded down so the map is visible; only "Jag har parkerat" stays. */
  const { height: winH, width: winW } = useWindowDimensions();
  /** Slim app: the address search is hidden behind "Fel plats? Välj själv". */
  const [showSearch, setShowSearch] = useState(false);
  const [foldedPref, setFolded] = useState<boolean | null>(null);
  /** The panel starts folded on every screen so as much map as possible shows; the answer stays as one line above the button. */
  // Slim app: the panel is never pulled up (there is nothing more in it).
  const folded = !EXTRAS || (foldedPref ?? true);
  const bounce = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!folded || unfoldedOnce) { bounce.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(bounce, { toValue: -5, duration: 450, useNativeDriver: Platform.OS !== "web" }),
      Animated.timing(bounce, { toValue: 0, duration: 450, useNativeDriver: Platform.OS !== "web" }),
      Animated.delay(1200),
    ]));
    loop.start();
    return () => loop.stop();
  }, [folded, bounce]);
  /** Dragging the handle up opens the panel, down folds it. */
  const foldRef = useRef(folded);
  foldRef.current = folded;
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderRelease: (_e, g) => {
      if (g.dy < -24 && foldRef.current) { unfoldedOnce = true; setFolded(false); }
      else if (g.dy > 24 && !foldRef.current) setFolded(true);
    },
  }), []);
  /** Panelen uppfälld på en låg skärm: kartan får inte plats för zoomknappar, kamerarunda och biltagg, så de döljs tills panelen vikts ihop. */
  const crowded = !folded && winH < 700;
  /** Location refused for good (Android "Don't ask again"): only the phone's settings can turn it on. */
  const allowLocation = async () => {
    if (Platform.OS !== "web") {
      const p = await Location.getForegroundPermissionsAsync().catch(() => null);
      if (p && !p.granted && !p.canAskAgain) return openAppSettings();
    }
    await ctl.locateHere(true);
  };
  const [pickCenter, setPickCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [pickNow, setPickNow] = useState<{ lat: number; lng: number } | null>(null);
  // The picker starts where the user is: last answer/fix, else the map's position, then a fresh GPS reading replaces it.
  const startPicking = () => {
    const c = ctl.here?.fix ?? (noFix ? STOCKHOLM : ctl.mapPos) ?? STOCKHOLM;
    setPickCenter({ lat: c.lat, lng: c.lng });
    setPickNow({ lat: c.lat, lng: c.lng });
    setPicking(true);
    if (Platform.OS === "web" && !(globalThis as { navigator?: { geolocation?: unknown } }).navigator?.geolocation) return;
    Location.getForegroundPermissionsAsync().then(async (p) => {
      if (!p.granted) return;
      const f = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
      if (!f) return;
      const here = { lat: f.coords.latitude, lng: f.coords.longitude };
      setPickCenter(here);
      setPickNow(here);
    }).catch(() => {});
  };
  /** The address of the place chosen on the map, shown in the search field (not just the placeholder example). */
  const [pickFill, setPickFill] = useState<string | null>(null);
  useEffect(() => {
    if (!picking || !pickNow) return;
    let dead = false;
    const timer = setTimeout(async () => { const x = await addressAt(pickNow.lat, pickNow.lng); if (!dead && x) setPickFill(x); }, 500);
    return () => { dead = true; clearTimeout(timer); };
  }, [picking, pickNow?.lat, pickNow?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  const [hereFill, setHereFill] = useState<string | null>(null);
  /** A place found by search or by moving the map is only a suggestion until the user taps "Välj plats". */
  const [unconfirmed, setUnconfirmed] = useState(false);
  useEffect(() => { if (!ctl.manualPlace) setUnconfirmed(false); }, [ctl.manualPlace]);
  const act = ctl.st.active;
  const a = ctl.here?.check.assessment ?? null;
  const street = ctl.here?.check.streetName;
  const chk = ctl.here?.check;
  const prof = userProfile(ctl.st);
  // Saved place within 50 m with own cleaning times: show it in the answer too.
  const ownHere = ctl.here ? ctl.st.places.filter((p) => p.rules?.length && distanceMeters({ lat: p.lat, lng: p.lng }, ctl.here!.fix) <= 50)[0] : undefined;
  const ownBan = ownHere?.rules ? nextPlaceBan(ownHere.rules, Date.now()) : null;
  const problem = chk && !a ? chk.problem : undefined;
  const ansFull = problem ? {
    tone: "warn" as const,
    label: problem === "gps" ? t("seek.gpsLabel", { m: Math.round(ctl.here!.fix.accuracy) }) : t("seek.netLabel"),
    big: problem === "gps" ? t("seek.gpsBig") : t("seek.netBig"),
    sub: problem === "gps" ? t("seek.gpsSub") : t("seek.netSub"),
    map: { tone: "no" as const, label: "?" },
  } : chk ? answerFor(a, lang, t, Date.now(), { noPermission: chk.noPermission, unclear: chk.unclear, reason: chk.match.confidence !== "high" ? chk.match.reason : undefined, extra: permitNote(chk, prof.boende, t) }) : null;
  // Slim version: no rule verdict on the map (Hassan 2026-12-26). Only position problems (GPS/net) are shown.
  const ans = EXTRAS || problem ? ansFull : null;
  const manualFix = ctl.manualPlace ? ctl.here?.fix : null;
  useEffect(() => {
    if (!manualFix) return;
    let dead = false;
    addressAt(manualFix.lat, manualFix.lng).then((x) => { if (!dead) setHereFill(x ?? street ?? null); });
    return () => { dead = true; };
  }, [manualFix?.lat, manualFix?.lng, street]); // eslint-disable-line react-hooks/exhaustive-deps
  // Address of the GPS position, shown on the map screen so the user sees where the app thinks the car is.
  const gpsFix = !ctl.manualPlace ? ctl.here?.fix : null;
  const [gpsAddr, setGpsAddr] = useState<string | null>(null);
  useEffect(() => {
    if (!gpsFix) { setGpsAddr(null); return; }
    let dead = false;
    addressAt(gpsFix.lat, gpsFix.lng).then((x) => { if (!dead) setGpsAddr(x ?? street ?? null); });
    return () => { dead = true; };
  }, [gpsFix?.lat, gpsFix?.lng, street]); // eslint-disable-line react-hooks/exhaustive-deps
  const choosing = ctl.manualPlace && unconfirmed;
  const chosenOk = ctl.manualPlace && !unconfirmed;
  const chosenLine = chosenOk ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 }} accessibilityLiveRegion="polite">
      <Text style={{ color: C.green, fontWeight: "900", fontSize: 16 }}>✓</Text>
      <Text style={[T.b, { flex: 1 }]} numberOfLines={1}>{hereFill ?? street ?? t("home.manual")}</Text>
      <Pressable onPress={() => setUnconfirmed(true)} accessibilityRole="button" hitSlop={8}><Text style={{ color: C.blue, fontWeight: "800" }}>{t("home.changePlace")}</Text></Pressable>
    </View>
  ) : null;
  const mainBtn = choosing
    ? <Btn label={t("home.choosePlace")} variant="yellow" onPress={() => setUnconfirmed(false)} />
    : <Btn label={t("home.startParking")} iconRight={operatorOf(ctl.st) ? "ext" : undefined} variant="primary" onPress={() => (recentExit(ctl.st) && !ctl.manualPlace ? ctl.showTab("active") : ctl.startNow())} />;
  const alreadyBtn = <Btn label={t("btn.already")} icon="check" small variant="outline" onPress={() => ctl.startNow(true)} />;
  const myCar = currentCar(ctl.st);
  const asked = !!(myCar?.vehicle || ctl.st.vehicleDefault?.vehicle);
  // Quick switch: tap the car line to drive another saved car; one car (or none) opens Konto.
  const switchCar = () => {
    const cars = ctl.st.cars;
    if (cars.length > 1 && asked) {
      const i = cars.findIndex((c) => c.plate === myCar?.plate);
      ctl.update({ selectedPlate: cars[(i + 1) % cars.length].plate });
    } else if (BACKEND && !ctl.st.email) ctl.go("car");
    else ctl.showTab("account");
  };
  // "Välj platsen på kartan" from the parking view.
  // (Module-level: the start screen may mount fresh when that view closes.)
  useEffect(() => {
    if (ctl.pickReq === pickHandled) return;
    pickHandled = ctl.pickReq;
    startPicking();
  }, [ctl.pickReq]); // eslint-disable-line react-hooks/exhaustive-deps
  const seekHere = ctl.seek?.for === "here" ? ctl.seek : null;
  const meFix = ctl.here?.fix ?? seekHere?.fix ?? null;
  const car = act?.parkedAt ?? null;
  const exitSpot = recentExit(ctl.st);
  // The map shows at once: where the car is, the latest answer or GPS fix, the last known position, or Stockholm.
  // No fix and the phone says denied/failed: never pretend the map shows where the user is (no stale position, no default street).
  const noFix = !meFix && !act && (ctl.hereStatus === "denied" || ctl.hereStatus === "error");
  const center = car ?? meFix ?? (noFix ? STOCKHOLM : ctl.mapPos) ?? STOCKHOLM;
  // The yellow pin stays in the middle of the map: move the map and the answer follows the pin (after a short pause).
  const wantMeRef = useRef(false);
  const lastPin = useRef<{ lat: number; lng: number } | null>(null);
  const pinTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onPinMove = (c: { lat: number; lng: number }) => {
    const ref = lastPin.current ?? ctl.here?.fix ?? null;
    if (!ref) { lastPin.current = c; return; }
    const m = Math.hypot((c.lat - ref.lat) * 111000, (c.lng - ref.lng) * 111000 * Math.cos((c.lat * Math.PI) / 180));
    if (m < 25) { if (pinTimer.current) { clearTimeout(pinTimer.current); pinTimer.current = null; } return; }
    if (wantMeRef.current) return;
    lastPin.current = c;
    if (pinTimer.current) clearTimeout(pinTimer.current);
    pinTimer.current = setTimeout(() => { setUnconfirmed(true); ctl.setManualPlace(c.lat, c.lng); }, 700);
  };
  useEffect(() => { lastPin.current = null; }, [ctl.here?.fix?.lat, ctl.here?.fix?.lng]);
  // "Back to my location": fresh GPS, the pin and map return to where the phone is now.
  const [wantMe, setWantMe] = useState(false);
  const goMe = () => {
    // A pin move still waiting for its pause must not turn the chosen place back on after the GPS reading.
    if (pinTimer.current) { clearTimeout(pinTimer.current); pinTimer.current = null; }
    wantMeRef.current = true;
    setWantMe(true);
    setUnconfirmed(false);
    // A chosen place is not where the phone is: never centre on it, wait for the fresh GPS fix.
    if (meFix && !ctl.manualPlace) zoomRef.current?.center(meFix.lat, meFix.lng);
    void ctl.locateHere(true);
  };
  useEffect(() => {
    if (!wantMe) return;
    if (ctl.hereStatus === "ok" && meFix && !ctl.manualPlace) { zoomRef.current?.center(meFix.lat, meFix.lng); setWantMe(false); wantMeRef.current = false; }
    else if (ctl.hereStatus === "denied" || ctl.hereStatus === "error") { setWantMe(false); wantMeRef.current = false; }
  }, [wantMe, ctl.hereStatus, ctl.manualPlace, meFix?.lat, meFix?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (pinTimer.current) clearTimeout(pinTimer.current); }, []);
  const points: MapPoint[] = [
    ...(meFix ? [{ lat: meFix.lat, lng: meFix.lng, kind: "me" as const, accuracy: meFix.accuracy > 30 ? meFix.accuracy : undefined }] : []),
    ...(car ? [{ ...car, kind: "car" as const }] : exitSpot ? [{ lat: exitSpot.lat, lng: exitSpot.lng, kind: "car" as const }] : []),
  ];

  const searchOn = !act && !picking;
  const addrLine = ctl.manualPlace ? (hereFill ?? street ?? t("home.manual")) : (gpsAddr ?? street ?? "—");
  const subLine = ctl.manualPlace ? t("home.chosenPlace") : `${t("home.yourPos")}${ctl.here ? ` (±${Math.round(ctl.here.fix.accuracy)} m)` : ""}`;
  const fab = (icon: "navigate" | "plus" | "minus" | "camera", label: string, onPress: () => void) => (
    <Pressable key={icon} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.fab, pressed && { opacity: 0.8 }]}>
      <Icon name={icon} color={C.blue} size={22} />
    </Pressable>
  );
  const infoBanner = (title: string, sub: string, onPress?: () => void) => (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : "alert"} testID="rules-banner" style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.yellowSoft, borderRadius: 14, padding: 12, marginBottom: 6 }}>
      <Icon name="warning" color={isDark() ? C.yellow : "#b98500"} size={28} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16, fontWeight: "800", color: C.navy }}>{title}</Text>
        <Text style={{ fontSize: 14, color: C.warnText, lineHeight: 19 }}>{sub}</Text>
      </View>
      {onPress ? <Icon name="chevronRight" color={C.mut} size={20} /> : null}
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
    {winH >= 500 && <AppHeader ctl={ctl} />}
    <View style={{ flex: 1, backgroundColor: C.map }}>
      <View style={[StyleSheet.absoluteFill, { top: searchOn ? (winH >= 500 ? 62 : 56) : 0 }, !act && sheetH > 0 ? { bottom: Math.max(0, sheetH - 28) } : null]}>
        {picking && pickCenter ? (
          <>
            <Map points={[]} center={pickCenter} onMove={setPickNow} zoomRef={zoomRef} />
            <CenterPin />
          </>
        ) : act ? <Map points={points} center={center} padBottom={230} zoomRef={zoomRef} /> : (
          <>
            <Map points={points} center={center} onMove={onPinMove} zoomRef={zoomRef} />
            <CenterPin />
          </>
        )}
      </View>

      {noFix && (
        <View accessibilityRole="alert" testID="no-fix-banner" style={{ position: "absolute", top: 80, left: 12, right: 12, zIndex: 5, backgroundColor: C.yellowSoft, borderRadius: 14, padding: 12 }}>
          <Text style={[T.small, { color: C.navy, fontWeight: "800" }]}>{ctl.hereStatus === "denied" ? t("home.noFixDenied") : t("home.noFixError")}</Text>
          <LinkBtn label={ctl.hereStatus === "denied" ? t("home.allowLocation") : t("home.tryAgain")} onPress={ctl.hereStatus === "denied" ? allowLocation : () => ctl.locateHere(true)} />
        </View>
      )}

      {!picking && !(crowded && winH < 600) && (
        <View style={s.stack} pointerEvents="box-none">
          {!act && (
            <View style={{ zIndex: 6, backgroundColor: C.bg, paddingHorizontal: 18, paddingTop: 0, paddingBottom: 10, marginHorizontal: -12 }}>
              <AddressSearch bar fill={ctl.manualPlace ? hereFill : null} near={ctl.here?.fix} onActive={setSearching} onFound={(lat, lng) => { setUnconfirmed(true); ctl.setManualPlace(lat, lng); }} />
            </View>
          )}
          {!act && <DriveBanner ctl={ctl} flow />}
        </View>
      )}
      <View style={{ flex: 1 }} pointerEvents="none" />
      {EXTRAS && !picking && !crowded && (
        <View style={s.fabs} pointerEvents="box-none">
          <View style={winW >= 400 ? { flexDirection: "row", alignItems: "center", gap: 10 } : { gap: 10, alignItems: "flex-start" }}>
          <RoundBtn icon="camera" label={t("home.camera")} onPress={() => ctl.showTab("sign")} />
          {EXTRAS && !act && !keyOpen && (
            <Pressable onPress={() => ctl.go("nearby")} accessibilityRole="button" accessibilityLabel={t("near.btn")} style={({ pressed }) => [s.nearBtn, pressed && { opacity: 0.8 }]}>
              <Icon name="pin" color={C.ink} size={20} />
              <Text style={{ fontSize: 15, fontWeight: "800", color: C.ink }}>{t("near.btn")}</Text>
            </Pressable>
          )}
          </View>
        </View>
      )}

      {!searching && !crowded && sheetH > 0 && !picking && (
        <View style={[s.fabCol, { bottom: sheetH + 12 }]} pointerEvents="box-none">
          {!act && winH >= 600 && fab("navigate", t("map.myPlace"), goMe)}
          {fab("plus", t("map.zoomIn"), () => zoomRef.current?.zoom(1))}
          {fab("minus", t("map.zoomOut"), () => zoomRef.current?.zoom(-1))}
          {winH >= 600 && fab("camera", t("home.camera"), () => ctl.showTab("sign"))}
        </View>
      )}

      <View style={s.sheet} onLayout={(e) => setSheetH(Math.round(e.nativeEvent.layout.height))}>
        {!EXTRAS && <View style={[s.grab, { marginTop: 4, marginBottom: 12 }]} />}
        {EXTRAS && (
        <View {...pan.panHandlers} style={{ flexDirection: "row", alignItems: "flex-start", zIndex: 20, elevation: 20 }}>
          <Pressable onPress={() => { unfoldedOnce = true; setFolded(!folded); }} accessibilityRole="button" accessibilityLabel={folded ? t("home.unfold") : t("home.fold")} style={winH >= 500 ? { flex: 1, paddingTop: 8, paddingBottom: 10, alignItems: "center", minHeight: 48 } : { flex: 1, paddingVertical: 4 }} hitSlop={winH >= 500 ? 0 : 12}>
            {winH >= 500 && <Animated.View style={{ transform: [{ translateY: bounce }] }}><Icon name={folded ? "chevronUp" : "chevronDown"} color={C.blue} size={22} /></Animated.View>}
            <View style={s.grab} />
            {folded && winH >= 500 && <Text style={{ fontSize: 13, fontWeight: "800", color: C.blue }}>{t("home.pullHint")}</Text>}
          </Pressable>
          {EXTRAS && !act && !picking && ctl.here && winH >= 500 && <ColorKey onOpen={setKeyOpen} />}
        </View>
        )}
        {folded ? (
          picking
            ? <Btn label={t("pick.choose")} variant="yellow" onPress={() => { const c = pickNow ?? pickCenter; setPicking(false); if (c) ctl.setManualPlace(c.lat, c.lng); }} />
            : act
            ? <Btn label={t("home.showActive")} variant="yellow" onPress={() => ctl.showTab("active")} />
            : <>
                {ctl.hereStatus === "locating" && (
                  <View style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 6 }}>
                    <ActivityIndicator color={C.blue} />
                    <Text style={T.mut}>{seekHere?.stage === "rules" ? t("home.rulesLoading") : seekHere?.fix ? t("home.locatingAcc", { m: Math.round(seekHere.fix.accuracy) }) : t("home.locating")}</Text>
                  </View>
                )}
                {ctl.hereStatus === "denied" && (
                  <>
                    <Text style={T.body}>{t("home.noLocation")}</Text>
                    <LinkBtn label={t("home.allowLocation")} onPress={allowLocation} />
                  </>
                )}
                {ctl.here && (
                  <View style={{ marginBottom: winH < 500 ? 4 : 10 }}>
                    <Text testID="gps-address" accessibilityLiveRegion="polite" style={{ fontSize: 24, fontWeight: "900", letterSpacing: -0.4, color: C.navy }} numberOfLines={1}>{addrLine}</Text>
                    {winH >= 500 && <Text style={[T.mut, { marginTop: 1 }]} numberOfLines={1}>{subLine}</Text>}
                  </View>
                )}
                {winH < 500 ? null : problem && ans
                  ? infoBanner(ans.big, ans.sub ?? ans.label)
                  : chk && !a
                  ? infoBanner(t("home.checkRules"), t("home.needInfo"), () => ctl.showTab("sign"))
                  : null}
                {mainBtn}{!choosing && winH >= 500 && alreadyBtn}
                {ctl.manualPlace && !choosing && <LinkBtn label={t("home.useGps")} onPress={() => ctl.locateHere(true)} />}
              </>
        ) : picking ? (
          <>
            <Text style={T.h1}>{t("pick.title")}</Text>
            <Text style={[T.mut, { marginTop: 2 }]}>{t("pick.hint")}</Text>
            <AddressSearch fill={pickFill} style={{ marginTop: 10 }} onActive={setSearching} near={ctl.here?.fix} onFound={(lat, lng) => { setPickCenter({ lat, lng }); setPickNow({ lat, lng }); }} />
            <Btn label={t("pick.choose")} variant="yellow" onPress={() => { const c = pickNow ?? pickCenter; setPicking(false); if (c) ctl.setManualPlace(c.lat, c.lng); }} />
            <LinkBtn label={t("common.cancel")} onPress={() => setPicking(false)} />
          </>
        ) : act ? (
          <>
            <Text style={T.mut}>
              {t("home.parkedAt")} <Text style={{ color: C.navy, fontWeight: "800" }}>{act.street}</Text>{act.zoneCode ? ` · ${act.zoneCode}` : ""}
            </Text>
            {act.deadlineAt ? (
              <AnswerBox tone="warn" label={t("active.moveByLabel")} big={whenText(lang, t, act.deadlineAt)} sub={act.deadlineReason ? reasonText(lang, act.deadlineReason) : undefined} style={{ marginTop: 8 }} />
            ) : (
              <AnswerBox tone="ok" label={t("status.watching")} big={t("ans.noLimit")} sub={t("home.watching")} style={{ marginTop: 8 }} />
            )}
            <Btn label={t("home.showActive")} variant="yellow" onPress={() => ctl.showTab("active")} />
            <LinkBtn label={t("active.findCar")} onPress={() => openDirections(act.parkedAt.lat, act.parkedAt.lng)} />
          </>
        ) : (
          <>
            {ctl.hereStatus === "locating" && (
              <View style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 8 }}>
                <ActivityIndicator color={C.blue} />
                <Text style={T.mut}>
                  {seekHere?.stage === "rules" ? t("home.rulesLoading") : seekHere?.fix ? t("home.locatingAcc", { m: Math.round(seekHere.fix.accuracy) }) : t("home.locating")}
                </Text>
              </View>
            )}
            {ctl.hereStatus === "denied" && (
              <>
                <Text style={T.body}>{t("home.noLocation")}</Text>
                <LinkBtn label={t("home.allowLocation")} onPress={allowLocation} />
              </>
            )}
            {ctl.here && ansFull && (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={[T.mut, { flex: 1 }]} numberOfLines={2}>
                    {t("home.youAreAt")} <Text style={{ color: C.navy, fontWeight: "800" }}>{street ?? "—"}</Text>{a?.zoneCode ? ` · ${a.zoneCode}` : ""}
                  </Text>
                  {ctl.manualPlace && <Chip label={t("home.manual")} />}
                  {chk?.source === "demo" && <Chip label={t("home.demoRules")} tone="yellow" />}
                </View>
                {ans && <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={ans.sub} style={{ marginTop: 8 }} />}
                {EXTRAS && ownBan && ownHere && (
                  <View style={{ marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: C.yellowSoft }}>
                    <Text style={[T.small, { color: C.navy }]}>
                      <Text style={{ fontWeight: "800" }}>{t("rem.ownTitle")}: </Text>
                      {ownBan.now ? t("rem.ownNow", { time: new Date(ownBan.end).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" }) }) : t("rem.ownSoon", { when: whenText(lang, t, ownBan.start, Date.now()), time: new Date(ownBan.start).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" }) })}
                    </Text>
                  </View>
                )}
                {EXTRAS && a?.allowedNow && !chk?.unclear && <BanWarning />}
              </>
            )}
            {ctl.hereStatus === "error" && !ctl.here && <Text style={T.mut}>{t("home.uncertain")}</Text>}
            {problem
              ? <>
                  {chosenLine}
                  {mainBtn}{!choosing && alreadyBtn}
                </>
              : chk && !a
              ? <>
                  <Btn label={t("home.camera")} variant="yellow" onPress={() => ctl.showTab("sign")} />
                  <LinkBtn label={t("home.iParked")} onPress={ctl.iParked} />
                </>
              : <>{chosenLine}{mainBtn}{!choosing && alreadyBtn}</>}
            {ctl.manualPlace && <LinkBtn label={t("home.useGps")} onPress={() => ctl.locateHere(true)} />}
          </>
        )}
      </View>
    </View>
    </View>
  );
}

const shadow = { shadowColor: C.ink, shadowOpacity: 0.14, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4 };
const s = themed(() => StyleSheet.create({
  top: { position: "absolute", top: 10, left: 12, right: 12, zIndex: 5, flexDirection: "row", alignItems: "center", backgroundColor: C.glass, borderRadius: 20, paddingVertical: 8, paddingLeft: 16, paddingRight: 8, ...shadow },
  stack: { position: "absolute", top: 0, left: 12, right: 12, zIndex: 6 },
  fab: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.card, alignItems: "center", justifyContent: "center", ...shadow },
  fabCol: { position: "absolute", right: 14, zIndex: 4, gap: 10 },
  search: { zIndex: 6, backgroundColor: C.glass, borderRadius: 18, padding: 8, ...shadow },
  zoom: { position: "absolute", right: 12, zIndex: 4, borderRadius: 14, ...shadow },
  zoomBtn: { width: 48, height: 48, alignItems: "center", justifyContent: "center", backgroundColor: C.card },
  zoomTop: { borderTopLeftRadius: 14, borderTopRightRadius: 14, borderBottomWidth: 1, borderBottomColor: C.soft },
  zoomBottom: { borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },
  zoomTxt: { fontSize: 28, lineHeight: 32, fontWeight: "700", color: C.navy },
  nearBtn: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, paddingHorizontal: 16, borderRadius: 24, backgroundColor: C.yellow, ...shadow },
  carTag: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 6, marginTop: 2 },
  fabs: { alignItems: "flex-start", gap: 10, paddingHorizontal: 14, paddingBottom: 12 },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 14, shadowColor: C.ink, shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: -8 }, elevation: 8 },
  carLine: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 12, backgroundColor: C.soft },
  grab: { width: 40, height: 5, borderRadius: 3, backgroundColor: C.grab, alignSelf: "center", marginBottom: 4 },
}));

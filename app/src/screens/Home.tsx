import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { answerFor, permitNote, whenText } from "../answer";
import { currentCar, userProfile } from "../store";
import { vehicleSummary } from "../ui/VehicleForm";
import { reasonText, useT } from "../i18n";
import type { Ctl } from "../ctl";
import { Logo } from "../ui/Logo";
import { AnswerBox, Btn, C, Chip, LinkBtn, RoundBtn, T, themed, isDark } from "../ui/kit";
import { AddressSearch } from "../ui/AddressSearch";
import * as Location from "expo-location";
import { BACKEND } from "../api";
import { openAppSettings, openDirections } from "../about";

/** The last "choose on the map" request the start screen has opened. */
let pickHandled = 0;

const STOCKHOLM = { lat: 59.3326, lng: 18.0649 };

/** The yellow pin-eye, standing on the map centre while picking a place. */
function CenterPin() {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
      <Svg width={44} height={56} viewBox="116 74 280 400" style={{ marginTop: -56 }}>
        <Path d="M256 462 C226 400 126 330 126 214 A130 130 0 0 1 386 214 C386 330 286 400 256 462Z" fill={C.yellow} stroke={C.ink} strokeWidth={10} />
        <Path d="M160 214 Q256 128 352 214 Q256 300 160 214Z" fill={C.ink} />
        <Circle cx={256} cy={214} r={44} fill={C.yellow} />
        <Circle cx={256} cy={214} r={19} fill={C.ink} />
        <Circle cx={272} cy={198} r={9} fill="#fff" />
      </Svg>
    </View>
  );
}
import { Map } from "../ui/Map";
import { DriveBanner } from "../ui/DriveCard";
import type { MapPoint } from "../ui/map-html";

/** Start screen: the map fills the screen, one panel at the bottom, one yellow button. */
export function Home({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const [picking, setPicking] = useState(false);
  /** The bottom panel can be folded down so the map is visible; only "Jag har parkerat" stays. */
  const [folded, setFolded] = useState(false);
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
    const c = ctl.here?.fix ?? ctl.mapPos ?? STOCKHOLM;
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
  const act = ctl.st.active;
  const a = ctl.here?.check.assessment ?? null;
  const street = ctl.here?.check.streetName;
  const chk = ctl.here?.check;
  const prof = userProfile(ctl.st);
  const problem = chk && !a ? chk.problem : undefined;
  const ans = problem ? {
    tone: "warn" as const,
    label: problem === "gps" ? t("seek.gpsLabel", { m: Math.round(ctl.here!.fix.accuracy) }) : t("seek.netLabel"),
    big: problem === "gps" ? t("seek.gpsBig") : t("seek.netBig"),
    sub: problem === "gps" ? t("seek.gpsSub") : t("seek.netSub"),
    map: { tone: "no" as const, label: "?" },
  } : chk ? answerFor(a, lang, t, Date.now(), { unclear: chk.unclear, reason: chk.match.confidence !== "high" ? chk.match.reason : undefined, extra: permitNote(chk, prof.boende, t) }) : null;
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
  // The map shows at once: where the car is, the latest answer or GPS fix, the last known position, or Stockholm.
  const center = car ?? meFix ?? ctl.mapPos ?? STOCKHOLM;
  const points: MapPoint[] = [
    ...(ctl.here && ans && !act && !problem ? [{ lat: ctl.here.fix.lat, lng: ctl.here.fix.lng, kind: "zone" as const, tone: ans.map.tone, label: ans.map.label }] : []),
    ...(meFix ? [{ lat: meFix.lat, lng: meFix.lng, kind: "me" as const, accuracy: meFix.accuracy > 30 ? meFix.accuracy : undefined }] : []),
    ...(car ? [{ ...car, kind: "car" as const }] : []),
  ];

  return (
    <View style={{ flex: 1, backgroundColor: C.map }}>
      <View style={StyleSheet.absoluteFill}>
        {picking && pickCenter ? (
          <>
            <Map points={[]} center={pickCenter} onMove={setPickNow} />
            <CenterPin />
          </>
        ) : <Map points={points} center={center} padBottom={300} />}
      </View>

      <View style={s.top}>
        <View style={{ flex: 1 }}><Logo height={26} dark={isDark()} /></View>
        <RoundBtn icon="user" label={t("tabs.profile")} onPress={() => ctl.showTab("account")} />
      </View>
      {!picking && !act && <DriveBanner ctl={ctl} />}
      <View style={{ flex: 1 }} pointerEvents="none" />
      {!picking && (
        <View style={s.fabs} pointerEvents="box-none">
          <RoundBtn icon="camera" label={t("home.camera")} onPress={() => ctl.showTab("sign")} />
          <RoundBtn icon="locate" label={t("home.locate")} color={C.blue} onPress={() => ctl.locateHere(true)} />
        </View>
      )}

      <View style={s.sheet}>
        <Pressable onPress={() => setFolded((f) => !f)} accessibilityRole="button" accessibilityLabel={folded ? t("home.unfold") : t("home.fold")} hitSlop={12} style={{ paddingVertical: 4 }}>
          <View style={s.grab} />
        </Pressable>
        {folded ? (
          picking
            ? <Btn label={t("pick.choose")} variant="yellow" onPress={() => { const c = pickNow ?? pickCenter; setPicking(false); if (c) ctl.setManualPlace(c.lat, c.lng); }} />
            : act
            ? <Btn label={t("home.showActive")} variant="yellow" onPress={() => ctl.showTab("active")} />
            : <Btn label={t("home.iParked")} variant="yellow" onPress={ctl.iParked} disabled={ctl.busy} />
        ) : picking ? (
          <>
            <Text style={T.h1}>{t("pick.title")}</Text>
            <Text style={[T.mut, { marginTop: 2 }]}>{t("pick.hint")}</Text>
            <AddressSearch style={{ marginTop: 10 }} near={ctl.here?.fix} onFound={(lat, lng) => { setPickCenter({ lat, lng }); setPickNow({ lat, lng }); }} />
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
            {ctl.here && ans && (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={[T.mut, { flex: 1 }]} numberOfLines={1}>
                    {t("home.youAreAt")} <Text style={{ color: C.navy, fontWeight: "800" }}>{street ?? "—"}</Text>{a?.zoneCode ? ` · ${a.zoneCode}` : ""}
                  </Text>
                  {ctl.manualPlace && <Chip label={t("home.manual")} />}
                  {chk?.source === "demo" && <Chip label={t("home.demoRules")} tone="yellow" />}
                </View>
                <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={ans.sub} style={{ marginTop: 8 }} />
                <Pressable onPress={switchCar} accessibilityRole="button" style={[s.carLine, !asked && { backgroundColor: C.yellowSoft }]}>
                  <Text style={[T.small, { flex: 1 }]} numberOfLines={1}>
                    {t("veh.youDrive")} <Text style={{ color: C.navy, fontWeight: "800" }}>{vehicleSummary(prof, t)}</Text>{myCar ? ` · ${myCar.plate}` : ""}
                  </Text>
                  <Text style={{ color: C.blue, fontWeight: "800", fontSize: 13 }}>{asked && ctl.st.cars.length > 1 ? t("veh.switch") : t("veh.edit")} ›</Text>
                </Pressable>
              </>
            )}
            {ctl.hereStatus === "error" && !ctl.here && <Text style={T.mut}>{t("home.uncertain")}</Text>}
            {problem
              ? <>
                  <Btn label={t("home.iParked")} variant="yellow" onPress={ctl.iParked} disabled={ctl.busy} />
                </>
              : chk && !a
              ? <>
                  <Btn label={t("home.camera")} variant="yellow" onPress={() => ctl.showTab("sign")} />
                  <LinkBtn label={t("home.iParked")} onPress={ctl.iParked} />
                </>
              : <Btn label={t("home.iParked")} variant="yellow" onPress={ctl.iParked} disabled={ctl.busy} />}
            {ctl.manualPlace
              ? <LinkBtn label={t("home.useGps")} onPress={() => ctl.locateHere(true)} />
              : <LinkBtn label={t("home.otherPlace")} onPress={startPicking} />}
          </>
        )}
      </View>
    </View>
  );
}

const shadow = { shadowColor: C.ink, shadowOpacity: 0.14, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4 };
const s = themed(() => StyleSheet.create({
  top: { position: "absolute", top: 10, left: 12, right: 12, zIndex: 5, flexDirection: "row", alignItems: "center", backgroundColor: C.glass, borderRadius: 20, paddingVertical: 8, paddingLeft: 16, paddingRight: 8, ...shadow },
  fabs: { alignItems: "flex-end", gap: 10, paddingHorizontal: 14, paddingBottom: 12 },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 18, shadowColor: C.ink, shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: -8 }, elevation: 8 },
  carLine: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: C.soft },
  grab: { width: 40, height: 5, borderRadius: 3, backgroundColor: C.grab, alignSelf: "center", marginBottom: 10 },
}));

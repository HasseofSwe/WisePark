import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { boendeState, signDayType, seasonalWarnings, stockholmDate } from "../../../packages/core/src/index.ts";
import { answerFor, permitNote, whenText } from "../answer";
import { currentCar, userProfile } from "../store";
import { vehicleSummary } from "../ui/VehicleForm";
import { reasonText, useT } from "../i18n";
import type { Ctl } from "../ctl";
import { Logo } from "../ui/Logo";
import { AnswerBox, Btn, C, Chip, LinkBtn, RiskLine, RoundBtn, ShortBtn, ShortRow, T, themed, isDark } from "../ui/kit";
import { Facts, SourceLine, WrongAnswerSheet, diagnostics } from "../ui/Facts";
import { AddressSearch } from "../ui/AddressSearch";
import { SpacingCard } from "../ui/SpacingCard";
import * as Location from "expo-location";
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
import type { MapPoint } from "../ui/map-html";

/** Start screen: the map fills the screen, one panel at the bottom, one yellow button. */
export function Home({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const [picking, setPicking] = useState(false);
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
  const startPicking = () => {
    const c = ctl.here?.fix ?? STOCKHOLM;
    setPickCenter({ lat: c.lat, lng: c.lng });
    setPickNow({ lat: c.lat, lng: c.lng });
    setPicking(true);
  };
  const today = stockholmDate(new Date());
  const day = signDayType(today);
  const studded = seasonalWarnings(today, { studdedTyres: ctl.st.studded }).some((w) => w.kind === "studded_ban");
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
    } else ctl.showTab("account");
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
    ...ctl.st.places.map((p) => ({ lat: p.lat, lng: p.lng, kind: "place" as const, label: p.name })),
    ...(meFix ? [{ lat: meFix.lat, lng: meFix.lng, kind: "me" as const, accuracy: meFix.accuracy > 30 ? meFix.accuracy : undefined }] : []),
    ...(car ? [{ ...car, kind: "car" as const }] : []),
  ];

  // Boendeparkering that has run out, or runs out today/tomorrow, comes first.
  const bState = myCar?.boende != null ? boendeState(myCar.boendePeriod, today) : null;
  const boendePill = bState?.kind === "expired" ? { text: t("boende.pillExpired"), red: true, go: "boende" as const }
    : bState?.kind === "active" && bState.daysLeft <= 1 ? { text: t("boende.pillSoon", { when: t(bState.daysLeft === 0 ? "boende.today" : "boende.tomorrow") }), red: false, go: "boende" as const }
    : null;
  const pill = boendePill ?? (studded
    ? { text: t("season.studdedTitle"), red: true, go: "season" as const }
    : day === "red" ? { text: t("home.dayRed"), red: false, go: "season" as const }
    : day === "day_before_red" ? { text: t("home.dayBeforeRed"), red: false, go: "season" as const }
    : null);

  // Which kind of answer: green/soon = park, needs the sign (no data, unclear, general rules), or red.
  const kind: "ok" | "sign" | "no" = !a || chk?.unclear ? "sign" : !a.allowedNow ? "no" : "ok";
  const permit = chk ? permitNote(chk, prof.boende, t) : null;
  const placeName = ctl.here ? ctl.st.places.find((p) => Math.abs(p.lat - ctl.here!.fix.lat) < 0.0003 && Math.abs(p.lng - ctl.here!.fix.lng) < 0.0005)?.name : undefined;
  const nextRem = act ? act.reminders.filter((r) => r.at > Date.now()).sort((x, y) => x.at - y.at)[0] : undefined;
  const evening = act?.reminders.find((r) => r.kind === "evening" && r.at > Date.now());
  const risk = act && act.deadlineAt && act.deadlineReason && (act.endAt == null || act.deadlineAt > act.endAt || !!evening)
    ? `${reasonText(lang, act.deadlineReason)} ${whenText(lang, t, act.deadlineAt)}.` + (evening ? ` ${t("home.eveningNote", { time: whenText(lang, t, evening.at) })}` : "")
    : null;
  const [wrong, setWrong] = useState(false);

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
      {pill && !picking && (
        <Pressable style={s.pill} onPress={() => ctl.go(pill.go)} accessibilityRole="button">
          <View style={[s.pillDot, { backgroundColor: pill.red ? C.red : C.yellow }]}>
            <Text style={{ color: pill.red ? "#fff" : C.ink, fontWeight: "900", fontSize: 12 }}>!</Text>
          </View>
          <Text style={{ fontSize: 13, fontWeight: "600", color: C.navy, flexShrink: 1 }} numberOfLines={1}>{pill.text}</Text>
        </Pressable>
      )}

      <View style={{ flex: 1 }} pointerEvents="none" />
      {!picking && (
        <View style={s.fabs} pointerEvents="box-none">
          <RoundBtn icon="locate" label={t("home.locate")} color={C.blue} onPress={() => ctl.locateHere(true)} />
        </View>
      )}

      <View style={s.sheet}>
        <View style={s.grab} />
        {picking ? (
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
              {t("home.carAt")} <Text style={{ color: C.navy, fontWeight: "800" }}>{act.street}</Text>
            </Text>
            {act.departed ? (
              <AnswerBox tone="no" label={t("active.departedTitle")} big={act.street} style={{ marginTop: 8 }} />
            ) : (act.endAt ?? act.deadlineAt) ? (
              <AnswerBox tone={act.endAt ? "ok" : "warn"} label={act.endAt ? t("active.parkedUntilLabel") : t("active.moveByLabel")} big={whenText(lang, t, (act.endAt ?? act.deadlineAt)!)}
                sub={[act.endAt && act.deadlineAt ? t("home.moveByLate", { time: whenText(lang, t, act.deadlineAt) }) : act.deadlineReason ? reasonText(lang, act.deadlineReason) : "", nextRem ? t("active.remindAt", { time: whenText(lang, t, nextRem.at) }) : ""].filter(Boolean).join(". ")}
                style={{ marginTop: 8 }} />
            ) : (
              <AnswerBox tone="ok" label={t("status.watching")} big={t("ans.noLimit")} sub={t("home.watching")} style={{ marginTop: 8 }} />
            )}
            {!act.departed && risk && <RiskLine text={risk} />}
            {!act.departed && <SpacingCard ctl={ctl} compact />}
            <Btn label={t("home.showActive")} variant="yellow" onPress={() => ctl.showTab("active")} />
            <ShortRow>
              {!act.departed && <ShortBtn icon="plus" label={t("extend.short")} onPress={ctl.requestExtend} />}
              <ShortBtn icon="pin" label={t("active.findCar")} onPress={() => openDirections(act.parkedAt.lat, act.parkedAt.lng)} />
            </ShortRow>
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
                <AnswerBox tone="warn" label={t("home.noLocLabel")} big={t("home.noLocBig")} sub={t("home.noLocation")} />
                <Btn label={t("home.allowLocation")} variant="yellow" onPress={allowLocation} />
                <ShortRow>
                  <ShortBtn icon="pin" label={t("home.pickShort")} onPress={startPicking} />
                  <ShortBtn icon="camera" label={t("home.camera")} onPress={() => ctl.showTab("sign")} />
                </ShortRow>
              </>
            )}
            {ctl.here && ans && (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={[T.mut, { flex: 1 }]} numberOfLines={1}>
                    {t("home.youAreAt")} <Text style={{ color: C.navy, fontWeight: "800" }}>{placeName ?? street ?? "—"}</Text>{a?.zoneCode ? ` · ${a.zoneCode}` : ""}
                  </Text>
                  {ctl.manualPlace && <Chip label={t("home.manual")} />}
                  {chk?.source === "demo" && <Chip label={t("home.demoRules")} tone="yellow" />}
                </View>
                <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={kind === "ok" ? permit ?? undefined : ans.sub} style={{ marginTop: 8 }} />
                {a && kind !== "sign" && <Facts a={a} />}
                <Pressable onPress={switchCar} accessibilityRole="button" style={[s.carLine, !asked && { backgroundColor: C.yellowSoft }]}>
                  <Text style={[T.small, { flex: 1 }]} numberOfLines={1}>
                    {t("veh.youDrive")} <Text style={{ color: C.navy, fontWeight: "800" }}>{vehicleSummary(prof, t)}</Text>{myCar ? ` · ${myCar.plate}` : ""}
                  </Text>
                  <Text style={{ color: C.blue, fontWeight: "800", fontSize: 13 }}>{asked && ctl.st.cars.length > 1 ? t("veh.switch") : t("veh.edit")} ›</Text>
                </Pressable>
                {!problem && <SourceLine check={chk} onWrong={() => setWrong(true)} />}
              </>
            )}
            {ctl.hereStatus === "error" && !ctl.here && <Text style={T.mut}>{t("home.uncertain")}</Text>}
            {ctl.hereStatus !== "denied" && (problem ? (
              <>
                <Btn label={t("home.iParked")} variant="yellow" onPress={ctl.iParked} disabled={ctl.busy} />
                <LinkBtn label={t("zone.retry")} onPress={() => ctl.locateHere(true)} />
              </>
            ) : kind === "sign" ? (
              <>
                <Btn label={t("home.camera")} variant="yellow" onPress={() => ctl.showTab("sign")} />
                <LinkBtn label={t("home.parkedAnyway")} onPress={ctl.iParked} />
              </>
            ) : kind === "no" ? (
              <>
                <Btn label={t("home.otherPlaceBtn")} variant="yellow" onPress={startPicking} />
                <LinkBtn label={t("home.signSaysOther")} onPress={() => ctl.showTab("sign")} />
              </>
            ) : (
              <>
                <Btn label={t("home.iParked")} variant="yellow" onPress={ctl.iParked} disabled={ctl.busy} />
                <Text style={[T.small, { fontWeight: "800", marginTop: 14, marginBottom: -2 }]}>{t("home.what")}</Text>
                <ShortRow>
                  <ShortBtn icon="camera" label={t("home.camera")} onPress={() => ctl.showTab("sign")} />
                  <ShortBtn icon="ruler" label={t("sp.title")} onPress={() => ctl.go("spacing")} />
                </ShortRow>
              </>
            ))}
            {ctl.manualPlace
              ? <LinkBtn label={t("home.useGps")} onPress={() => ctl.locateHere(true)} />
              : ctl.hereStatus !== "denied" && kind !== "no" && <LinkBtn label={t("home.otherPlaceShort")} onPress={startPicking} />}
          </>
        )}
      </View>
      {wrong && <WrongAnswerSheet onClose={() => setWrong(false)} info={() => diagnostics(chk, ctl.here?.fix, { screen: "home" })} />}
    </View>
  );
}

const shadow = { shadowColor: C.ink, shadowOpacity: 0.14, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4 };
const s = themed(() => StyleSheet.create({
  top: { position: "absolute", top: 10, left: 12, right: 12, zIndex: 5, flexDirection: "row", alignItems: "center", backgroundColor: C.glass, borderRadius: 18, paddingVertical: 8, paddingHorizontal: 12, ...shadow },
  pill: { position: "absolute", top: 76, left: 12, maxWidth: "85%", zIndex: 5, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.card, borderRadius: 99, paddingVertical: 7, paddingLeft: 8, paddingRight: 12, minHeight: 36, ...shadow },
  pillDot: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  fabs: { alignItems: "flex-end", gap: 10, paddingHorizontal: 14, paddingBottom: 12 },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 18, shadowColor: C.ink, shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: -8 }, elevation: 8 },
  carLine: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: C.soft },
  grab: { width: 40, height: 5, borderRadius: 3, backgroundColor: C.grab, alignSelf: "center", marginBottom: 10 },
}));

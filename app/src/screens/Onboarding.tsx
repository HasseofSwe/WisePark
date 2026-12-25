import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import { LANGS, useT, type Lang } from "../i18n";
import type { Ctl } from "../ctl";
import { btDevices, driveWatchAvailable, enableDriveWatch, ensureBackgroundLocation } from "../drive-watch";
import { ensureNotificationPermission } from "../reminders";
import { Logo } from "../ui/Logo";
import { Badge, Btn, C, Card, Screen, Segmented, T } from "../ui/kit";
import { Swipe, SwipeCard } from "../ui/Swipe";
import { OperatorPicker } from "../ui/PayApp";
import { VehicleForm } from "../ui/VehicleForm";
import type { VehicleInfo } from "../store";
import { PLACEHOLDER, s as inputStyle } from "./styles";

/** Onboarding is always dark (brand navy): white text, translucent cards. */
const W = { color: "#ffffff" };
const W2 = { color: "rgba(255,255,255,0.8)" };
const G = { backgroundColor: "rgba(255,255,255,0.08)", shadowOpacity: 0 };
const STEPS = 6;

/** Five short steps: welcome, the exit notification, permissions, car, done. */
export function Onboarding({ ctl, onDone }: { ctl: Ctl; onDone: () => void }) {
  const { t, lang, setLang } = useT();
  const [step, setStep] = useState(0);
  const [plate, setPlate] = useState("");
  const [veh, setVeh] = useState<VehicleInfo>({ vehicle: "personbil", prh: false, boende: null });
  const [err, setErr] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const dots = (
    <View style={{ flexDirection: "row", gap: 6, justifyContent: "center", marginBottom: 14 }}>
      {Array.from({ length: STEPS }, (_, i) => (
        <View key={i} style={{ width: i === step ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === step ? C.yellow : "rgba(255,255,255,0.3)" }} />
      ))}
    </View>
  );

  const next = step < 2 ? () => setStep(step + 1) : undefined;
  const back = step > 0 ? () => setStep(step - 1) : undefined;

  const allow = async () => {
    setWorking(true);
    try {
      await Location.requestForegroundPermissionsAsync().catch(() => null);
      await ensureNotificationPermission().catch(() => false);
      if (driveWatchAvailable() && (await enableDriveWatch())) {
        ctl.update({ detectParking: true });
        await ensureBackgroundLocation();
        await btDevices().catch(() => null);
      }
    } finally {
      setWorking(false);
    }
    setStep(3);
  };
  const decline = () => { ctl.update({ detectParking: false }); setStep(3); };
  const saveCar = () => {
    const p = plate.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-Z0-9]{2,7}$/.test(p)) return setErr(t("err.plate"));
    const info = { ...veh, boende: veh.boende || null };
    ctl.update({ vehicleDefault: info, cars: [...ctl.st.cars.filter((c) => c.plate !== p), { plate: p, ...info }], selectedPlate: p });
    setStep(4);
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.ink }}>
      <StatusBar style="light" />
      <Swipe onNext={next} onBack={back}>
        {renderStep()}
      </Swipe>
    </View>
  );

  function renderStep() {
    if (step === 0)
      return (
        <Screen>
          <View style={{ alignItems: "center", marginTop: 30, marginBottom: 18 }}>
            <Logo height={44} dark />
          </View>
          <Segmented options={LANGS} value={lang} onChange={(l: Lang) => { setLang(l); ctl.update({ lang: l }); }} />
          <SwipeCard>
            <Text style={[T.big, W, { textAlign: "center", marginTop: 40, fontSize: 36, lineHeight: 40, letterSpacing: -1 }]}>{t("onb2.welcomeTitle")}</Text>
            <Text style={[T.mut, W2, { textAlign: "center", marginTop: 12, marginBottom: 22, fontSize: 17, lineHeight: 24 }]}>{t("onb2.welcomeBody")}</Text>
          </SwipeCard>
          {dots}
          <Btn label={t("onb2.go")} variant="yellow" onPress={() => setStep(1)} />
        </Screen>
      );
    if (step === 1)
      return (
        <Screen>
          <SwipeCard>
            <Text style={{ fontSize: 56, marginTop: 40 }}>🚗</Text>
            <Text style={[T.big, W, { marginTop: 12, fontSize: 32, lineHeight: 36, letterSpacing: -1 }]}>{t("onb2.driveTitle")}</Text>
            <Text style={[T.mut, W2, { marginTop: 12, fontSize: 17, lineHeight: 24 }]}>{t("onb2.driveBody")}</Text>
          </SwipeCard>
          {dots}
          <Btn label={t("onb2.next")} variant="yellow" onPress={() => setStep(2)} />
        </Screen>
      );
    if (step === 2)
      return (
        <Screen>
          <SwipeCard>
            <Text style={[T.big, W, { marginTop: 40, fontSize: 32, lineHeight: 36, letterSpacing: -1 }]}>{t("onb2.permTitle")}</Text>
            <Card style={[G, { marginTop: 16 }]}>
              {([["📍", "onb2.permLoc"], ["🏃", "onb2.permAct"], ["🔵", "onb2.permBt"], ["🔔", "onb2.permNotif"]] as const).map(([ic, k]) => (
                <View key={k} style={{ flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 6 }}>
                  <Badge text={ic} />
                  <Text style={[T.body, W, { flex: 1 }]}>{t(k)}</Text>
                </View>
              ))}
            </Card>
            <Text style={[T.small, W2, { marginTop: 12 }]}>{t("onb2.permWhy")}</Text>
          </SwipeCard>
          {dots}
          <Btn label={t("onb2.allow")} variant="yellow" onPress={allow} disabled={working} />
          <Btn label={t("onb2.notNow")} variant="outline" onPress={decline} />
        </Screen>
      );
    if (step === 3)
      return (
        <Screen>
          <Text style={[T.big, W, { marginTop: 40, fontSize: 32, lineHeight: 36, letterSpacing: -1 }]}>{t("onb2.carTitle")}</Text>
          <Text style={[T.mut, W2, { marginTop: 8, marginBottom: 16, fontSize: 16 }]}>{t("onb2.carBody")}</Text>
          <TextInput
            accessibilityLabel={t("account.plateLabel")}
            style={[inputStyle.input, { fontSize: 24, letterSpacing: 3, textAlign: "center", fontWeight: "800" }]}
            placeholderTextColor={PLACEHOLDER} placeholder="ABC 123"
            autoCapitalize="characters"
            value={plate.toUpperCase()}
            onChangeText={(v) => { setPlate(v); setErr(null); }}
          />
          {err && <Text style={[T.body, { color: C.yellow, marginTop: 8 }]}>{err}</Text>}
          <Card style={[G, { marginTop: 14 }]}>
            <Text style={[T.b, W, { marginBottom: 8 }]}>{t("gate.title")}</Text>
            <VehicleForm value={veh} onChange={setVeh} />
          </Card>
          <View style={{ height: 14 }} />
          {dots}
          <Btn label={t("onb2.saveCar")} variant="yellow" onPress={saveCar} />
          <Btn label={t("onb2.later")} variant="outline" onPress={() => setStep(4)} />
        </Screen>
      );
    if (step === 4)
      return (
        <Screen>
          <Text style={[T.big, W, { marginTop: 40, fontSize: 32, lineHeight: 36, letterSpacing: -1 }]}>{t("onb2.appTitle")}</Text>
          <Text style={[T.mut, W2, { marginTop: 8, marginBottom: 8, fontSize: 16 }]}>{t("onb2.appBody")}</Text>
          <OperatorPicker ctl={ctl} onPick={() => setStep(5)} />
          <View style={{ height: 14 }} />
          {dots}
          <Btn label={t("onb2.appNone")} variant="outline" onPress={() => setStep(5)} />
        </Screen>
      );
    return (
      <Screen>
        <SwipeCard>
          <Text style={{ fontSize: 56, marginTop: 60 }}>✅</Text>
          <Text style={[T.big, W, { marginTop: 12, fontSize: 34, lineHeight: 38, letterSpacing: -1 }]}>{t("onb2.doneTitle")}</Text>
          <Text style={[T.mut, W2, { marginTop: 12, fontSize: 17, lineHeight: 24 }]}>{t("onb2.doneBody")}</Text>
        </SwipeCard>
        {dots}
        <Btn label={t("onb2.open")} variant="yellow" onPress={onDone} />
      </Screen>
    );
  }
}

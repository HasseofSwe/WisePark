import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import * as Location from "expo-location";
import { OPERATORS } from "../../../packages/core/src/index.ts";
import { LANGS, useT, type Lang } from "../i18n";
import type { Ctl } from "../ctl";
import { ensureNotificationPermission } from "../reminders";
import { Logo } from "../ui/Logo";
import { Badge, Btn, C, Card, Screen, Segmented, T, isDark } from "../ui/kit";
import { VehicleForm } from "../ui/VehicleForm";
import { Swipe, SwipeCard } from "../ui/Swipe";
import type { VehicleInfo } from "../store";
import { PLACEHOLDER, s as inputStyle } from "./styles";

export function Onboarding({ ctl, onDone }: { ctl: Ctl; onDone: () => void }) {
  const { t, lang, setLang } = useT();
  const [step, setStep] = useState(0);
  const [plate, setPlate] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [veh, setVeh] = useState<VehicleInfo>({ vehicle: "personbil", prh: false, boende: null });

  const dots = (
    <View style={{ flexDirection: "row", gap: 6, justifyContent: "center", marginBottom: 14 }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} style={{ width: i === step ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === step ? C.blue : C.toggleOff }} />
      ))}
    </View>
  );

  const savePlate = () => {
    const p = plate.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-Z0-9]{2,7}$/.test(p)) return setErr(t("err.plate"));
    setErr(null);
    ctl.update({ cars: ctl.st.cars.some((c) => c.plate === p) ? ctl.st.cars : [...ctl.st.cars, { plate: p }], selectedPlate: p });
    setStep(2);
  };
  const saveVehicle = () => {
    const info = { ...veh, boende: veh.boende || null };
    const st = ctl.st;
    ctl.update({ vehicleDefault: info, cars: st.cars.map((c) => (c.plate === st.selectedPlate ? { ...c, ...info } : c)) });
    setStep(3);
  };
  // Swiping left = same as "Nästa" (an empty plate is skipped, a typed one is checked); right = back.
  // The last step needs a tap, because it asks for permissions.
  const next = [() => setStep(1), () => (plate.trim() ? savePlate() : (setErr(null), setStep(2))), saveVehicle, () => setStep(4), undefined][step];
  const back = step > 0 ? () => { setErr(null); setStep(step - 1); } : undefined;

  return (
    <Swipe onNext={next} onBack={back}>
      {renderStep()}
    </Swipe>
  );

  function renderStep() {
    if (step === 0)
      return (
        <Screen>
          <View style={{ alignItems: "center", marginTop: 30, marginBottom: 18 }}>
            <Logo height={44} dark={isDark()} />
          </View>
          <Segmented options={LANGS} value={lang} onChange={(l: Lang) => { setLang(l); ctl.update({ lang: l }); }} />
          <SwipeCard>
            <Text style={[T.big, { textAlign: "center", marginTop: 24 }]}>{t("onb.title")}</Text>
            <Text style={[T.mut, { textAlign: "center", marginTop: 6, marginBottom: 18 }]}>{t("onb.sub")}</Text>
            <Card>
              {(["onb.step1", "onb.step2", "onb.step3"] as const).map((k, i) => (
                <View key={k} style={{ flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 8 }}>
                  <Badge text={String(i + 1)} tone={i === 0 ? "yellow" : "blue"} />
                  <Text style={[T.body, { flex: 1 }]}>{t(k)}</Text>
                </View>
              ))}
            </Card>
          </SwipeCard>
          {dots}
          <Btn label={t("onb.start")} variant="yellow" onPress={() => setStep(1)} />
        </Screen>
      );

    if (step === 1)
      return (
        <Screen>
          <SwipeCard>
            <Text style={[T.big, { marginTop: 40 }]}>{t("onb.carTitle")}</Text>
            <Text style={[T.mut, { marginTop: 6, marginBottom: 16 }]}>{t("onb.carSub")}</Text>
            <Text style={[T.small, { fontWeight: "700", marginBottom: 6 }]}>{t("account.plateLabel")}</Text>
            <TextInput
              accessibilityLabel={t("account.plateLabel")}
              style={[inputStyle.input, { fontSize: 24, letterSpacing: 3, textAlign: "center", fontWeight: "800" }]}
              placeholderTextColor={PLACEHOLDER} placeholder="ABC 123"
              autoCapitalize="characters"
              autoFocus
              value={plate.toUpperCase()}
              onChangeText={setPlate}
            />
            {err && <Text style={[T.body, { color: C.red, marginTop: 8 }]}>{err}</Text>}
            <View style={{ height: 14 }} />
          </SwipeCard>
          {dots}
          <Btn label={t("onb.next")} onPress={savePlate} />
          <Btn label={t("onb.skip")} variant="grey" onPress={() => setStep(2)} />
        </Screen>
      );

    if (step === 2)
      return (
        <Screen>
          <SwipeCard>
            <Text style={[T.big, { marginTop: 40 }]}>{t("veh.title")}</Text>
            <Text style={[T.mut, { marginTop: 6, marginBottom: 16 }]}>{t("veh.sub")}</Text>
            <VehicleForm value={veh} onChange={setVeh} />
            <View style={{ height: 14 }} />
          </SwipeCard>
          {dots}
          <Btn label={t("onb.next")} onPress={saveVehicle} />
        </Screen>
      );

    if (step === 3)
      return (
        <Screen>
          <SwipeCard>
            <Text style={[T.big, { marginTop: 40 }]}>{t("op.title")}</Text>
            <Text style={[T.mut, { marginTop: 6, marginBottom: 16 }]}>{t("op.body")}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
              {OPERATORS.map((op) => {
                const on = ctl.st.operatorId === op.id;
                return (
                  <Pressable
                    key={op.id}
                    onPress={() => ctl.update({ operatorId: op.id })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={{ width: "47%", minHeight: 64, borderRadius: 16, borderWidth: 2, borderColor: on ? C.blue : C.border, backgroundColor: on ? C.selected : C.field, alignItems: "center", justifyContent: "center" }}
                  >
                    <Text style={{ fontWeight: "800", fontSize: 16, color: C.navy }}>{op.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </SwipeCard>
          {dots}
          <Btn label={t("onb.next")} onPress={() => setStep(4)} />
          <Btn label={t("onb.noApp")} variant="grey" onPress={() => { ctl.update({ operatorId: null }); setStep(4); }} />
        </Screen>
      );

    return (
      <Screen>
        <SwipeCard>
          <Text style={[T.big, { marginTop: 40 }]}>{t("onb.permTitle")}</Text>
          <Card style={{ marginTop: 16 }}>
            <View style={{ flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 6 }}>
              <Badge text="📍" />
              <Text style={[T.body, { flex: 1 }]}>{t("onb.permLoc")}</Text>
            </View>
            <View style={{ flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 6 }}>
              <Badge text="🔔" />
              <Text style={[T.body, { flex: 1 }]}>{t("onb.permNotif")}</Text>
            </View>
          </Card>
        </SwipeCard>
        {dots}
        <Btn
          label={t("onb.allow")}
          variant="yellow"
          onPress={async () => {
            await Location.requestForegroundPermissionsAsync().catch(() => null);
            await ensureNotificationPermission().catch(() => false);
            onDone();
          }}
        />
        <Btn label={t("onb.later")} variant="grey" onPress={onDone} />
      </Screen>
    );
  }
}

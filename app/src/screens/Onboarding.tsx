import { useState } from "react";
import { Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import { LANGS, useT, type Lang } from "../i18n";
import type { Ctl } from "../ctl";
import { driveWatchAvailable, enableDriveWatch, ensureBackgroundLocation } from "../drive-watch";
import { ensureNotificationPermission } from "../reminders";
import { Logo } from "../ui/Logo";
import { Badge, Btn, C, Card, Screen, Segmented, T, isDark } from "../ui/kit";
import { Swipe, SwipeCard } from "../ui/Swipe";

/** Onboarding is always dark (brand navy): white text, translucent cards. */
const W = { color: "#ffffff" };
const W2 = { color: "rgba(255,255,255,0.8)" };
const G = { backgroundColor: "rgba(255,255,255,0.08)", shadowOpacity: 0 };

export function Onboarding({ ctl, onDone }: { ctl: Ctl; onDone: () => void }) {
  const { t, lang, setLang } = useT();
  const [step, setStep] = useState(0);

  const dots = (
    <View style={{ flexDirection: "row", gap: 6, justifyContent: "center", marginBottom: 14 }}>
      {[0, 1].map((i) => (
        <View key={i} style={{ width: i === step ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === step ? C.yellow : "rgba(255,255,255,0.3)" }} />
      ))}
    </View>
  );

  const next = [() => setStep(1), undefined][step];
  const back = step > 0 ? () => setStep(step - 1) : undefined;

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
            <Text style={[T.big, W, { textAlign: "center", marginTop: 24, fontSize: 34, lineHeight: 38, letterSpacing: -1 }]}>{t("onb.title")}</Text>
            <Text style={[T.mut, W2, { textAlign: "center", marginTop: 8, marginBottom: 22, fontSize: 16 }]}>{t("onb.sub")}</Text>
            <Card style={G}>
              {(["onb.step1", "onb.step2", "onb.step3"] as const).map((k, i) => (
                <View key={k} style={{ flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 8 }}>
                  <Badge text={String(i + 1)} tone={i === 0 ? "yellow" : "blue"} />
                  <Text style={[T.body, W, { flex: 1 }]}>{t(k)}</Text>
                </View>
              ))}
            </Card>
          </SwipeCard>
          {dots}
          <Btn label={t("onb.start")} variant="yellow" onPress={() => setStep(1)} />
        </Screen>
      );

    return (
      <Screen>
        <SwipeCard>
          <Text style={[T.big, W, { marginTop: 40, fontSize: 32, lineHeight: 36, letterSpacing: -1 }]}>{t("onb.permTitle")}</Text>
          <Card style={[G, { marginTop: 16 }]}>
            <View style={{ flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 6 }}>
              <Badge text="📍" />
              <Text style={[T.body, W, { flex: 1 }]}>{t("onb.permLoc")}</Text>
            </View>
            <View style={{ flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 6 }}>
              <Badge text="🔔" />
              <Text style={[T.body, W, { flex: 1 }]}>{t("onb.permNotif")}</Text>
            </View>
            {driveWatchAvailable() && (
              <View style={{ flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 6 }}>
                <Badge text="🚗" />
                <Text style={[T.body, W, { flex: 1 }]}>{t("onb.permDrive")}</Text>
              </View>
            )}
          </Card>
        </SwipeCard>
        {dots}
        <Btn
          label={t("onb.allow")}
          variant="yellow"
          onPress={async () => {
            await Location.requestForegroundPermissionsAsync().catch(() => null);
            await ensureNotificationPermission().catch(() => false);
            if (driveWatchAvailable() && (await enableDriveWatch())) { ctl.update({ detectParking: true }); await ensureBackgroundLocation(); }
            onDone();
          }}
        />
        <Btn label={t("onb.later")} variant="outline" onPress={onDone} />
      </Screen>
    );
  }
}

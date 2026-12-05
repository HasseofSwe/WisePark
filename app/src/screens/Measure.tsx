import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { measured, SPACING_RULES, type HazardKind } from "../../../packages/core/src/index.ts";
import { arDrop, arReset, arSupported, ArView, useAr } from "../ar";
import { useT, type Key } from "../i18n";
import type { Ctl } from "../ctl";
import { AnswerBox, Btn, C, Card, LinkBtn, Screen, Segmented, T, TopBar } from "../ui/kit";
import { HelpButton } from "../ui/Help";

const KINDS: HazardKind[] = ["crossing", "junction", "bus_stop"];

/** Measure car → crossing with the camera (AR). */
export function Measure({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  const [ok, setOk] = useState<null | boolean>(null);
  const [noCam, setNoCam] = useState(false);
  const ar = useAr();
  const kind = ctl.measureKind;
  const limit = SPACING_RULES[kind].limitM;
  const back = () => { arReset(); ctl.go("spacing"); };

  useEffect(() => {
    arReset();
    let live = true;
    (async () => {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        if (live) { setNoCam(true); setOk(false); }
        return;
      }
      const sup = await arSupported();
      if (live) setOk(sup);
    })();
    return () => { live = false; arReset(); };
  }, []);

  if (ok !== true)
    return (
      <Screen top={<TopBar title={t("ar.title")} onBack={back} right={<HelpButton topic="ar" />} />}>
        <Card>
          {ok === null ? <ActivityIndicator color={C.blue} /> : <Text style={T.body}>{noCam ? t("ar.noCamera") : t("ar.unsupported")}</Text>}
          {ok === false && <LinkBtn label={t("sp.rules")} onPress={back} />}
        </Card>
      </Screen>
    );

  const what = t(`sp.what.${kind}` as Key);
  const res = ar.points.length === 2 ? measured(ar.points[0], ar.points[1], limit) : null;
  const good = res ? res.missingM === 0 : false;
  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <ArView style={StyleSheet.absoluteFill} />
      <View style={s.top} pointerEvents="box-none">
        <TopBar title={<Text style={{ fontSize: 18, fontWeight: "800", color: C.navy }}>{t("ar.title")}</Text>} onBack={back} right={<HelpButton topic="ar" />} />
        <View style={{ paddingHorizontal: 14, paddingBottom: 10 }}>
          <Segmented<HazardKind> options={KINDS.map((k) => ({ id: k, label: t(`sp.what.${k}` as Key).replace(/^(the |)/, "").replace(/^./, (c) => c.toUpperCase()) }))} value={kind} onChange={(k) => { ctl.setMeasureKind(k); arReset(); }} />
        </View>
      </View>
      {!res && (
        <View pointerEvents="none" style={s.aimWrap}>
          <View style={[s.aim, { borderColor: ar.aim ? C.yellow : "rgba(255,255,255,0.6)" }]} />
        </View>
      )}
      <View style={s.panel}>
        {res ? (
          <>
            <AnswerBox
              tone={good ? "ok" : "no"}
              label={good ? t("ar.okLabel") : t("ar.noLabel")}
              big={t("ar.big", { m: res.distanceM.toFixed(1).replace(".", ",") })}
              sub={good ? t("ar.okSub", { limit }) : t("ar.noSub", { limit, miss: res.missingM.toFixed(1).replace(".", ",") })}
            />
            <Text style={[T.small, { marginTop: 8 }]}>{t("ar.note")}</Text>
            <Btn label={t("ar.again")} variant="yellow" onPress={arReset} />
          </>
        ) : (
          <>
            <Text style={T.body}>{!ar.aim ? t("ar.searching") : ar.points.length === 0 ? t("ar.stepA") : t("ar.stepB", { what })}</Text>
            <Btn label={t("ar.set")} variant="yellow" disabled={!ar.aim} onPress={arDrop} />
          </>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  top: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: "rgba(244,246,249,0.92)" },
  aimWrap: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  aim: { width: 34, height: 34, borderRadius: 17, borderWidth: 3 },
  panel: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "#fff", borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, paddingBottom: 24 },
});

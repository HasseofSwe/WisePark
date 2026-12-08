import { useState } from "react";
import { ActivityIndicator, Image, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { carLimit, carVerdict, type CarItemKind } from "../../../packages/core/src/index.ts";
import { checkCar, type CarCheckResponse, type PhotoAiResult } from "../photo-ai";
import { useT, type Key } from "../i18n";
import type { Ctl } from "../ctl";
import { AnswerBox, Btn, C, Card, LinkBtn, Screen, T, TopBar } from "../ui/kit";

interface Shot { uri: string; ai: PhotoAiResult<CarCheckResponse> | null }

/** "Fota bilen": Claude judges where the car stands. A warning, never a guarantee. */
export function CarPhoto({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const [shot, setShot] = useState<Shot | null>(null);
  const [noCam, setNoCam] = useState(false);
  const back = () => (shot ? setShot(null) : ctl.go("spacing"));

  async function take(fromCamera: boolean) {
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      setNoCam(!perm.granted);
      if (!perm.granted) return;
    }
    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    const a = res.canceled ? null : res.assets[0];
    if (!a) return;
    setShot({ uri: a.uri, ai: null });
    const place = ctl.st.active?.parkedAt ?? ctl.spacing.check?.at ?? ctl.parkCheck?.fix ?? ctl.here?.fix;
    const nearby = ctl.spacing.check?.hazards ?? [];
    const ai = await checkCar({ uri: a.uri, width: a.width, height: a.height }, place ? { lat: place.lat, lng: place.lng } : undefined, nearby, lang);
    setShot((cur) => (cur && cur.uri === a.uri ? { ...cur, ai } : cur));
  }

  if (!shot)
    return (
      <Screen top={<TopBar title={t("car.title")} onBack={back} />}>
        <Card style={{ backgroundColor: C.ink }}>
          <Text style={{ color: "#fff", fontSize: 15, lineHeight: 21 }}>{t("car.intro")}</Text>
          <Btn label={t("car.take")} variant="yellow" onPress={() => take(true)} />
          <LinkBtn label={t("car.pick")} color="#fff" onPress={() => take(false)} />
          {noCam && <Text style={{ color: C.yellow, marginTop: 8 }}>{t("sign.noCamera")}</Text>}
        </Card>
        <Text style={[T.small, { textAlign: "center" }]}>{t("car.note")}</Text>
      </Screen>
    );

  const ai = shot.ai;
  const res = ai?.ok ? ai.data : null;
  const v = res ? carVerdict(res.check, (ctl.spacing.check?.hazards ?? []).map((h) => ({ kind: h.kind, distanceM: h.distanceM }))) : null;
  const measure = (k: CarItemKind) => {
    ctl.setMeasureKind(k === "junction" || k === "bus_stop" ? k : "crossing");
    ctl.go("measure");
  };
  return (
    <Screen top={<TopBar title={t("car.title")} onBack={back} />}>
      <Image source={{ uri: shot.uri }} style={{ width: "100%", height: 260, borderRadius: 18, backgroundColor: C.grey, marginBottom: 12 }} resizeMode="cover" />
      <Card>
        {!ai && (
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            <ActivityIndicator color={C.blue} />
            <Text style={T.mut}>{t("car.checking")}</Text>
          </View>
        )}
        {ai && !ai.ok && <Text style={T.body}>{ai.error === "quota" ? t("car.quota") : t("car.failed")}</Text>}
        {res && v && (
          v.verdict === "unreadable" ? (
            <AnswerBox tone="warn" label={t("car.unreadableLabel")} big={t("car.unreadableBig")} sub={res.check.problem ?? undefined} />
          ) : (
            <AnswerBox
              tone={v.verdict === "ok" ? "info" : v.verdict === "move" ? "no" : "warn"}
              label={t(v.verdict === "ok" ? "car.okLabel" : v.verdict === "move" ? "car.moveLabel" : "car.unsureLabel")}
              big={v.verdict === "ok" ? t("car.okBig") : v.conflict ? t("car.conflictBig") : v.worst?.text || res.check.summary}
              sub={v.verdict === "ok" ? res.check.summary : v.conflict ? (v.conflict.photoM === null ? t("car.conflictNoPhoto", { map: v.conflict.mapM, what: t(`sp.what.${v.conflict.kind}` as Key) }) : t("car.conflict", { map: v.conflict.mapM, what: t(`sp.what.${v.conflict.kind}` as Key), photo: v.conflict.photoM })) : v.worst?.text && res.check.summary !== v.worst.text ? res.check.summary : undefined}
            />
          )
        )}
        {ai && v?.verdict !== "ok" && <Btn label={t("sp.measure")} variant="yellow" onPress={() => measure(v?.worst?.kind ?? "crossing")} />}
        {ai && <LinkBtn label={t("car.retake")} onPress={() => take(true)} />}
      </Card>

      {res && res.check.items.length > 0 && (
        <Card>
          <Text style={[T.h3, { marginBottom: 4 }]}>{t("car.checked")}</Text>
          {res.check.items.map((i, n) => {
            const lim = carLimit(i.kind);
            const bad = i.status === "problem" || (lim !== null && i.estimate_m !== null && i.estimate_m < lim && i.status !== "not_seen");
            const mark = bad ? "!" : i.status === "unsure" ? "?" : i.status === "not_seen" ? "–" : "✓";
            const bg = bad ? C.red : i.status === "unsure" ? C.warnBar : i.status === "not_seen" ? "#9aa4b2" : C.green;
            return (
              <View key={n} style={{ flexDirection: "row", gap: 10, paddingVertical: 8, borderTopWidth: n ? 1 : 0, borderTopColor: C.line }}>
                <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: bg, alignItems: "center", justifyContent: "center", marginTop: 1 }}>
                  <Text style={{ color: "#fff", fontWeight: "900", fontSize: 13 }}>{mark}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={T.b}>{t(`car.k.${i.kind}` as Key)}</Text>
                  <Text style={T.small}>{i.status === "not_seen" && !i.text ? t("car.notSeen") : i.text}</Text>
                </View>
              </View>
            );
          })}
        </Card>
      )}
      <Text style={[T.small, { textAlign: "center" }]}>
        {t("car.note")}{res ? ` ${t("car.left", { n: res.left })}` : ""}
      </Text>
    </Screen>
  );
}

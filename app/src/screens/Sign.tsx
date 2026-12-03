import { useState } from "react";
import { ActivityIndicator, Image, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { answerFor } from "../answer";
import type { CheckResult } from "../api";
import { useT } from "../i18n";
import { deletePhoto } from "../photos";
import type { Ctl } from "../ctl";
import { AnswerBox, Btn, C, Card, Chip, LinkBtn, Row, Screen, T, TopBar } from "../ui/kit";

/** Photograph the sign. After the photo, only that sign and what applies there are shown. */
export function Sign({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const loc = lang === "sv" ? "sv-SE" : "en-GB";
  const photos = ctl.st.signPhotos;
  const [noCam, setNoCam] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ id: string; check: CheckResult | null } | null>(null);
  const home = () => ctl.showTab("home");

  async function take(fromCamera: boolean) {
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      setNoCam(!perm.granted);
      if (!perm.granted) return;
    }
    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.6 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.6 });
    if (res.canceled || !res.assets[0]) return;
    setBusy(true);
    try {
      const check = await ctl.addSignPhoto(res.assets[0].uri);
      setResult({ id: "latest", check });
    } finally {
      setBusy(false);
    }
  }

  const shown = result ? photos[0] : null;
  if (shown && result) {
    const chk = result.check;
    const a = chk?.assessment ?? null;
    const ans = answerFor(a, lang, t, Date.now(), { unclear: chk?.unclear, reason: chk && chk.match.confidence !== "high" ? chk.match.reason : undefined });
    const street = shown.street ?? chk?.streetName ?? t("sign.title");
    return (
      <Screen top={<TopBar title={street} onBack={() => setResult(null)} />}>
        <Image source={{ uri: shown.uri }} style={{ width: "100%", height: 340, borderRadius: 18, backgroundColor: C.grey, marginBottom: 12 }} resizeMode="cover" />
        <Card>
          <Text style={[T.h3, { marginBottom: 8 }]}>{t("sign.result")}</Text>
          {(a?.zoneCode || chk?.source === "demo") && (
            <View style={{ flexDirection: "row", gap: 6, marginBottom: 8 }}>
              {a?.zoneCode && <Chip label={a.zoneCode} />}
              {chk?.source === "demo" && <Chip label={t("home.demoRules")} tone="yellow" />}
            </View>
          )}
          <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={ans.sub} />
          {!ctl.st.active && a?.allowedNow && <Btn label={t("sign.parkHere")} variant="yellow" onPress={ctl.iParked} disabled={ctl.busy} />}
          {ctl.st.active && <Text style={[T.small, { marginTop: 8 }]}>{t("sign.savedActive", { street: ctl.st.active.street })}</Text>}
          <LinkBtn label={t("sign.retake")} onPress={() => take(true)} />
        </Card>
        <Text style={[T.small, { textAlign: "center" }]}>
          {t("sign.savedProof")} {chk?.source === "ltf" ? t("zone.sourceLtf") : ""}
        </Text>
      </Screen>
    );
  }

  return (
    <Screen top={<TopBar title={t("sign.title")} onBack={home} />}>
      <Card style={{ backgroundColor: C.navy }}>
        <Text style={{ color: "#fff", fontSize: 15, lineHeight: 21 }}>{t("sign.intro")}</Text>
        <Btn label={t("sign.take")} variant="yellow" onPress={() => take(true)} disabled={busy} />
        <LinkBtn label={t("sign.pick")} color="#fff" onPress={() => take(false)} />
        {busy && <ActivityIndicator color={C.yellow} style={{ marginTop: 8 }} />}
        {noCam && <Text style={{ color: C.yellow, marginTop: 8 }}>{t("sign.noCamera")}</Text>}
      </Card>

      <Card>
        <Text style={T.h3}>{t("sign.history")}</Text>
        {photos.length === 0 && <Text style={T.mut}>{t("sign.empty")}</Text>}
        {photos.slice(0, 20).map((p, i) => (
          <Row key={p.id} first={i === 0}>
            <Image source={{ uri: p.uri }} style={{ width: 56, height: 56, borderRadius: 10, backgroundColor: C.grey }} />
            <View style={{ flex: 1 }}>
              <Text style={T.b}>{p.street ?? "—"}</Text>
              <Text style={T.small}>{new Date(p.at).toLocaleString(loc, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</Text>
            </View>
            <Text style={[T.small, { color: C.red }]} onPress={() => { deletePhoto(p.uri); ctl.update({ signPhotos: photos.filter((x) => x.id !== p.id) }); }}>{t("sign.remove")}</Text>
          </Row>
        ))}
      </Card>
    </Screen>
  );
}

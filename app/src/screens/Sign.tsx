import { useState } from "react";
import { Image, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useT } from "../i18n";
import { deletePhoto } from "../photos";
import type { Ctl } from "../ctl";
import { Btn, C, Card, Row, Screen, T, TopBar } from "../ui/kit";

export function Sign({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const loc = lang === "sv" ? "sv-SE" : "en-GB";
  const photos = ctl.st.signPhotos;
  const last = photos[0];
  const [noCam, setNoCam] = useState(false);

  async function take(fromCamera: boolean) {
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      setNoCam(!perm.granted);
      if (!perm.granted) return;
    }
    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.6 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.6 });
    if (!res.canceled && res.assets[0]) await ctl.addSignPhoto(res.assets[0].uri);
  }

  return (
    <Screen top={<TopBar title={t("sign.title")} />}>
      <Card style={{ backgroundColor: C.navy }}>
        <Text style={{ color: "#fff", fontSize: 15, lineHeight: 21 }}>{t("sign.intro")}</Text>
        <Btn label={t("sign.take")} variant="yellow" onPress={() => take(true)} />
        <Btn label={t("sign.pick")} variant="grey" onPress={() => take(false)} />
        {noCam && <Text style={{ color: C.yellow, marginTop: 8 }}>{t("sign.noCamera")}</Text>}
      </Card>

      {last && (
        <Card>
          <Image source={{ uri: last.uri }} style={{ width: "100%", height: 260, borderRadius: 14, backgroundColor: C.grey }} resizeMode="cover" />
          <Text style={[T.b, { marginTop: 10 }]}>
            {last.sessionId && last.street ? t("sign.savedActive", { street: last.street }) : t("sign.saved")}
          </Text>
          <Text style={T.small}>{new Date(last.at).toLocaleString(loc, { weekday: "short", hour: "2-digit", minute: "2-digit" })}{last.street ? ` · ${last.street}` : ""}</Text>
          <View style={{ backgroundColor: C.yellowSoft, borderRadius: 12, padding: 12, marginTop: 10 }}>
            <Text style={T.body}>{t("sign.readSoon")}</Text>
          </View>
        </Card>
      )}

      <Card>
        <Text style={T.h3}>{t("sign.history")}</Text>
        {photos.length === 0 && <Text style={T.mut}>{t("sign.empty")}</Text>}
        {photos.slice(1, 20).map((p, i) => (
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

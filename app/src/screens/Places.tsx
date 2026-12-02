import { useState } from "react";
import { Platform, Text, TextInput, View } from "react-native";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { Badge, Btn, C, Card, Row, Screen, T, Toggle, TopBar } from "../ui/kit";
import { s as inputStyle } from "./styles";

export function Places({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);

  return (
    <Screen top={<TopBar title={t("places.title")} onBack={() => ctl.showTab("home")} />}>
      <Card style={{ backgroundColor: C.navy }}>
        <Text style={{ color: "#fff", fontWeight: "800", fontSize: 16 }}>{t("places.auto")}</Text>
        <Text style={{ color: "#fff", opacity: 0.8, fontSize: 14, lineHeight: 20 }}>{t("places.intro")}</Text>
      </Card>
      <Card>
        {ctl.st.places.length === 0 && <Text style={T.mut}>{t("places.empty")}</Text>}
        {ctl.st.places.map((p, i) => (
          <Row key={p.id} first={i === 0}>
            <Badge text={p.name.slice(0, 1).toUpperCase()} />
            <View style={{ flex: 1 }}>
              <Text style={T.b}>{p.name}</Text>
              <Text style={T.small}>{p.auto ? t("places.auto") : t("places.manual")}</Text>
              <Text style={[T.small, { color: C.red }]} onPress={() => ctl.setPlace(p.id, null)}>{t("places.remove")}</Text>
            </View>
            <Toggle value={p.auto} onChange={(v) => ctl.setPlace(p.id, { auto: v })} label={t("places.auto")} />
          </Row>
        ))}
      </Card>
      {adding ? (
        <Card>
          <TextInput style={inputStyle.input} placeholder={t("places.name")} value={name} onChangeText={setName} autoFocus />
          <Btn
            label={t("common.save")}
            onPress={async () => {
              if (!name.trim()) return;
              await ctl.addPlaceHere(name.trim());
              setName("");
              setAdding(false);
            }}
            disabled={ctl.busy}
          />
          <Btn label={t("common.cancel")} variant="grey" onPress={() => setAdding(false)} />
        </Card>
      ) : (
        <Btn label={t("places.add")} variant="outline" onPress={() => setAdding(true)} />
      )}
      {Platform.OS !== "web" && !ctl.bgRunning && <Text style={[T.small, { marginTop: 12 }]}>{t("places.bgNote")}</Text>}
    </Screen>
  );
}

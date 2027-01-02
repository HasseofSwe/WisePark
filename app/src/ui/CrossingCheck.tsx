/** DEMO: "Du har parkerat nära en korsning. Står du minst 10 meter bort?" – a general reminder, no distance measuring. */
import { useState } from "react";
import { Text, View } from "react-native";
import { useT } from "../i18n";
import { Btn, C, Card, Icon, LinkBtn, T } from "./kit";

export function CrossingCheck() {
  const { t } = useT();
  const [ans, setAns] = useState<null | "yes" | "no">(null);
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  if (ans === "yes")
    return (
      <Card>
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          <Icon name="check" color={C.green} size={22} />
          <Text style={[T.body, { flex: 1 }]}>{t("xc.done")}</Text>
        </View>
      </Card>
    );
  if (ans === "no")
    return (
      <Card>
        <View accessibilityRole="alert" style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", padding: 12, borderRadius: 14, backgroundColor: C.yellowSoft }}>
          <Text style={{ fontSize: 18 }}>⚠️</Text>
          <Text style={[T.small, { flex: 1, color: C.navy }]}>
            <Text style={{ fontWeight: "800" }}>{t("xc.moveTitle")} </Text>
            {t("xc.moveBody")}
          </Text>
        </View>
        <Btn label={t("xc.moved")} variant="primary" onPress={() => setHidden(true)} />
        <LinkBtn label={t("xc.later")} color={C.mut} onPress={() => setHidden(true)} />
      </Card>
    );
  return (
    <Card>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
        <Icon name="warning" color={C.warnBar} size={24} />
        <Text style={[T.h3, { flex: 1, marginBottom: 0 }]}>{t("xc.title")}</Text>
      </View>
      <Text style={[T.mut, { marginTop: 6 }]}>{t("xc.body")}</Text>
      <Btn label={t("xc.yes")} variant="primary" onPress={() => setAns("yes")} />
      <Btn label={t("xc.no")} variant="outline" onPress={() => setAns("no")} />
    </Card>
  );
}

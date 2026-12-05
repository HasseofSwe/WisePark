import { Pressable, Text, View } from "react-native";
import { OPERATORS } from "../../../packages/core/src/index.ts";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { C, Card, Screen, T, TopBar } from "../ui/kit";
import { HelpButton } from "../ui/Help";

export function OperatorPicker({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  return (
    <Screen top={<TopBar title={t("account.operator")} onBack={() => ctl.go(null)} right={<HelpButton topic="operator" />} />}>
      <Card>
        <Text style={T.h3}>{t("op.title")}</Text>
        <Text style={[T.mut, { marginBottom: 12 }]}>{t("op.body")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {OPERATORS.map((op) => {
            const on = ctl.operator?.id === op.id;
            return (
              <Pressable
                key={op.id}
                onPress={() => ctl.pickOperator(op)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={{ width: "47%", minHeight: 64, borderRadius: 16, borderWidth: 2, borderColor: on ? C.blue : "#dbe2ec", backgroundColor: on ? "#eef4fd" : "#fff", alignItems: "center", justifyContent: "center", padding: 10 }}
              >
                <Text style={{ fontWeight: "800", fontSize: 16, color: C.navy }}>{op.name}</Text>
              </Pressable>
            );
          })}
        </View>
        {OPERATORS.filter((o) => o.note).map((o) => (
          <Text key={o.id} style={[T.small, { marginTop: 8 }]}>{o.name}: {o.id === "easypark" || o.id === "mobill" ? t(`op.note.${o.id}`) : o.note}</Text>
        ))}
      </Card>
    </Screen>
  );
}

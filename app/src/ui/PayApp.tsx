/** "Öppna din parkeringsapp": pick the app once, then one tap copies the zone code and opens it. */
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { OPERATORS, getOperator } from "../../../packages/core/src/index.ts";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { openOperatorApp } from "../operator-link";
import { Btn, C, LinkBtn, T } from "./kit";

export function PayApp({ ctl, zoneCode }: { ctl: Ctl; zoneCode?: string | null }) {
  const { t } = useT();
  const [changing, setChanging] = useState(false);
  const [copied, setCopied] = useState(false);
  const op = getOperator(ctl.st.operatorId);

  if (!op || changing)
    return (
      <View style={{ marginTop: 12 }}>
        <Text style={T.b}>{t("pay.pick")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
          {OPERATORS.map((o) => (
            <Pressable
              key={o.id}
              accessibilityRole="button"
              onPress={() => { ctl.update({ operatorId: o.id }); setChanging(false); }}
              style={{ width: "47%", minHeight: 44, borderRadius: 14, borderWidth: 2, borderColor: o.id === op?.id ? C.blue : C.border, backgroundColor: o.id === op?.id ? C.selected : C.field, alignItems: "center", justifyContent: "center" }}
            >
              <Text style={{ fontWeight: "800", color: C.navy }}>{o.name}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    );

  const open = async () => {
    if (zoneCode) {
      await Clipboard.setStringAsync(zoneCode).catch(() => {});
      setCopied(true);
    }
    await openOperatorApp(op, zoneCode);
  };
  return (
    <View>
      <Btn label={t("pay.open", { app: op.name })} variant="outline" onPress={open} />
      {zoneCode && <Text style={[T.small, { textAlign: "center" }]}>{copied ? t("pay.copied", { code: zoneCode }) : t("pay.willCopy", { code: zoneCode })}</Text>}
      <LinkBtn label={t("pay.change")} onPress={() => setChanging(true)} />
    </View>
  );
}

/** Pick the parking app once (stored on the account). Used in onboarding, the pay step and the profile. */
export function OperatorPicker({ ctl, onPick, dark }: { ctl: Ctl; onPick?: () => void; dark?: boolean }) {
  const cur = ctl.st.operatorId;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
      {OPERATORS.map((o) => (
        <Pressable
          key={o.id}
          accessibilityRole="button"
          accessibilityLabel={o.name}
          onPress={() => { ctl.update({ operatorId: o.id }); onPick?.(); }}
          style={{ width: "48%", minHeight: 52, borderRadius: 14, borderWidth: 2, borderColor: o.id === cur ? C.blue : C.border, backgroundColor: o.id === cur ? C.selected : C.field, alignItems: "center", justifyContent: "center" }}
        >
          <Text style={{ fontWeight: "800", color: C.navy }}>{o.name}</Text>
        </Pressable>
      ))}
    </View>
  );
}

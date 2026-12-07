import { Pressable, StyleSheet, Text, View } from "react-native";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { C, Card, Icon, Screen, T, TopBar, themed } from "../ui/kit";
import { HubRow } from "../ui/HubRow";

/** Kontrollera: photograph the sign first, then the checks of how the car stands. */
export function Check({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  return (
    <Screen top={<TopBar title={t("check.title")} />}>
      <Pressable onPress={() => ctl.showTab("sign")} accessibilityRole="button" style={({ pressed }) => [s.big, pressed && { opacity: 0.85 }]}>
        <View style={s.bigIc}><Icon name="camera" color={C.ink} size={30} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.bigT}>{t("sign.title")}</Text>
          <Text style={s.bigS}>{t("check.signSub")}</Text>
        </View>
      </Pressable>
      <Card>
        <HubRow first icon="ruler" title={t("sp.title")} sub={t("check.spacingSub")} onPress={() => ctl.go("spacing")} />
        <HubRow icon="locate" title={t("check.measure")} sub={t("check.measureSub")} onPress={() => ctl.go("measure")} />
        <HubRow icon="season" title={t("season.title")} sub={t("check.seasonSub")} onPress={() => ctl.go("season")} />
      </Card>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  big: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: C.yellow, borderRadius: 22, padding: 18, marginBottom: 14 },
  bigIc: { width: 56, height: 56, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.55)", alignItems: "center", justifyContent: "center" },
  bigT: { fontSize: 20, fontWeight: "900", color: C.ink },
  bigS: { fontSize: 14, color: C.ink, opacity: 0.8, marginTop: 2 },
}));

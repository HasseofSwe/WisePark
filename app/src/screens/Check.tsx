import { Pressable, StyleSheet, Text, View } from "react-native";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { C, Icon, Screen, T, TopBar, themed, type IconName } from "../ui/kit";
import { ProfileBtn } from "../ui/ProfileBtn";

/** Kontrollera: "Vad vill du kontrollera?" – three tasks instead of a list of tools. */
export function Check({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  const act = ctl.st.active;
  const task = (icon: IconName, title: string, sub: string, onPress: () => void, main?: boolean) => (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.task, pressed && { opacity: 0.85 }]}>
      <View style={[s.ic, main && { backgroundColor: C.yellow }]}><Icon name={icon} color={main ? C.ink : C.blue} size={26} /></View>
      <View style={{ flex: 1 }}>
        <Text style={s.t}>{title}</Text>
        <Text style={T.mut}>{sub}</Text>
      </View>
      <Text style={{ color: C.mut, fontSize: 22 }}>›</Text>
    </Pressable>
  );
  return (
    <Screen top={<TopBar title={t("check.title")} right={<ProfileBtn ctl={ctl} />} />}>
      <Text style={{ fontSize: 22, fontWeight: "900", color: C.navy }}>{t("check.ask")}</Text>
      <Text style={[T.mut, { marginBottom: 12 }]}>{act ? t("check.forCar", { street: act.street }) : t("check.forHere")}</Text>
      {task("camera", t("check.signTask"), t("check.signTaskSub"), () => ctl.showTab("sign"), true)}
      {task("car", t("sp.title"), t("check.spacingSub"), () => ctl.go("spacing"))}
      {task("calendar", t("up.title"), t("check.upcomingSub"), () => ctl.go("season"))}
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  task: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: C.card, borderRadius: 20, padding: 16, marginBottom: 10, minHeight: 80, shadowColor: C.ink, shadowOpacity: 0.06, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  ic: { width: 52, height: 52, borderRadius: 16, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" },
  t: { fontSize: 17, fontWeight: "800", color: C.navy },
}));

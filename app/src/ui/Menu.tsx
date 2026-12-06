import { Pressable, StyleSheet, Text, View } from "react-native";
import { useT, type Key } from "../i18n";
import type { Ctl, Overlay } from "../ctl";
import { C, Icon, type IconName, type Tab, themed } from "./kit";

type Item = { icon: IconName; label: Key; tab?: Tab; overlay?: Overlay };
const MAIN: Item[] = [
  { icon: "clock", label: "menu.active", tab: "active" },
  { icon: "camera", label: "menu.sign", tab: "sign" },
  { icon: "bookmark", label: "menu.places", tab: "places" },
  { icon: "ruler", label: "menu.spacing", overlay: "spacing" },
  { icon: "disc", label: "menu.pdisc", overlay: "pdisc" },
  { icon: "season", label: "menu.season", overlay: "season" },
  { icon: "history", label: "menu.history", tab: "history" },
];
const BOENDE: Item = { icon: "house", label: "menu.boende", overlay: "boende" };
const MORE: Item[] = [
  { icon: "phone", label: "menu.operator", overlay: "operator" },
  { icon: "user", label: "menu.account", tab: "account" },
  { icon: "bell", label: "menu.notif", tab: "notif" },
];

/** Round menu in the top-right corner, replacing the tab bar. */
export function Menu({ ctl, onClose }: { ctl: Ctl; onClose: () => void }) {
  const { t } = useT();
  const a = ctl.st.active;
  const endAt = a ? a.endAt ?? a.deadlineAt : null;
  const left = endAt ? Math.max(0, Math.round((endAt - Date.now()) / 60_000)) : null;
  const badge = !a ? null : left !== null ? t("menu.left", { time: left >= 1440 ? `${Math.floor(left / 1440)} d` : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` }) : t("menu.on");
  const open = (it: Item) => {
    onClose();
    if (it.tab) ctl.showTab(it.tab);
    else ctl.go(it.overlay ?? null);
  };
  const row = (it: Item) => (
    <Pressable key={it.label} onPress={() => open(it)} accessibilityRole="menuitem" style={({ pressed }) => [s.item, pressed && { backgroundColor: C.pressed }]}>
      <Icon name={it.icon} color={C.blue} />
      <Text style={s.label}>{t(it.label)}</Text>
      {it.tab === "active" && badge && <Text style={s.badge}>{badge}</Text>}
    </Pressable>
  );
  return (
    <Pressable style={[StyleSheet.absoluteFill, s.back]} onPress={onClose} accessibilityLabel={t("menu.close")}>
      <Pressable style={s.panel} onPress={() => {}} accessibilityRole="menu">
        {MAIN.map(row)}
        {ctl.st.cars.some((c) => c.boende != null) && row(BOENDE)}
        <View style={s.hr} />
        {MORE.map(row)}
      </Pressable>
    </Pressable>
  );
}

const s = themed(() => StyleSheet.create({
  back: { backgroundColor: "rgba(5,16,31,0.35)", zIndex: 50 },
  panel: { position: "absolute", top: 64, right: 12, width: 272, backgroundColor: C.card, borderRadius: 22, padding: 8, shadowColor: "#05101f", shadowOpacity: 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: 20 }, elevation: 12 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 14, minHeight: 48 },
  label: { fontSize: 15, fontWeight: "600", color: C.navy, flex: 1 },
  badge: { fontSize: 12, fontWeight: "700", color: C.green, backgroundColor: C.greenSoft, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2, overflow: "hidden" },
  hr: { height: 1, backgroundColor: C.line, marginVertical: 4, marginHorizontal: 8 },
}));

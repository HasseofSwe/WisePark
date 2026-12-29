import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useT, type Key } from "../i18n";
import type { Ctl, Overlay } from "../ctl";
import { C, Icon, type IconName, type Tab, themed } from "./kit";

export type TabGroup = "map" | "parking" | "sign" | "places" | "profile";
const TABS: { id: TabGroup; icon: IconName; label: Key; tab: Tab }[] = [
  { id: "map", icon: "map", label: "tabs.parking", tab: "home" },
  { id: "sign", icon: "camera", label: "tabs.sign", tab: "sign" },
  { id: "places", icon: "pin", label: "tabs.places", tab: "places" },
  { id: "profile", icon: "user", label: "tabs.profile", tab: "account" },
];

/** Which bottom tab a page belongs to; null = a profile page (no tab lit). */
export function groupOf(tab: Tab, overlay: Overlay): TabGroup | null {
  if (overlay === "zone" || overlay === "nearby") return "map";
  if (tab === "home") return "map";
  if (tab === "active") return "map";
  if (tab === "sign") return "sign";
  if (tab === "places") return "places";
  if (tab === "account" || tab === "about") return "profile";
  return null;
}

/** Four fixed tabs at the bottom: Karta, Min parkering, Kontrollera, Mina platser. */
export function TabBar({ ctl, current }: { ctl: Ctl; current: TabGroup | null }) {
  const { t } = useT();
  const on = !!ctl.st.active;
  const narrow = useWindowDimensions().width < 360; // 320 px: "Min parkering" ryms inte i 12 pt
  return (
    <View style={s.bar} accessibilityRole="tablist">
      {TABS.map((x) => {
        const sel = x.id === current;
        const color = sel ? C.blue : C.mut;
        return (
          <Pressable key={x.id} onPress={() => ctl.showTab(x.tab)} style={s.tab} accessibilityRole="tab" accessibilityState={{ selected: sel }} aria-selected={sel}>
            <View>
              <Icon name={x.icon} color={color} size={24} />
              {x.id === "parking" && on && <View style={s.dot} />}
            </View>
            <Text style={[s.label, narrow && { fontSize: 10.5 }, { color }, sel && { fontWeight: "800" }]} numberOfLines={1}>{x.id === "profile" ? "Profil" : t(x.label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  bar: { flexDirection: "row", backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 6, paddingBottom: 6 },
  tab: { flex: 1, paddingHorizontal: 2, alignItems: "center", gap: 3, minHeight: 52, justifyContent: "center" },
  label: { fontSize: 12, fontWeight: "600" },
  dot: { position: "absolute", top: -2, right: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: C.yellow, borderWidth: 2, borderColor: C.card },
}));

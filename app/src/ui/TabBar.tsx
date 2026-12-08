import { Pressable, StyleSheet, Text, View } from "react-native";
import { useT, type Key } from "../i18n";
import type { Ctl, Overlay } from "../ctl";
import { C, Icon, type IconName, type Tab, themed } from "./kit";

export type TabGroup = "map" | "parking" | "check" | "places";
const TABS: { id: TabGroup; icon: IconName; label: Key; tab: Tab }[] = [
  { id: "map", icon: "map", label: "tabs.map", tab: "home" },
  { id: "parking", icon: "clock", label: "tabs.parking", tab: "active" },
  { id: "check", icon: "camera", label: "tabs.check", tab: "check" },
  { id: "places", icon: "bookmark", label: "tabs.places", tab: "places" },
];

/** Which bottom tab a page belongs to; null = a profile page (no tab lit). */
export function groupOf(tab: Tab, overlay: Overlay): TabGroup | null {
  if (overlay === "pdisc" || overlay === "boende") return "parking";
  if (overlay === "spacing" || overlay === "measure" || overlay === "carphoto" || overlay === "season") return "check";
  if (overlay === "zone") return "map";
  if (overlay === "operator") return null;
  if (tab === "home") return "map";
  if (tab === "active" || tab === "history") return "parking";
  if (tab === "check" || tab === "sign") return "check";
  if (tab === "places") return "places";
  return null;
}

/** Four fixed tabs at the bottom: Karta, Min parkering, Kontrollera, Mina platser. */
export function TabBar({ ctl, current }: { ctl: Ctl; current: TabGroup | null }) {
  const { t } = useT();
  const on = !!ctl.st.active;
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
            <Text style={[s.label, { color }, sel && { fontWeight: "800" }]} numberOfLines={1}>{t(x.label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  bar: { flexDirection: "row", backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 6, paddingBottom: 6 },
  tab: { flex: 1, alignItems: "center", gap: 3, minHeight: 52, justifyContent: "center" },
  label: { fontSize: 12, fontWeight: "600" },
  dot: { position: "absolute", top: -2, right: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: C.yellow, borderWidth: 2, borderColor: C.card },
}));

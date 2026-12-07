import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useT, type Key } from "../i18n";
import type { Ctl, Overlay } from "../ctl";
import { C, Icon, isDark, type IconName, type Tab, themed } from "./kit";
import { Logo } from "./Logo";

type Item = { icon: IconName; label: Key; sub?: string | null; tab?: Tab; overlay?: Overlay };

/** The four tools people use most: big tiles at the top. */
const TILES: Item[] = [
  { icon: "camera", label: "menu.sign", tab: "sign" },
  { icon: "bookmark", label: "menu.places", tab: "places" },
  { icon: "ruler", label: "menu.spacingShort", overlay: "spacing" },
  { icon: "history", label: "menu.history", tab: "history" },
];

/**
 * Side panel from the right, covering about 90 % of the screen.
 * Top: what is going on now (ongoing parking). Then four big tiles, then
 * two short groups: reminders, and account/settings.
 */
export function Menu({ ctl, onClose }: { ctl: Ctl; onClose: () => void }) {
  const { t } = useT();
  const a = ctl.st.active;
  const endAt = a ? a.endAt ?? a.deadlineAt : null;
  const left = endAt ? Math.max(0, Math.round((endAt - Date.now()) / 60_000)) : null;
  const leftText = left === null ? null : left >= 1440 ? `${Math.floor(left / 1440)} d` : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;

  const open = (it: Item) => {
    onClose();
    if (it.tab) ctl.showTab(it.tab);
    else ctl.go(it.overlay ?? null);
  };

  const REMIND: Item[] = [
    { icon: "disc", label: "menu.pdisc", overlay: "pdisc" },
    { icon: "season", label: "menu.season", overlay: "season" },
    ...(ctl.st.cars.some((c) => c.boende != null) ? [{ icon: "house", label: "menu.boende", overlay: "boende" } as Item] : []),
    { icon: "bell", label: "menu.notif", tab: "notif" },
  ];
  const MINE: Item[] = [
    { icon: "user", label: "menu.account", sub: ctl.st.email ?? t("menu.notSignedIn"), tab: "account" },
    { icon: "phone", label: "menu.operator", sub: ctl.operator?.name ?? null, overlay: "operator" },
    { icon: "info", label: "menu.about", tab: "about" },
  ];

  const tile = (it: Item) => (
    <Pressable key={it.label} onPress={() => open(it)} accessibilityRole="menuitem" style={({ pressed }) => [s.tile, pressed && { backgroundColor: C.pressed }]}>
      <View style={s.tileIcon}><Icon name={it.icon} color={C.blue} size={26} /></View>
      <Text style={s.tileLabel} numberOfLines={2}>{t(it.label)}</Text>
    </Pressable>
  );
  const row = (it: Item, i: number) => (
    <Pressable key={it.label} onPress={() => open(it)} accessibilityRole="menuitem" style={({ pressed }) => [s.row, i > 0 && s.rowLine, pressed && { backgroundColor: C.pressed }]}>
      <Icon name={it.icon} color={C.blue} size={24} />
      <View style={{ flex: 1 }}>
        <Text style={s.rowLabel}>{t(it.label)}</Text>
        {it.sub ? <Text style={s.rowSub} numberOfLines={1}>{it.sub}</Text> : null}
      </View>
      <Icon name="chevron" color={C.mut} size={20} />
    </Pressable>
  );
  const group = (title: Key, items: Item[]) => (
    <View style={{ marginTop: 22 }}>
      <Text style={s.groupTitle}>{t(title)}</Text>
      <View style={s.group}>{items.map(row)}</View>
    </View>
  );

  return (
    <Pressable style={[StyleSheet.absoluteFill, s.back]} onPress={onClose} accessibilityLabel={t("menu.close")}>
      <Pressable style={[s.panel, { paddingTop: 12 }]} onPress={() => {}} accessibilityRole="menu">
        <View style={s.head}>
          <Logo height={26} dark={isDark()} />
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t("menu.close")} style={s.x} hitSlop={8}>
            <Icon name="close" color={C.navy} size={22} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
          {a ? (
            <Pressable onPress={() => open({ icon: "clock", label: "menu.active", tab: "active" })} accessibilityRole="menuitem" style={({ pressed }) => [s.now, pressed && { opacity: 0.9 }]}>
              <View style={s.nowIcon}><Icon name="clock" color="#0b1726" size={26} /></View>
              <View style={{ flex: 1 }}>
                <Text style={s.nowKicker}>{t("menu.active")}</Text>
                <Text style={s.nowBig}>{leftText ? t("menu.left", { time: leftText }) : t("menu.on")}</Text>
                <Text style={s.nowSub} numberOfLines={1}>{a.street}</Text>
              </View>
              <Icon name="chevron" color="#ffffff" size={22} />
            </Pressable>
          ) : (
            <View style={[s.now, s.nowIdle]}>
              <View style={[s.nowIcon, { backgroundColor: C.soft }]}><Icon name="clock" color={C.mut} size={26} /></View>
              <View style={{ flex: 1 }}>
                <Text style={[s.nowBig, { color: C.navy, fontSize: 18 }]}>{t("menu.none")}</Text>
                <Text style={[s.nowSub, { color: C.mut }]}>{t("menu.noneSub")}</Text>
              </View>
            </View>
          )}
          <View style={s.tiles}>{TILES.map(tile)}</View>
          {group("menu.gReminders", REMIND)}
          {group("menu.gMine", MINE)}
        </ScrollView>
      </Pressable>
    </Pressable>
  );
}

const s = themed(() => StyleSheet.create({
  back: { backgroundColor: "rgba(5,16,31,0.45)", zIndex: 50 },
  panel: { position: "absolute", top: 0, bottom: 0, right: 0, width: "90%", maxWidth: 460, backgroundColor: C.bg, borderTopLeftRadius: 28, borderBottomLeftRadius: 28, shadowColor: "#05101f", shadowOpacity: 0.3, shadowRadius: 24, shadowOffset: { width: -8, height: 0 }, elevation: 16, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingBottom: 14 },
  x: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.card, alignItems: "center", justifyContent: "center" },
  now: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: "#0b1726", borderWidth: 1, borderColor: isDark() ? C.border : "#0b1726", borderRadius: 22, padding: 16, minHeight: 84 },
  nowIdle: { backgroundColor: C.card, borderColor: C.card },
  nowIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#ffd21f", alignItems: "center", justifyContent: "center" },
  nowKicker: { fontSize: 14, fontWeight: "700", color: "#ffd21f" },
  nowBig: { fontSize: 24, fontWeight: "900", color: "#ffffff", marginTop: 1 },
  nowSub: { fontSize: 15, color: "#c9d3e1", marginTop: 2 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 14 },
  tile: { width: "47%", flexGrow: 1, minHeight: 112, backgroundColor: C.card, borderRadius: 20, padding: 14, justifyContent: "space-between" },
  tileIcon: { width: 46, height: 46, borderRadius: 14, backgroundColor: C.selected, alignItems: "center", justifyContent: "center" },
  tileLabel: { fontSize: 17, fontWeight: "800", color: C.navy, marginTop: 10, lineHeight: 21 },
  groupTitle: { fontSize: 13, fontWeight: "800", color: C.mut, letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 8, marginLeft: 6 },
  group: { backgroundColor: C.card, borderRadius: 20, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, minHeight: 60, paddingVertical: 12 },
  rowLine: { borderTopWidth: 1, borderTopColor: C.line },
  rowLabel: { fontSize: 18, fontWeight: "600", color: C.navy },
  rowSub: { fontSize: 14, color: C.mut, marginTop: 1 },
}));

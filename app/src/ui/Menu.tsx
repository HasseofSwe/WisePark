import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useT, type Key } from "../i18n";
import type { Ctl, Overlay } from "../ctl";
import { C, Icon, isDark, type IconName, type Tab, themed } from "./kit";
import { Logo } from "./Logo";

type Item = { icon: IconName; label: Key; sub?: string | null; tab?: Tab; overlay?: Overlay };

function useMenu(ctl: Ctl, onClose: () => void) {
  const { t } = useT();
  const a = ctl.st.active;
  const endAt = a ? a.endAt ?? a.deadlineAt : null;
  const left = endAt ? Math.max(0, Math.round((endAt - Date.now()) / 60_000)) : null;
  const leftText = left === null ? null : left >= 1440 ? `${Math.floor(left / 1440)} d` : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  const status = a ? (leftText ? t("menu.left", { time: leftText }) : t("menu.on")) : null;
  const open = (it: Item) => {
    onClose();
    if (it.tab) ctl.showTab(it.tab);
    else ctl.go(it.overlay ?? null);
  };
  const boende = ctl.st.cars.some((c) => c.boende != null);
  return { t, a, status, open, boende };
}

/* DEMO: two concepts side by side; the chosen one stays. */
export function Menu(props: { ctl: Ctl; onClose: () => void }) {
  return (globalThis as { __menuB?: boolean }).__menuB ? <MenuB {...props} /> : <MenuA {...props} />;
}

/**
 * Concept A, "Resan": a tall sheet from the bottom, ordered by the parking
 * itself: before you leave the car, while it stands, afterwards. A yellow
 * road line ties the three steps together.
 */
function MenuA({ ctl, onClose }: { ctl: Ctl; onClose: () => void }) {
  const { t, a, status, open, boende } = useMenu(ctl, onClose);
  const steps: { n: number; title: Key; items: Item[] }[] = [
    { n: 1, title: "menu.stepBefore", items: [
      { icon: "camera", label: "menu.sign", sub: t("menu.signSub"), tab: "sign" },
      { icon: "bookmark", label: "menu.places", sub: t("menu.placesSub"), tab: "places" },
      { icon: "season", label: "menu.season", sub: t("menu.seasonSub"), overlay: "season" },
    ] },
    { n: 2, title: "menu.stepDuring", items: [
      { icon: "clock", label: "menu.active", sub: status ? `${status} · ${a!.street}` : t("menu.none"), tab: "active" },
      { icon: "ruler", label: "menu.spacing", sub: t("menu.spacingSub"), overlay: "spacing" },
      { icon: "disc", label: "menu.pdisc", sub: t("menu.pdiscSub"), overlay: "pdisc" },
      ...(boende ? [{ icon: "house", label: "menu.boende", overlay: "boende" } as Item] : []),
    ] },
    { n: 3, title: "menu.stepAfter", items: [
      { icon: "history", label: "menu.history", sub: t("menu.historySub"), tab: "history" },
    ] },
  ];
  const foot: Item[] = [
    { icon: "user", label: "menu.footAccount", tab: "account" },
    { icon: "bell", label: "menu.notif", tab: "notif" },
    { icon: "phone", label: "menu.footApp", overlay: "operator" },
    { icon: "info", label: "menu.footHelp", tab: "about" },
  ];
  return (
    <Pressable style={[StyleSheet.absoluteFill, a_.back]} onPress={onClose} accessibilityLabel={t("menu.close")}>
      <Pressable style={a_.sheet} onPress={() => {}} accessibilityRole="menu">
        <View style={a_.grab} />
        <View style={a_.head}>
          <Text style={a_.h1}>{t("menu.whatNow")}</Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t("menu.close")} style={a_.x} hitSlop={8}>
            <Icon name="close" color={C.navy} size={22} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 20 }} showsVerticalScrollIndicator={false}>
          {steps.map((st, si) => (
            <View key={st.n} style={a_.step}>
              <View style={a_.rail}>
                <View style={a_.num}><Text style={a_.numT}>{st.n}</Text></View>
                {si < steps.length - 1 && <View style={a_.road} />}
              </View>
              <View style={{ flex: 1, paddingBottom: 18 }}>
                <Text style={a_.stepT}>{t(st.title)}</Text>
                <View style={a_.card}>
                  {st.items.map((it, i) => {
                    const live = it.tab === "active" && !!status;
                    return (
                      <Pressable key={it.label} onPress={() => open(it)} accessibilityRole="menuitem" style={({ pressed }) => [a_.row, i > 0 && a_.line, live && a_.live, pressed && { opacity: 0.75 }]}>
                        <Icon name={it.icon} color={live ? "#0b1726" : C.blue} size={24} />
                        <View style={{ flex: 1 }}>
                          <Text style={[a_.label, live && { color: "#0b1726" }]}>{t(it.label)}</Text>
                          {it.sub ? <Text style={[a_.sub, live && { color: "#0b1726", fontWeight: "700" }]} numberOfLines={1}>{it.sub}</Text> : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          ))}
          <View style={a_.foot}>
            {foot.map((it) => (
              <Pressable key={it.label} onPress={() => open(it)} accessibilityRole="menuitem" style={({ pressed }) => [a_.fb, pressed && { opacity: 0.7 }]}>
                <Icon name={it.icon} color={C.navy} size={22} />
                <Text style={a_.fbT} numberOfLines={1}>{t(it.label)}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </Pressable>
    </Pressable>
  );
}

const a_ = themed(() => StyleSheet.create({
  back: { backgroundColor: "rgba(5,16,31,0.5)", zIndex: 50 },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, height: "92%", backgroundColor: C.bg, borderTopLeftRadius: 30, borderTopRightRadius: 30, overflow: "hidden" },
  grab: { width: 44, height: 5, borderRadius: 3, backgroundColor: C.grab, alignSelf: "center", marginTop: 10 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 10, paddingBottom: 14 },
  h1: { fontSize: 26, fontWeight: "900", color: C.navy },
  x: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.card, alignItems: "center", justifyContent: "center" },
  step: { flexDirection: "row", gap: 12 },
  rail: { width: 32, alignItems: "center" },
  num: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#ffd21f", alignItems: "center", justifyContent: "center" },
  numT: { fontSize: 16, fontWeight: "900", color: "#0b1726" },
  road: { flex: 1, width: 4, marginVertical: 4, borderRadius: 2, backgroundColor: "#ffd21f", opacity: 0.55 },
  stepT: { fontSize: 15, fontWeight: "800", color: C.mut, marginTop: 6, marginBottom: 8 },
  card: { backgroundColor: C.card, borderRadius: 20, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingVertical: 13, minHeight: 64 },
  line: { borderTopWidth: 1, borderTopColor: C.line },
  live: { backgroundColor: "#ffd21f" },
  label: { fontSize: 18, fontWeight: "700", color: C.navy },
  sub: { fontSize: 14, color: C.mut, marginTop: 2 },
  foot: { flexDirection: "row", gap: 8, marginTop: 4, marginLeft: 44 },
  fb: { flex: 1, alignItems: "center", gap: 6, backgroundColor: C.card, borderRadius: 16, paddingVertical: 12 },
  fbT: { fontSize: 13, fontWeight: "700", color: C.navy },
}));

/**
 * Concept B, "Skylten": the whole screen turns WisePark navy, like a street
 * sign. One big yellow question on top, then a plain list in large white type.
 */
function MenuB({ ctl, onClose }: { ctl: Ctl; onClose: () => void }) {
  const { t, a, status, open, boende } = useMenu(ctl, onClose);
  const list: Item[] = [
    { icon: "bookmark", label: "menu.places", tab: "places" },
    { icon: "ruler", label: "menu.spacing", overlay: "spacing" },
    { icon: "disc", label: "menu.pdisc", overlay: "pdisc" },
    ...(boende ? [{ icon: "house", label: "menu.boende", overlay: "boende" } as Item] : []),
    { icon: "season", label: "menu.season", overlay: "season" },
    { icon: "history", label: "menu.history", tab: "history" },
  ];
  const small: Item[] = [
    { icon: "user", label: "menu.footAccount", tab: "account" },
    { icon: "bell", label: "menu.notif", tab: "notif" },
    { icon: "phone", label: "menu.footApp", overlay: "operator" },
    { icon: "info", label: "menu.footHelp", tab: "about" },
  ];
  return (
    <View style={[StyleSheet.absoluteFill, b_.root]} accessibilityRole="menu">
      <View style={b_.head}>
        <Logo height={26} dark />
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t("menu.close")} style={b_.x} hitSlop={8}>
          <Icon name="close" color="#ffffff" size={22} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => open({ icon: "camera", label: "menu.sign", tab: "sign" })} accessibilityRole="menuitem" style={({ pressed }) => [b_.hero, pressed && { opacity: 0.9 }]}>
          <View style={{ flex: 1 }}>
            <Text style={b_.heroT}>{t("menu.heroQ")}</Text>
            <Text style={b_.heroS}>{t("menu.heroSub")}</Text>
          </View>
          <View style={b_.heroIcon}><Icon name="camera" color="#ffd21f" size={30} /></View>
        </Pressable>
        {a && (
          <Pressable onPress={() => open({ icon: "clock", label: "menu.active", tab: "active" })} accessibilityRole="menuitem" style={({ pressed }) => [b_.live, pressed && { opacity: 0.85 }]}>
            <View style={b_.dot} />
            <Text style={b_.liveT}>{t("menu.active")}</Text>
            <Text style={b_.liveR}>{status}</Text>
          </Pressable>
        )}
        <View style={{ marginTop: 14 }}>
          {list.map((it) => (
            <Pressable key={it.label} onPress={() => open(it)} accessibilityRole="menuitem" style={({ pressed }) => [b_.row, pressed && { opacity: 0.6 }]}>
              <Icon name={it.icon} color="#ffd21f" size={26} />
              <Text style={b_.label}>{t(it.label)}</Text>
            </Pressable>
          ))}
        </View>
        <View style={b_.smallWrap}>
          {small.map((it) => (
            <Pressable key={it.label} onPress={() => open(it)} accessibilityRole="menuitem" style={({ pressed }) => [b_.small, pressed && { opacity: 0.6 }]}>
              <Icon name={it.icon} color="#9fb3cf" size={20} />
              <Text style={b_.smallT}>{t(it.label)}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const b_ = themed(() => StyleSheet.create({
  root: { backgroundColor: isDark() ? "#050c16" : "#0b1726", zIndex: 50 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 22, paddingTop: 14, paddingBottom: 16 },
  x: { width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" },
  hero: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: "#ffd21f", borderRadius: 24, padding: 20, minHeight: 110 },
  heroT: { fontSize: 26, fontWeight: "900", color: "#0b1726", lineHeight: 30 },
  heroS: { fontSize: 15, fontWeight: "600", color: "#0b1726", opacity: 0.75, marginTop: 4 },
  heroIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: "#0b1726", alignItems: "center", justifyContent: "center" },
  live: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12, borderRadius: 18, borderWidth: 2, borderColor: "#ffd21f", paddingHorizontal: 16, paddingVertical: 14 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#3fcf78" },
  liveT: { flex: 1, fontSize: 17, fontWeight: "700", color: "#ffffff" },
  liveR: { fontSize: 20, fontWeight: "900", color: "#ffd21f" },
  row: { flexDirection: "row", alignItems: "center", gap: 18, paddingVertical: 15 },
  label: { fontSize: 23, fontWeight: "800", color: "#ffffff" },
  smallWrap: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 20, paddingTop: 20, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.14)" },
  small: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.08)", paddingHorizontal: 14, paddingVertical: 10 },
  smallT: { fontSize: 15, fontWeight: "700", color: "#dfe7f2" },
}));

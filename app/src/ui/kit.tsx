import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

export const C = {
  navy: "#0b1726",
  blue: "#0a4ea2",
  yellow: "#ffd21f",
  red: "#d8262f",
  green: "#11823b",
  bg: "#f4f6f9",
  card: "#ffffff",
  mut: "#5b6779",
  line: "#edf0f4",
  grey: "#e8ecf2",
  blueSoft: "#e8eef8",
  redSoft: "#fde8e9",
  yellowSoft: "#fff4c2",
  greenSoft: "#e3f4ea",
};

export function Screen({ children, top }: { children: ReactNode; top?: ReactNode }) {
  return (
    <View style={{ flex: 1 }}>
      {top}
      <ScrollView contentContainerStyle={{ padding: 18, paddingTop: 6, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  );
}

export function TopBar({ title, onBack, right }: { title?: ReactNode; onBack?: () => void; right?: ReactNode }) {
  return (
    <View style={s.top}>
      {onBack && (
        <Pressable onPress={onBack} style={s.back} accessibilityRole="button" accessibilityLabel="Tillbaka" hitSlop={8}>
          <Text style={{ fontSize: 22, color: C.navy, marginTop: -2 }}>‹</Text>
        </Pressable>
      )}
      <View style={{ flex: 1 }}>{typeof title === "string" ? <Text style={s.h1}>{title}</Text> : title}</View>
      {right}
    </View>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  if (onPress)
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s.card, style, pressed && { opacity: 0.85 }]} accessibilityRole="button">
        {children}
      </Pressable>
    );
  return <View style={[s.card, style]}>{children}</View>;
}

type Variant = "primary" | "yellow" | "outline" | "grey" | "danger";
export function Btn({ label, onPress, variant = "primary", disabled }: { label: string; onPress: () => void; variant?: Variant; disabled?: boolean }) {
  const bg = { primary: C.blue, yellow: C.yellow, outline: C.card, grey: C.grey, danger: C.red }[variant];
  const fg = { primary: "#fff", yellow: C.navy, outline: C.blue, grey: C.navy, danger: "#fff" }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [s.btn, { backgroundColor: bg }, variant === "outline" && { borderWidth: 2, borderColor: C.blue }, (pressed || disabled) && { opacity: 0.6 }]}
    >
      <Text style={[s.btnText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, tone = "blue" }: { label: string; tone?: "blue" | "red" | "yellow" | "green" }) {
  const bg = { blue: C.blueSoft, red: C.redSoft, yellow: C.yellowSoft, green: C.greenSoft }[tone];
  const fg = { blue: C.blue, red: C.red, yellow: "#6b5300", green: C.green }[tone];
  return (
    <View style={[s.chip, { backgroundColor: bg }]}>
      <Text style={{ color: fg, fontSize: 12, fontWeight: "700" }}>{label}</Text>
    </View>
  );
}

export function Row({ children, first, onPress }: { children: ReactNode; first?: boolean; onPress?: () => void }) {
  const st = [s.row, first && { borderTopWidth: 0 }];
  if (onPress) return <Pressable onPress={onPress} style={st} accessibilityRole="button">{children}</Pressable>;
  return <View style={st}>{children}</View>;
}

export function Badge({ text, tone = "blue" }: { text: string; tone?: "blue" | "red" | "yellow" }) {
  const bg = { blue: C.blueSoft, red: C.redSoft, yellow: C.yellowSoft }[tone];
  const fg = { blue: C.blue, red: C.red, yellow: "#6b5300" }[tone];
  return (
    <View style={[s.badge, { backgroundColor: bg }]}>
      <Text style={{ color: fg, fontWeight: "900", fontSize: 14 }}>{text}</Text>
    </View>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label} style={[s.tg, value && { backgroundColor: C.green }]} hitSlop={6}>
      <View style={[s.knob, value && { left: 23 }]} />
    </Pressable>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {options.map((o) => (
        <Pressable key={o.id} onPress={() => onChange(o.id)} style={[s.seg, o.id === value && s.segOn]} accessibilityRole="button" accessibilityState={{ selected: o.id === value }}>
          <Text style={{ fontWeight: "700", color: o.id === value ? C.blue : C.navy }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export const T = {
  h1: { fontSize: 22, fontWeight: "800" as const, color: C.navy },
  h3: { fontSize: 17, fontWeight: "800" as const, color: C.navy, marginBottom: 4 },
  big: { fontSize: 26, fontWeight: "900" as const, color: C.navy, lineHeight: 30 },
  body: { fontSize: 15, color: C.navy, lineHeight: 21 },
  mut: { fontSize: 14, color: C.mut, lineHeight: 20 },
  small: { fontSize: 13, color: C.mut, lineHeight: 18 },
  ok: { color: C.green },
  bad: { color: C.red },
  b: { fontWeight: "800" as const },
};

/* ---- tab bar ---- */
export type Tab = "home" | "sign" | "active" | "places" | "account";
function TabIcon({ tab, color }: { tab: Tab; color: string }) {
  const p = { stroke: color, strokeWidth: 2, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      {tab === "home" && (<><Path d="M12 21s-7-6.5-7-11.5a7 7 0 0 1 14 0C19 14.5 12 21 12 21Z" {...p} /><Circle cx={12} cy={10} r={2.5} {...p} /></>)}
      {tab === "sign" && (<><Rect x={3} y={7} width={18} height={13} rx={3} {...p} /><Circle cx={12} cy={13.5} r={3.5} {...p} /><Path d="M8 7l1.5-3h5L16 7" {...p} /></>)}
      {tab === "active" && (<><Circle cx={12} cy={13} r={8} {...p} /><Path d="M12 9v4l3 2M9 2h6" {...p} /></>)}
      {tab === "places" && <Path d="M6 3h12v18l-6-4-6 4Z" {...p} />}
      {tab === "account" && (<><Circle cx={12} cy={8} r={4} {...p} /><Path d="M4 21c0-4 4-6 8-6s8 2 8 6" {...p} /></>)}
    </Svg>
  );
}

export function TabBar({ tab, onTab, labels, dot }: { tab: Tab; onTab: (t: Tab) => void; labels: Record<Tab, string>; dot?: Tab | null }) {
  const tabs: Tab[] = ["home", "sign", "active", "places", "account"];
  return (
    <View style={s.tabs}>
      {tabs.map((x) => {
        const on = x === tab;
        const color = on ? C.blue : "#6b778a";
        return (
          <Pressable key={x} onPress={() => onTab(x)} style={s.tabBtn} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <View>
              <TabIcon tab={x} color={color} />
              {dot === x && <View style={s.dot} />}
            </View>
            <Text style={{ fontSize: 11, fontWeight: "600", color }}>{labels[x]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ---- countdown ring ---- */
export function Ring({ fraction, children, warn }: { fraction: number; children: ReactNode; warn?: boolean }) {
  const r = 44, circ = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <View style={{ width: 190, height: 190, alignSelf: "center", marginVertical: 8 }}>
      <Svg width={190} height={190} viewBox="0 0 100 100" style={{ transform: [{ rotate: "-90deg" }] }}>
        <Circle cx={50} cy={50} r={r} stroke={C.grey} strokeWidth={9} fill="none" />
        <Circle cx={50} cy={50} r={r} stroke={warn ? C.red : C.blue} strokeWidth={9} fill="none" strokeLinecap="round" strokeDasharray={`${circ}`} strokeDashoffset={circ * (1 - f)} />
      </Svg>
      <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>{children}</View>
    </View>
  );
}

/* ---- small location illustration for the start screen ---- */
export function StreetArt() {
  return (
    <Svg width="100%" height={150} viewBox="0 0 360 150" preserveAspectRatio="xMidYMid slice">
      <Rect width={360} height={150} fill="#e9ece6" />
      <Rect x={20} y={14} width={90} height={56} rx={6} fill="#cfe5c4" />
      <Path d="M0 92H360M160 0V150M282 0V150" stroke="#fff" strokeWidth={14} />
      <Path d="M160 60V130" stroke={C.yellow} strokeWidth={14} opacity={0.55} />
      <Path d="M160 100 C150 82 133 72 133 56 A27 27 0 0 1 187 56 C187 72 170 82 160 100Z" fill={C.yellow} />
      <Circle cx={160} cy={56} r={9} fill={C.navy} />
      <Circle cx={163} cy={53} r={2.5} fill="#fff" />
    </Svg>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 },
  h1: { fontSize: 22, fontWeight: "800", color: C.navy },
  back: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#e3e8f0", alignItems: "center", justifyContent: "center" },
  card: { backgroundColor: C.card, borderRadius: 20, padding: 16, marginBottom: 12, shadowColor: C.navy, shadowOpacity: 0.06, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  btn: { borderRadius: 16, paddingVertical: 15, paddingHorizontal: 16, minHeight: 52, alignItems: "center", justifyContent: "center", marginTop: 10 },
  btnText: { fontWeight: "800", fontSize: 16, textAlign: "center" },
  chip: { alignSelf: "flex-start", borderRadius: 99, paddingHorizontal: 9, paddingVertical: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line },
  badge: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  tg: { width: 52, height: 32, borderRadius: 99, backgroundColor: "#cdd5e0" },
  knob: { position: "absolute", top: 3, left: 3, width: 26, height: 26, borderRadius: 13, backgroundColor: "#fff", elevation: 2 },
  seg: { flex: 1, borderWidth: 2, borderColor: "#dbe2ec", borderRadius: 14, paddingVertical: 10, alignItems: "center", backgroundColor: "#fff" },
  segOn: { borderColor: C.blue, backgroundColor: "#eef4fd" },
  tabs: { flexDirection: "row", borderTopWidth: 1, borderTopColor: "#e1e6ee", backgroundColor: "#fff", paddingTop: 6, paddingBottom: 8 },
  tabBtn: { flex: 1, alignItems: "center", gap: 3, minHeight: 48, justifyContent: "center" },
  dot: { position: "absolute", top: -2, right: -4, width: 9, height: 9, borderRadius: 5, backgroundColor: C.red },
});

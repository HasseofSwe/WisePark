import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useT } from "../i18n";

const LIGHT = {
  /** Main text (and dark details). In dark mode this is the light text colour. */
  navy: "#0b1726",
  /** Links, accents. */
  blue: "#0a4ea2",
  /** Blue behind white text (buttons). */
  blueFill: "#0a4ea2",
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
  /** Brand navy that never changes: dark surfaces, text on yellow. */
  ink: "#0b1726",
  /** Text fields and chips. */
  field: "#ffffff",
  border: "#dbe2ec",
  inputBorder: "#ccd3db",
  selected: "#eef4fd",
  soft: "#f2f5f9",
  pressed: "#f1f4f8",
  backBtn: "#e3e8f0",
  toggleOff: "#cdd5e0",
  grab: "#d5dce6",
  subText: "#3d4a5c",
  warnText: "#6b5300",
  warnBar: "#d9a400",
  glass: "rgba(255,255,255,0.95)",
  placeholder: "#7a879c",
  map: "#e9ece6",
};
export type Palette = typeof LIGHT;
const DARK: Palette = {
  navy: "#e9eef5",
  blue: "#6aa5f2",
  blueFill: "#2f6fd0",
  yellow: "#ffd21f",
  red: "#ff6b72",
  green: "#3fcf78",
  bg: "#0a111c",
  card: "#152032",
  mut: "#9aa8bb",
  line: "#223047",
  grey: "#24314a",
  blueSoft: "#1a2c48",
  redSoft: "#3b1d24",
  yellowSoft: "#3a3215",
  greenSoft: "#153526",
  ink: "#0b1726",
  field: "#0f1929",
  border: "#33425b",
  inputBorder: "#33425b",
  selected: "#1a2c48",
  soft: "#1c283c",
  pressed: "#1f2c41",
  backBtn: "#24314a",
  toggleOff: "#3a475e",
  grab: "#3a475e",
  subText: "#c3cdda",
  warnText: "#ffd970",
  warnBar: "#e0b000",
  glass: "rgba(21,32,50,0.95)",
  placeholder: "#7f8ca1",
  map: "#1c2433",
};

/** Colours of the current theme. Changed in place by applyTheme(). */
export const C: Palette = { ...LIGHT };
let themeVersion = 0;
let themeNow: "light" | "dark" = "light";
export const isDark = () => themeNow === "dark";
/** Switches all colours. The caller re-mounts the screens so they draw again. */
export function applyTheme(mode: "light" | "dark"): void {
  if (mode === themeNow) return;
  themeNow = mode;
  Object.assign(C, mode === "dark" ? DARK : LIGHT);
  themeVersion++;
}
/** A StyleSheet that is rebuilt with the current colours when the theme changes. Use like StyleSheet.create. */
export function themed<T extends object>(make: () => T): T {
  let cache: T | null = null;
  let v = -1;
  return new Proxy({} as T, {
    get(_t, k) {
      if (v !== themeVersion || !cache) {
        cache = make();
        v = themeVersion;
      }
      return (cache as Record<string | symbol, unknown>)[k];
    },
  });
}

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
  const { t } = useT();
  return (
    <View style={s.top}>
      {onBack && (
        <Pressable onPress={onBack} style={s.back} accessibilityRole="button" accessibilityLabel={t("common.back")} hitSlop={8}>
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
  const bg = { primary: C.blueFill, yellow: C.yellow, outline: C.card, grey: C.grey, danger: C.red }[variant];
  const fg = { primary: "#fff", yellow: C.ink, outline: C.blue, grey: C.navy, danger: "#fff" }[variant];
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
  const fg = { blue: C.blue, red: C.red, yellow: C.warnText, green: C.green }[tone];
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
  const fg = { blue: C.blue, red: C.red, yellow: C.warnText }[tone];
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
        <Pressable key={o.id} onPress={() => onChange(o.id)} style={[s.seg, o.id === value && s.segOn]} accessibilityRole="button" accessibilityState={{ selected: o.id === value }} aria-selected={o.id === value}>
          <Text style={{ fontWeight: "700", color: o.id === value ? C.blue : C.navy }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export const T = themed(() => ({
  h1: { fontSize: 22, fontWeight: "800" as const, color: C.navy },
  h3: { fontSize: 17, fontWeight: "800" as const, color: C.navy, marginBottom: 4 },
  big: { fontSize: 26, fontWeight: "900" as const, color: C.navy, lineHeight: 30 },
  body: { fontSize: 15, color: C.navy, lineHeight: 21 },
  mut: { fontSize: 14, color: C.mut, lineHeight: 20 },
  small: { fontSize: 13, color: C.mut, lineHeight: 18 },
  ok: { color: C.green },
  bad: { color: C.red },
  /** Bold text in the main colour (put it first when another colour should win). */
  b: { fontWeight: "800" as const, color: C.navy },
}));

/* ---- pages and icons ---- */
export type Tab = "home" | "check" | "sign" | "active" | "places" | "account" | "notif" | "history" | "about";
export type IconName = "camera" | "locate" | "menu" | "clock" | "bookmark" | "disc" | "season" | "phone" | "user" | "bell" | "ruler" | "history" | "house" | "map" | "coin" | "broom" | "car" | "plus" | "pin" | "open" | "calendar" | "moon" | "check";
export function Icon({ name, color = C.navy, size = 22 }: { name: IconName; color?: string; size?: number }) {
  const p = { stroke: color, strokeWidth: 2.2, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "camera" && (<><Rect x={3} y={7} width={18} height={13} rx={3} {...p} /><Circle cx={12} cy={13.5} r={3.5} {...p} /><Path d="M9 7l1.5-3h3L15 7" {...p} /></>)}
      {name === "locate" && (<><Path d="M12 2v3M12 19v3M2 12h3M19 12h3" {...p} /><Circle cx={12} cy={12} r={6} {...p} /><Circle cx={12} cy={12} r={2} fill={color} /></>)}
      {name === "menu" && <Path d="M4 7h16M4 12h16M4 17h16" {...p} strokeWidth={2.4} />}
      {name === "clock" && (<><Circle cx={12} cy={13} r={8} {...p} /><Path d="M12 9v4l3 2M10 2h4" {...p} /></>)}
      {name === "bookmark" && <Path d="M6 3h12v18l-6-4-6 4Z" {...p} />}
      {name === "disc" && (<><Circle cx={12} cy={12} r={9} {...p} /><Path d="M12 7v5h4" {...p} /></>)}
      {name === "season" && <Path d="M12 2v20M4 6l16 12M20 6L4 18" {...p} />}
      {name === "phone" && (<><Rect x={5} y={2} width={14} height={20} rx={3} {...p} /><Path d="M10 18h4" {...p} /></>)}
      {name === "user" && (<><Circle cx={12} cy={8} r={4} {...p} /><Path d="M4 21c0-4 4-6 8-6s8 2 8 6" {...p} /></>)}
      {name === "ruler" && (<><Path d="M3 17L17 3l4 4L7 21Z" {...p} /><Path d="M7 13l2 2M10 10l2 2M13 7l2 2" {...p} /></>)}
      {name === "house" && <Path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z" {...p} />}
      {name === "history" && (<><Path d="M3 12a9 9 0 1 0 3-6.7L3 8" {...p} /><Path d="M3 3v5h5M12 7v5l3 2" {...p} /></>)}
      {name === "map" && (<><Path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2Z" {...p} /><Path d="M9 4v14M15 6v14" {...p} /></>)}
      {name === "coin" && (<><Circle cx={12} cy={12} r={9} {...p} /><Path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.6 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.1 0-2.1-.5-2.6-1.5M12 6v2M12 16v2" {...p} /></>)}
      {name === "broom" && <Path d="M14 4l6 6M4 20l7-7M9 11l4 4-3 5-6-6Z" {...p} />}
      {name === "car" && (<><Path d="M5 16v-5l2-5h10l2 5v5" {...p} /><Path d="M3 16h18v3H3Z" {...p} /></>)}
      {name === "plus" && (<><Circle cx={12} cy={12} r={9} {...p} /><Path d="M12 8v8M8 12h8" {...p} /></>)}
      {name === "pin" && (<><Path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12Z" {...p} /><Circle cx={12} cy={9} r={2.5} {...p} /></>)}
      {name === "open" && <Path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" {...p} />}
      {name === "calendar" && (<><Rect x={3} y={5} width={18} height={16} rx={2} {...p} /><Path d="M3 10h18M8 3v4M16 3v4" {...p} /></>)}
      {name === "moon" && <Path d="M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10Z" {...p} />}
      {name === "check" && <Path d="M5 12l5 5 9-10" {...p} />}
      {name === "bell" && (<><Path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4Z" {...p} /><Path d="M10 21h4" {...p} /></>)}
    </Svg>
  );
}

/** White round button floating on the map. */
export function RoundBtn({ icon, label, onPress, color }: { icon: IconName; label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.round, pressed && { opacity: 0.8 }]}>
      <Icon name={icon} color={color} />
    </Pressable>
  );
}

/** The big answer box: "Du får stå här / till mån 23:59". */
/** ok = green (allowed), warn = yellow (check), no = red, info = blue (information only, never an approval). */
export function AnswerBox({ tone, label, big, sub, style }: { tone: "ok" | "warn" | "no" | "info"; label: string; big: string; sub?: string; style?: StyleProp<ViewStyle> }) {
  const bg = { ok: C.greenSoft, warn: C.yellowSoft, no: C.redSoft, info: C.blueSoft }[tone];
  const bar = { ok: C.green, warn: C.warnBar, no: C.red, info: C.blue }[tone];
  const fg = { ok: C.green, warn: C.warnText, no: C.red, info: C.blue }[tone];
  return (
    <View style={[s.ans, { backgroundColor: bg }, style]}>
      <View style={[s.ansBar, { backgroundColor: bar }]} />
      <Text style={{ fontSize: 14, fontWeight: "700", color: fg }}>{label}</Text>
      <Text style={s.ansBig} adjustsFontSizeToFit numberOfLines={1}>{big}</Text>
      {sub ? <Text style={{ fontSize: 14, color: C.subText, lineHeight: 20 }}>{sub}</Text> : null}
    </View>
  );
}

/** White outlined shortcut ("Fota skylten", "Förläng"), two side by side under the yellow button. */
export function ShortBtn({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.short, pressed && { opacity: 0.75 }]}>
      <Icon name={icon} color={C.blue} size={20} />
      <Text style={{ flex: 1, fontWeight: "700", fontSize: 14, color: C.navy }} numberOfLines={2}>{label}</Text>
    </Pressable>
  );
}
export function ShortRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>{children}</View>;
}

/** "Steg 2 av 5" with five bars, at the top of "Jag har parkerat". */
export function Steps({ n, of = 5 }: { n: number; of?: number }) {
  const { t } = useT();
  return (
    <View style={{ paddingHorizontal: 18, paddingBottom: 6 }}>
      <View style={{ flexDirection: "row", gap: 5 }}>
        {Array.from({ length: of }, (_, i) => <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i < n ? C.blue : C.grey }} />)}
      </View>
      <Text style={[T.small, { fontWeight: "700", marginTop: 6 }]}>{t("steps.of", { n, of })}</Text>
    </View>
  );
}

/** One line with an icon: "Avgift 20 kr/tim till 19:00". */
export function FactRow({ icon, title, value, tone = "blue", first }: { icon: IconName; title: string; value: string; tone?: "blue" | "yellow" | "red" | "green"; first?: boolean }) {
  const bg = { blue: C.blueSoft, yellow: C.yellowSoft, red: C.redSoft, green: C.greenSoft }[tone];
  const fg = { blue: C.blue, yellow: C.warnText, red: C.red, green: C.green }[tone];
  return (
    <View style={[s.fact, first && { borderTopWidth: 0 }]}>
      <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}><Icon name={icon} color={fg} size={17} /></View>
      <Text style={{ flex: 1, fontSize: 14, color: C.navy }}><Text style={{ fontWeight: "800" }}>{title}</Text> {value}</Text>
    </View>
  );
}

/** Yellow (or red) line about something coming: "Städning onsdag 00–06. Vi påminner tisdag 20:00." */
export function RiskLine({ text, red }: { text: string; red?: boolean }) {
  return (
    <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", backgroundColor: red ? C.redSoft : C.yellowSoft, borderRadius: 14, padding: 10, marginTop: 8 }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: red ? C.red : C.warnBar, alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#fff", fontWeight: "900", fontSize: 13 }}>!</Text></View>
      <Text style={{ flex: 1, fontSize: 14, color: C.navy }}>{text}</Text>
    </View>
  );
}

/** Plain blue text button, for secondary choices under the one yellow button. */
export function LinkBtn({ label, onPress, color = C.blue }: { label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.lnk, pressed && { opacity: 0.6 }]}>
      <Text style={{ color, fontWeight: "700", fontSize: 15, textAlign: "center" }}>{label}</Text>
    </Pressable>
  );
}

/** Bottom sheet over the screen. Tap outside to close. */
export function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const { t } = useT();
  return (
    <Pressable style={[StyleSheet.absoluteFill, s.backdrop]} onPress={onClose} accessibilityLabel={t("common.close")}>
      <Pressable style={s.sheet} onPress={() => {}}>
        <View style={s.grab} />
        {children}
      </Pressable>
    </Pressable>
  );
}

export function SumRow({ label, value, red, first }: { label: string; value: string; red?: boolean; first?: boolean }) {
  return (
    <View style={[s.sum, first && { borderTopWidth: 0 }]}>
      <Text style={T.mut}>{label}</Text>
      <Text style={[T.b, { fontSize: 15, color: red ? C.red : C.navy, flexShrink: 1, textAlign: "right" }]}>{value}</Text>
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
      <Circle cx={160} cy={56} r={9} fill={C.ink} />
      <Circle cx={163} cy={53} r={2.5} fill="#fff" />
    </Svg>
  );
}

const s = themed(() => StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 },
  h1: { fontSize: 22, fontWeight: "800", color: C.navy },
  back: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.backBtn, alignItems: "center", justifyContent: "center" },
  card: { backgroundColor: C.card, borderRadius: 20, padding: 16, marginBottom: 12, shadowColor: C.ink, shadowOpacity: 0.06, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  btn: { borderRadius: 16, paddingVertical: 15, paddingHorizontal: 16, minHeight: 52, alignItems: "center", justifyContent: "center", marginTop: 10 },
  btnText: { fontWeight: "800", fontSize: 16, textAlign: "center" },
  chip: { alignSelf: "flex-start", borderRadius: 99, paddingHorizontal: 9, paddingVertical: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line },
  badge: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  tg: { width: 52, height: 32, borderRadius: 99, backgroundColor: C.toggleOff },
  knob: { position: "absolute", top: 3, left: 3, width: 26, height: 26, borderRadius: 13, backgroundColor: "#fff", elevation: 2 },
  seg: { flex: 1, borderWidth: 2, borderColor: C.border, borderRadius: 14, paddingVertical: 10, alignItems: "center", backgroundColor: C.field },
  segOn: { borderColor: C.blue, backgroundColor: C.selected },
  round: { width: 46, height: 46, borderRadius: 23, backgroundColor: C.card, alignItems: "center", justifyContent: "center", shadowColor: C.ink, shadowOpacity: 0.16, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  ans: { borderRadius: 18, paddingVertical: 12, paddingRight: 14, paddingLeft: 18, overflow: "hidden" },
  ansBar: { position: "absolute", left: 0, top: 0, bottom: 0, width: 6 },
  ansBig: { fontSize: 30, fontWeight: "900", color: C.navy, letterSpacing: -0.5, marginVertical: 2, fontVariant: ["tabular-nums"] },
  lnk: { minHeight: 44, paddingTop: 12, paddingBottom: 4, justifyContent: "center" },
  backdrop: { backgroundColor: "rgba(5,16,31,0.4)", justifyContent: "flex-end", zIndex: 40 },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, paddingTop: 10, paddingBottom: 26 },
  grab: { width: 40, height: 5, borderRadius: 3, backgroundColor: C.grab, alignSelf: "center", marginBottom: 12 },
  short: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1.5, borderColor: C.border, backgroundColor: C.card, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 10, minHeight: 48 },
  fact: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, borderTopWidth: 1, borderTopColor: C.line },
  sum: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 11, borderTopWidth: 1, borderTopColor: C.line },
}));

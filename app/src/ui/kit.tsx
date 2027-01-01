import { useEffect, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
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
export function Btn({ label, sub, onPress, variant = "primary", disabled, icon, iconRight, small }: { label: string; sub?: string; onPress: () => void; variant?: Variant; disabled?: boolean; icon?: IconName; iconRight?: IconName; small?: boolean }) {
  const bg = { primary: C.blueFill, yellow: C.blueFill, outline: C.card, grey: C.grey, danger: C.red }[variant];
  const fg = { primary: "#fff", yellow: "#fff", outline: C.blue, grey: C.navy, danger: "#fff" }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [s.btn, { backgroundColor: bg }, small && { minHeight: 40, paddingVertical: 6 }, variant === "outline" && { borderWidth: 2, borderColor: C.blue }, (pressed || disabled) && { opacity: 0.6 }]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }}>
        {icon ? <Icon name={icon} color={fg} size={22} /> : null}
        <Text style={[s.btnText, { color: fg }, small && { fontSize: 15 }]}>{label}</Text>
        {iconRight ? <Icon name={iconRight} color={fg} size={20} /> : null}
      </View>
      {sub ? <Text style={{ color: fg, fontSize: 13, fontWeight: "500", marginTop: 1, opacity: 0.85 }}>{sub}</Text> : null}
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

export function Row({ children, first, onPress, selected }: { children: ReactNode; first?: boolean; onPress?: () => void; selected?: boolean }) {
  const st = [s.row, first && { borderTopWidth: 0 }];
  if (onPress) return <Pressable onPress={onPress} style={st} accessibilityRole="button" aria-selected={selected}>{children}</Pressable>;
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
    <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label} style={[s.tg, value && { backgroundColor: C.green }]} hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}>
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
export type Tab = "home" | "sign" | "active" | "places" | "account" | "about";
export type IconName = "camera" | "locate" | "menu" | "clock" | "bookmark" | "disc" | "season" | "phone" | "user" | "bell" | "ruler" | "history" | "house" | "map" | "pin" | "chevronUp" | "chevronDown" | "info" | "check" | "search" | "car" | "briefcase" | "broom" | "ext" | "image" | "chevronRight" | "chevronLeft" | "warning" | "navigate" | "plus" | "minus" | "x" | "lock" | "mail" | "download" | "trash" | "help" | "shield" | "gear" | "out" | "bluetooth" | "run" | "hourglass" | "repeat" | "bulb" | "doc" | "checkPlain";
export function Icon({ name, color = C.navy, size = 22 }: { name: IconName; color?: string; size?: number }) {
  const p = { stroke: color, strokeWidth: 2.2, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "chevronUp" && <Path d="M5 15l7-7 7 7" {...p} />}
      {name === "chevronDown" && <Path d="M5 9l7 7 7-7" {...p} />}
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
      {name === "pin" && (<><Path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z" {...p} /><Circle cx={12} cy={9.5} r={2.5} {...p} /></>)}
      {name === "info" && (<><Circle cx={12} cy={12} r={9} {...p} /><Path d="M12 11v6" {...p} /><Circle cx={12} cy={7.5} r={1.2} fill={color} /></>)}
      {name === "check" && (<><Circle cx={12} cy={12} r={9} {...p} /><Path d="M8 12.5l3 3 5-6" {...p} /></>)}
      {name === "search" && (<><Circle cx={11} cy={11} r={6.5} {...p} /><Path d="M16 16l4.5 4.5" {...p} /></>)}
      {name === "car" && <Path d="M5 13l1.6-4.6A2 2 0 0 1 8.5 7h7a2 2 0 0 1 1.9 1.4L19 13v5h-2v-1.5H7V18H5ZM7 13h10" {...p} />}
      {name === "briefcase" && (<><Rect x={4} y={8} width={16} height={11} rx={2} {...p} /><Path d="M9 8V6h6v2M4 13h16" {...p} /></>)}
      {name === "broom" && <Path d="M14 3l3 3-5 6M9 11l4 4c-1 3-4 5-8 5 0-4 2-7 4-9Z" {...p} />}
      {name === "ext" && <Path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5" {...p} />}
      {name === "image" && (<><Rect x={4} y={5} width={16} height={14} rx={2} {...p} /><Circle cx={9} cy={10} r={1.5} {...p} /><Path d="M5 18l5-5 3 3 2-2 4 4" {...p} /></>)}
      {name === "chevronRight" && <Path d="M9 5l7 7-7 7" {...p} />}
      {name === "chevronLeft" && <Path d="M15 5l-7 7 7 7" {...p} />}
      {name === "warning" && <Path d="M12 4l9 16H3ZM12 10v4.5M12 17.2v.1" {...p} />}
      {name === "navigate" && <Path d="M20 4L4 11l7 2 2 7Z" {...p} />}
      {name === "plus" && <Path d="M12 5v14M5 12h14" {...p} />}
      {name === "minus" && <Path d="M5 12h14" {...p} />}
      {name === "x" && <Path d="M6 6l12 12M18 6L6 18" {...p} />}
      {name === "lock" && (<><Rect x={5} y={11} width={14} height={9} rx={2} {...p} /><Path d="M8 11V8a4 4 0 0 1 8 0v3" {...p} /></>)}
      {name === "mail" && (<><Rect x={4} y={6} width={16} height={12} rx={2} {...p} /><Path d="M4 8l8 5 8-5" {...p} /></>)}
      {name === "download" && <Path d="M12 4v11M7 11l5 5 5-5M5 20h14" {...p} />}
      {name === "trash" && <Path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13" {...p} />}
      {name === "help" && (<><Circle cx={12} cy={12} r={8.5} {...p} /><Path d="M9.5 9.5a2.5 2.5 0 1 1 5 .3c0 1.7-2.5 2-2.5 3.7M12 17v.1" {...p} /></>)}
      {name === "shield" && <Path d="M12 4l7 3v5c0 4-3 7-7 8-4-1-7-4-7-8V7Z" {...p} />}
      {name === "gear" && (<><Circle cx={12} cy={12} r={3} {...p} /><Path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" {...p} /></>)}
      {name === "out" && <Path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" {...p} />}
      {name === "bluetooth" && <Path d="M7 7l10 10-5 4V3l5 4L7 17" {...p} />}
      {name === "run" && (<><Circle cx={14} cy={5} r={2} {...p} /><Path d="M10 21l2-6-3-3 2-4 4 2 3 1M8 12l-3 1" {...p} /></>)}
      {name === "hourglass" && <Path d="M7 4h10M7 20h10M8 4c0 5 4 5 4 8s-4 3-4 8M16 4c0 5-4 5-4 8s4 3 4 8" {...p} />}
      {name === "repeat" && <Path d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2M20 4v5h-5M4 20v-5h5" {...p} />}
      {name === "bulb" && <Path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 11c.7.6 1 1.3 1 2h5c0-.7.3-1.4 1-2A6 6 0 0 0 12 3Z" {...p} />}
      {name === "doc" && (<><Rect x={5} y={4} width={14} height={16} rx={2} {...p} /><Path d="M9 9h6M9 13h6" {...p} /></>)}
      {name === "checkPlain" && <Path d="M5 12.5l4.5 4.5L19 7.5" {...p} />}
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

/** The big answer card: solid green / yellow / red / blue with a large watermark icon.
 *  ok = green (allowed), warn = yellow (check), no = red, info = blue (information only, never an approval). */
export function AnswerBox({ tone, label, big, sub, style }: { tone: "ok" | "warn" | "no" | "info"; label: string; big: string; sub?: string; style?: StyleProp<ViewStyle> }) {
  const dark = isDark();
  const bg = { ok: C.green, warn: C.yellow, no: C.red, info: dark ? C.blueFill : C.blueFill }[tone];
  const fg = tone === "warn" ? C.ink : dark && tone !== "info" ? C.ink : "#ffffff";
  const mark = { ok: "M4 12.5l5 5L20 6.5", warn: "M9 9a3 3 0 1 1 4.2 2.7c-.9.5-1.2 1.2-1.2 2.3M12 18h.01", no: "M5 5l14 14M19 5L5 19", info: "M12 8h.01M11 12h1v5h1" }[tone];
  return (
    <View style={[s.ans, { backgroundColor: bg }, style]}>
      <View style={[s.ansBadge, tone === "warn" && { backgroundColor: "#0b1726" }]} pointerEvents="none">
        <Svg width={26} height={26} viewBox="0 0 24 24">
          <Path d={mark} stroke={tone === "warn" ? "#ffd21f" : bg} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </View>
      <Text style={{ fontSize: 14, fontWeight: "800", color: fg, letterSpacing: 0, opacity: 0.92 }}>{label}</Text>
      <Text style={[s.ansBig, { color: fg }]} adjustsFontSizeToFit numberOfLines={2}>{big}</Text>
      {sub ? <Text style={{ fontSize: 13, color: fg, lineHeight: 17, opacity: 0.95 }}>{sub}</Text> : null}
    </View>
  );
}

/** Three small dots in the corner (green check, yellow question mark, red cross): tap one to read what that colour means. */
export function ColorKey({ style, onOpen }: { style?: StyleProp<ViewStyle>; onOpen?: (open: boolean) => void }) {
  const { t } = useT();
  const [open, setOpen] = useState<"ok" | "warn" | "no" | null>(null);
  useEffect(() => { onOpen?.(open !== null); }, [open]);
  const winW = useWindowDimensions().width;
  const dots = [
    { k: "ok" as const, bg: C.green, fg: "#ffffff", d: "M4 12.5l5 5L20 6.5", name: "Grön" },
    { k: "warn" as const, bg: C.yellow, fg: C.ink, d: "M9 9a3 3 0 1 1 4.2 2.7c-.9.5-1.2 1.2-1.2 2.3M12 18h.01", name: "Gul" },
    { k: "no" as const, bg: C.red, fg: "#ffffff", d: "M5 5l14 14M19 5L5 19", name: "Röd" },
  ];
  return (
    <View style={[{ position: "relative", zIndex: 30, elevation: 30 }, style]}>
      <View style={{ flexDirection: "row" }}>
        {dots.map((x) => (
          <Pressable key={x.k} onPress={() => setOpen(open === x.k ? null : x.k)} accessibilityRole="button" accessibilityLabel={`${x.name}: ${t(`key.${x.k}`)}`} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: x.bg, alignItems: "center", justifyContent: "center", borderWidth: open === x.k ? 2 : 0, borderColor: "#0a4ea2" }}>
              <Svg width={14} height={14} viewBox="0 0 24 24"><Path d={x.d} stroke={x.fg} strokeWidth={3.4} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>
            </View>
          </Pressable>
        ))}
      </View>
      {open && (
        <Pressable onPress={() => setOpen(null)} style={{ position: "absolute", bottom: 46, right: 60, zIndex: 40, elevation: 24, width: Math.min(232, winW - 150), backgroundColor: isDark() ? "#27406a" : "#0b1726", borderRadius: 12, padding: 12 }} testID="color-key-text">
          <Text style={{ color: "#fff", fontSize: 13, lineHeight: 18 }}>{t(`key.${open}`)}</Text>
        </Pressable>
      )}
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
  h1: { fontSize: 24, fontWeight: "900", letterSpacing: -0.4, color: C.navy },
  back: { width: 44, height: 44, borderRadius: 15, backgroundColor: C.card, shadowColor: C.ink, shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2, alignItems: "center", justifyContent: "center" },
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 14, marginBottom: 12 },
  btn: { borderRadius: 14, paddingVertical: 10, paddingHorizontal: 16, minHeight: 50, alignItems: "center", justifyContent: "center", marginTop: 8 },
  btnText: { fontWeight: "800", fontSize: 16, textAlign: "center" },
  chip: { alignSelf: "flex-start", borderRadius: 99, paddingHorizontal: 9, paddingVertical: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line },
  badge: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  tg: { width: 52, height: 32, borderRadius: 99, backgroundColor: C.toggleOff },
  knob: { position: "absolute", top: 3, left: 3, width: 26, height: 26, borderRadius: 13, backgroundColor: "#fff", elevation: 2 },
  seg: { flex: 1, borderWidth: 2, borderColor: C.border, borderRadius: 14, paddingVertical: 10, alignItems: "center", backgroundColor: C.field },
  segOn: { borderColor: C.blue, backgroundColor: C.selected },
  round: { width: 50, height: 50, borderRadius: 16, backgroundColor: C.card, alignItems: "center", justifyContent: "center", shadowColor: C.ink, shadowOpacity: 0.16, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  ans: { borderRadius: 20, paddingVertical: 11, paddingLeft: 70, paddingRight: 16, minHeight: 64, overflow: "hidden", justifyContent: "center" },
  ansBadge: { position: "absolute", left: 14, top: "50%", marginTop: -20, width: 40, height: 40, borderRadius: 20, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  ansMark: { position: "absolute", right: -8, top: -8 },
  ansBig: { fontSize: 28, fontWeight: "900", letterSpacing: -0.8, marginVertical: 1 },
  lnk: { minHeight: 40, paddingTop: 8, paddingBottom: 2, justifyContent: "center" },
  backdrop: { backgroundColor: "rgba(5,16,31,0.4)", justifyContent: "flex-end", zIndex: 40 },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 18, paddingTop: 10, paddingBottom: 26 },
  grab: { width: 40, height: 5, borderRadius: 3, backgroundColor: C.grab, alignSelf: "center", marginBottom: 12 },
  sum: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 11, borderTopWidth: 1, borderTopColor: C.line },
}));

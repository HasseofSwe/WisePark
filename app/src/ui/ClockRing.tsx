import type React from "react";
/** WisePark-klockan: mörk skiva med gul ring som töms. Används både för att ställa hur länge man står (dra i ringen) och för nedräkningen. */
import { useMemo, useRef } from "react";
import { PanResponder, Platform, Text, View } from "react-native";
import Svg, { Circle, Text as SvgText } from "react-native-svg";
import { C } from "./kit";

const FONT = Platform.OS === "web" ? "system-ui, -apple-system, Segoe UI, Roboto, sans-serif" : undefined;
const R = 52;
const CIRC = 2 * Math.PI * R;
const NAVY = "#0b1726";
const TRACK = "#1d3556";
const YELLOW = "#ffd21f";
const pt = (deg: number) => ({ x: 66 + R * Math.sin((deg * Math.PI) / 180), y: 66 - R * Math.cos((deg * Math.PI) / 180) });

/** Fraction 0..1 of the ring that is filled (yellow). `top`/`sub` are the two text lines in the middle. */
export function ClockRing({ fraction, top, sub, size = 132, knob, warn }: { fraction: number; top: string; sub?: string; size?: number; knob?: boolean; warn?: boolean }) {
  const f = Math.min(1, Math.max(0, fraction));
  const k = pt(f * 360);
  return (
    <Svg width={size} height={size} viewBox="0 0 132 132">
      <Circle cx={66} cy={66} r={64} fill={NAVY} />
      <Circle cx={66} cy={66} r={R} fill="none" stroke={TRACK} strokeWidth={12} />
      <Circle cx={66} cy={66} r={R} fill="none" stroke={warn ? C.red : YELLOW} strokeWidth={12} strokeLinecap="round" strokeDasharray={`${CIRC}`} strokeDashoffset={CIRC * (1 - f)} transform="rotate(-90 66 66)" />
      {knob && <Circle cx={k.x} cy={k.y} r={8} fill="#fff" stroke={NAVY} strokeWidth={2} />}
      <SvgText x={66} y={sub ? 64 : 71} textAnchor="middle" fontSize={top.length > 8 ? 12.5 : 22} fontWeight="900" fontFamily={FONT} fill="#fff">{top}</SvgText>
      {sub ? <SvgText x={66} y={81} textAnchor="middle" fontSize={8.5} fontWeight="800" fontFamily={FONT} fill={YELLOW}>{sub}</SvgText> : null}
    </Svg>
  );
}

/** Drag the ring to set minutes (5-minute steps). `maxMin` is a full turn. */
export function DurationDial({ minutes, onChange, maxMin, top, sub, size = 240 }: { minutes: number; onChange: (m: number) => void; maxMin: number; top: string; sub: string; size?: number }) {
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const geo = useRef({ cx: 0, cy: 0 });
  const cb = useRef(onChange);
  cb.current = onChange;
  const max = useRef(maxMin);
  max.current = maxMin;
  const setFrom = (pageX: number, pageY: number) => {
    let ang = (Math.atan2(pageX - geo.current.cx, -(pageY - geo.current.cy)) * 180) / Math.PI;
    if (ang < 0) ang += 360;
    const steps = Math.max(1, Math.floor(max.current / 5));
    const m = Math.min(max.current, Math.max(5, Math.round((ang / 360) * steps) * 5));
    cb.current(m);
  };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      box.current?.measureInWindow((x, y, w, h) => {
        geo.current = { cx: x + w / 2, cy: y + h / 2 };
        setFrom(e.nativeEvent.pageX, e.nativeEvent.pageY);
      });
    },
    onPanResponderMove: (e) => setFrom(e.nativeEvent.pageX, e.nativeEvent.pageY),
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View ref={box} {...pan.panHandlers} style={{ alignSelf: "center", width: size, height: size }} accessible accessibilityRole="adjustable" accessibilityLabel={`${top}. ${sub}`}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => cb.current(Math.min(max.current, Math.max(5, minutes + (e.nativeEvent.actionName === "increment" ? 5 : -5))))}>
      <ClockRing fraction={minutes / maxMin} top={top} sub={sub} size={size} knob />
    </View>
  );
}
export const ClockHint = ({ text }: { text: string }) => <Text style={{ textAlign: "center", color: C.mut, marginTop: 4 }}>{text}</Text>;

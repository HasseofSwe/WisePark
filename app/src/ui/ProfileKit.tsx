/** Profile page building blocks: icon tile rows, section labels, confirm dialog. */
import { useState, type ReactNode } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { C, Icon, T } from "./kit";

export type PIcon = "car" | "bell" | "user" | "sliders" | "help" | "shield" | "logout" | "mail" | "key" | "download" | "globe" | "file" | "info" | "chat" | "bluetooth" | "battery" | "ext";

function PIconSvg({ name, color, size = 22 }: { name: PIcon; color: string; size?: number }) {
  const p = { stroke: color, strokeWidth: 2, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "car" && (<><Path d="M5 16V11l2-5h10l2 5v5Z" {...p} /><Path d="M3 11h18M7 19v-3M17 19v-3" {...p} /><Circle cx={8} cy={13.5} r={0.6} fill={color} /><Circle cx={16} cy={13.5} r={0.6} fill={color} /></>)}
      {name === "bell" && (<><Path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4Z" {...p} /><Path d="M10 21h4" {...p} /></>)}
      {name === "user" && (<><Circle cx={10} cy={8} r={4} {...p} /><Path d="M3 21c0-4 3-6 7-6M17 17a2.5 2.5 0 1 0 0-.01" {...p} /></>)}
      {name === "sliders" && <Path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6" {...p} />}
      {name === "help" && (<><Circle cx={12} cy={12} r={9} {...p} /><Path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01" {...p} /></>)}
      {name === "shield" && (<><Path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6Z" {...p} /><Path d="M8.5 12l2.5 2.5 4.5-5" {...p} /></>)}
      {name === "logout" && <Path d="M9 4H5v16h4M15 8l4 4-4 4M19 12H9" {...p} />}
      {name === "mail" && (<><Rect x={3} y={5} width={18} height={14} rx={3} {...p} /><Path d="M4 7l8 6 8-6" {...p} /></>)}
      {name === "key" && (<><Circle cx={8} cy={14} r={4} {...p} /><Path d="M11 11l9-8M16 6l3 3" {...p} /></>)}
      {name === "download" && <Path d="M12 3v12M7 11l5 5 5-5M4 20h16" {...p} />}
      {name === "globe" && (<><Circle cx={12} cy={12} r={9} {...p} /><Path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" {...p} /></>)}
      {name === "file" && <Path d="M6 3h8l4 4v14H6ZM14 3v4h4M9 12h6M9 16h6" {...p} />}
      {name === "info" && (<><Circle cx={12} cy={12} r={9} {...p} /><Path d="M12 11v6M12 7.5h.01" {...p} /></>)}
      {name === "chat" && <Path d="M4 5h16v11H9l-5 4Z" {...p} />}
      {name === "bluetooth" && <Path d="M7 7l10 10-5 4V3l5 4L7 17" {...p} />}
      {name === "ext" && <Path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5" {...p} />}
      {name === "battery" && (<><Rect x={3} y={8} width={16} height={9} rx={2} {...p} /><Path d="M21 11v3" {...p} /></>)}
    </Svg>
  );
}

/** Section label above a group of rows. */
export function SectionLabel({ children }: { children: string }) {
  return <Text style={{ fontSize: 12, fontWeight: "800", letterSpacing: 1, color: C.mut, textTransform: "uppercase", marginTop: 18, marginBottom: 8, marginLeft: 6 }} accessibilityRole="header">{children}</Text>;
}

/** A tappable row with an icon tile, title, one-line help and chevron. */
export function NavRow({ icon, title, sub, onPress, first, danger, right, last }: { icon: PIcon; title: string; sub?: string; onPress?: () => void; first?: boolean; danger?: boolean; right?: ReactNode; last?: boolean }) {
  const tone = danger ? C.red : C.blue;
  const inner = (
    <>
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: danger ? C.redSoft : C.blueSoft, alignItems: "center", justifyContent: "center" }}>
        <PIconSvg name={icon} color={tone} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[T.b, danger && { color: C.red }]}>{title}</Text>
        {sub ? <Text style={T.mut}>{sub}</Text> : null}
      </View>
      {right ?? (onPress && !danger ? <Icon name="chevronRight" color={C.navy} size={18} /> : null)}
    </>
  );
  const style = { flexDirection: "row" as const, alignItems: "center" as const, gap: 12, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: C.line };
  void last;
  return onPress ? <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [style, pressed && { opacity: 0.7 }]}>{inner}</Pressable> : <View style={style}>{inner}</View>;
}

/** A row that opens and closes: closed by default, a chevron shows it can be opened. */
export function FoldRow({ icon, title, sub, children, first }: { first?: boolean; icon: PIcon; title: string; sub?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <NavRow first={first} icon={icon} title={title} sub={sub} onPress={() => setOpen(!open)} right={<Icon name={open ? "chevronDown" : "chevronRight"} color={C.navy} size={18} />} />
      {open && <View style={{ paddingLeft: 52, paddingBottom: 12, gap: 4 }}>{children}</View>}
    </View>
  );
}

/** Confirmation dialog (works on Android, iOS and web). */
export function ConfirmDialog({ visible, title, body, confirm, cancel, onConfirm, onCancel }: { visible: boolean; title: string; body: string; confirm: string; cancel: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={{ flex: 1, backgroundColor: "rgba(11,23,38,0.6)", alignItems: "center", justifyContent: "center", padding: 28 }}>
        <View style={{ backgroundColor: C.card, borderRadius: 20, padding: 20, width: "100%", maxWidth: 340 }} accessibilityViewIsModal>
          <Text style={T.h3}>{title}</Text>
          <Text style={[T.mut, { marginTop: 6 }]}>{body}</Text>
          <Pressable onPress={onCancel} accessibilityRole="button" style={{ marginTop: 16, padding: 14, borderRadius: 14, backgroundColor: C.grey, alignItems: "center" }}>
            <Text style={{ fontWeight: "800", color: C.ink, fontSize: 16 }}>{cancel}</Text>
          </Pressable>
          <Pressable onPress={onConfirm} accessibilityRole="button" style={{ marginTop: 8, padding: 14, borderRadius: 14, backgroundColor: C.red, alignItems: "center" }}>
            <Text style={{ fontWeight: "800", color: "#fff", fontSize: 16 }}>{confirm}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

export { PIconSvg };

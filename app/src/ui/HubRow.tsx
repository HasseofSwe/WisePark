import { Pressable, StyleSheet, Text, View } from "react-native";
import { C, Icon, type IconName, T, themed } from "./kit";

/** One big row in a tab's list: icon, title, one line of explanation. */
export function HubRow({ icon, title, sub, onPress, first }: { icon: IconName; title: string; sub: string; onPress: () => void; first?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.row, first && { borderTopWidth: 0 }, pressed && { opacity: 0.7 }]}>
      <View style={s.ic}><Icon name={icon} color={C.blue} /></View>
      <View style={{ flex: 1 }}>
        <Text style={[T.b, { fontSize: 16 }]}>{title}</Text>
        <Text style={T.small}>{sub}</Text>
      </View>
      <Text style={[T.mut, { fontSize: 20 }]}>›</Text>
    </Pressable>
  );
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line, minHeight: 64 },
  ic: { width: 42, height: 42, borderRadius: 14, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" },
}));

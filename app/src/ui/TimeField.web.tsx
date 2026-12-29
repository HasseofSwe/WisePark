/** Webbversion: webbläsarens egen tidsruta. */
import { createElement } from "react";
import { Text, View } from "react-native";
import { formatClock } from "../../../packages/core/src/index.ts";
import { C, T } from "./kit";

export function TimeField({ label, value, onChange }: { label: string; value: number; onChange: (minutes: number) => void }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={T.small}>{label}</Text>
      {createElement("input", {
        type: "time", value: formatClock(value), "aria-label": label,
        onChange: (e: { target: { value: string } }) => { const m = /^(\d{2}):(\d{2})$/.exec(e.target.value); if (m) onChange(Number(m[1]) * 60 + Number(m[2])); },
        style: { minHeight: 56, fontSize: 22, fontWeight: 900, borderRadius: 14, border: `2px solid ${C.blue}`, padding: "0 12px", marginTop: 4, color: C.navy, background: C.field, textAlign: "center" },
      })}
    </View>
  );
}

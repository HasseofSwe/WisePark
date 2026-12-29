/** A time of day chosen on the phone's own clock (no typing): "Från 22:00". */
import { useState } from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { formatClock } from "../../../packages/core/src/index.ts";
import { useT } from "../i18n";
import { Btn, C, LinkBtn, T } from "./kit";

const atMinutes = (m: number) => { const d = new Date(); d.setHours(Math.floor(m / 60), m % 60, 0, 0); return d; };

export function TimeField({ label, value, onChange }: { label: string; value: number; onChange: (minutes: number) => void }) {
  const { t } = useT();
  const [iosOpen, setIosOpen] = useState(false);
  const [iosVal, setIosVal] = useState(atMinutes(value));
  const open = () => {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: atMinutes(value), mode: "time", is24Hour: true,
        onChange: (e: DateTimePickerEvent, d?: Date) => { if (e.type === "set" && d) onChange(d.getHours() * 60 + d.getMinutes()); },
      });
    } else {
      setIosVal(atMinutes(value));
      setIosOpen(true);
    }
  };
  return (
    <View style={{ flex: 1 }}>
      <Text style={T.small}>{label}</Text>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${label} ${formatClock(value)}`} style={{ minHeight: 56, marginTop: 4, borderRadius: 14, borderWidth: 2, borderColor: C.blue, backgroundColor: C.field, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontWeight: "900", fontSize: 22, color: C.navy, fontVariant: ["tabular-nums"] }}>{formatClock(value)}</Text>
      </Pressable>
      <Modal visible={iosOpen} transparent animationType="fade" onRequestClose={() => setIosOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(7,26,51,0.5)", justifyContent: "flex-end" }} onPress={() => setIosOpen(false)}>
          <Pressable onPress={() => {}} style={{ backgroundColor: C.card, borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 18, paddingBottom: 28 }}>
            <DateTimePicker value={iosVal} mode="time" display="spinner" is24Hour onChange={(_e, d) => { if (d) setIosVal(d); }} />
            <Btn label={t("tp.use")} variant="yellow" onPress={() => { setIosOpen(false); onChange(iosVal.getHours() * 60 + iosVal.getMinutes()); }} />
            <LinkBtn label={t("common.close")} color={C.mut} onPress={() => setIosOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

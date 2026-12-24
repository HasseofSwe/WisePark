/** "När slutar parkeringen?" – klocka och kalender (telefonens egna väljare) i stället för snabbval. */
import { useState } from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { minutesUntilDate } from "../../../packages/core/src/index.ts";
import { useT } from "../i18n";
import { Btn, C, LinkBtn, T } from "./kit";
import { endPickCheck, endPickLabel } from "./end-pick-shared";

export function EndPick({ onChange, maxMinutes, noneLabel, alwaysNone }: {
  /** Minutes from now until the chosen end; null = no end time. */
  onChange: (mins: number | null) => void;
  /** Latest allowed end, in minutes from now (e.g. when the rules say move). */
  maxMinutes?: number;
  /** Text for "no end time"; leave out to hide that choice. */
  noneLabel?: string;
  /** Show the "no end time" link before any time is picked too. */
  alwaysNone?: boolean;
}) {
  const { t, lang } = useT();
  const [sel, setSel] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [iosOpen, setIosOpen] = useState(false);
  const [iosVal, setIosVal] = useState(new Date(Date.now() + 60 * 60_000));

  const accept = (d: Date) => {
    const now = Date.now();
    const bad = endPickCheck(d.getTime(), now, maxMinutes);
    if (bad === "past") return setErr(t("ep.past"));
    if (bad === "late") return setErr(t("ep.late", { time: endPickLabel(now + (maxMinutes ?? 0) * 60_000, now, lang) }));
    setErr("");
    setSel(d.getTime());
    onChange(minutesUntilDate(d.getTime(), now));
  };

  const open = () => {
    const start = new Date(sel ?? Date.now() + 60 * 60_000);
    const max = maxMinutes !== undefined ? new Date(Date.now() + maxMinutes * 60_000) : undefined;
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: start, mode: "date", minimumDate: new Date(), maximumDate: max,
        onChange: (e: DateTimePickerEvent, day?: Date) => {
          if (e.type !== "set" || !day) return;
          DateTimePickerAndroid.open({
            value: new Date(day.getFullYear(), day.getMonth(), day.getDate(), start.getHours(), start.getMinutes()),
            mode: "time", is24Hour: true,
            onChange: (e2: DateTimePickerEvent, time?: Date) => { if (e2.type === "set" && time) accept(time); },
          });
        },
      });
    } else {
      setIosVal(start);
      setIosOpen(true);
    }
  };

  return (
    <View>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={t("ep.choose")} style={{ minHeight: 56, borderRadius: 14, borderWidth: 2, borderColor: C.blue, backgroundColor: C.field, justifyContent: "center", paddingHorizontal: 16 }}>
        <Text style={T.small}>{t("ep.label")}</Text>
        <Text style={{ fontWeight: "900", fontSize: 18, color: C.navy }}>{sel ? endPickLabel(sel, Date.now(), lang) : t("ep.choose")}</Text>
      </Pressable>
      {err ? <Text style={{ color: C.red, fontWeight: "700", marginTop: 8 }} accessibilityRole="alert">{err}</Text> : null}
      {noneLabel && (alwaysNone || sel !== null) ? <LinkBtn label={noneLabel} color={C.mut} onPress={() => { setSel(null); setErr(""); onChange(null); }} /> : null}
      <Modal visible={iosOpen} transparent animationType="fade" onRequestClose={() => setIosOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(7,26,51,0.5)", justifyContent: "flex-end" }} onPress={() => setIosOpen(false)}>
          <Pressable onPress={() => {}} style={{ backgroundColor: C.card, borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 18, paddingBottom: 28 }}>
            <DateTimePicker value={iosVal} mode="datetime" display="spinner" is24Hour minimumDate={new Date()} maximumDate={maxMinutes !== undefined ? new Date(Date.now() + maxMinutes * 60_000) : undefined} onChange={(_e, d) => d && setIosVal(d)} locale={lang === "sv" ? "sv-SE" : "en-GB"} />
            <Btn label={t("tp.use")} variant="yellow" onPress={() => { setIosOpen(false); accept(iosVal); }} />
            <LinkBtn label={t("common.close")} color={C.mut} onPress={() => setIosOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

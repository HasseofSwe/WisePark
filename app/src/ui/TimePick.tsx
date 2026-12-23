/** Time choices that look the same everywhere: preset chips plus "Egen" with hours/minutes fields, and a settings row that opens them. */
import { useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import { formatClock, formatMinutes, minutesFromFields, minutesUntilClock, parseClock } from "../../../packages/core/src/index.ts";
import { useT } from "../i18n";
import { Btn, C, LinkBtn, T } from "./kit";
import { PLACEHOLDER, s as inputStyle } from "../screens/styles";

export interface TimeOption {
  /** Minutes; null = "no limit"/"off" style option given by `label`. */
  value: number | null;
  label: string;
}

const chip = (on: boolean) => ({
  minHeight: 48, paddingHorizontal: 16, borderRadius: 14, borderWidth: 2, alignItems: "center" as const, justifyContent: "center" as const,
  borderColor: on ? C.blue : C.border, backgroundColor: on ? C.selected : C.field,
});

/** Chips for presets and an "Egen" chip that opens hours + minutes fields (or a clock time when `clock` is set). */
export function TimeChoice({ options, value, onChange, max, clock }: {
  options: TimeOption[];
  /** undefined = nothing pre-selected. */
  value?: number | null;
  onChange: (v: number | null) => void;
  /** Longest allowed custom time in minutes. */
  max?: number;
  /** Also allow "until 16:30". */
  clock?: boolean;
}) {
  const { t, lang } = useT();
  const isPreset = options.some((o) => o.value === value);
  const [custom, setCustom] = useState(!isPreset && value !== null && value !== undefined);
  const [h, setH] = useState(!isPreset && value ? String(Math.floor(value / 60)) : "");
  const [m, setM] = useState(!isPreset && value ? String(value % 60) : "");
  const [clk, setClk] = useState("");
  const [err, setErr] = useState("");

  const apply = () => {
    const mins = minutesFromFields(h, m);
    if (mins === null) return setErr(t("tp.invalid"));
    if (max !== undefined && mins > max) return setErr(t("tp.tooLong", { max: formatMinutes(max, lang) }));
    setErr("");
    onChange(mins);
  };
  const applyClock = () => {
    const c = parseClock(clk);
    if (c === null) return setErr(t("tp.invalidClock"));
    const mins = minutesUntilClock(c, new Date());
    if (max !== undefined && mins > max) return setErr(t("tp.tooLong", { max: formatMinutes(max, lang) }));
    setErr("");
    onChange(mins);
  };

  return (
    <View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {options.map((o) => (
          <Pressable key={String(o.value)} onPress={() => { setCustom(false); setErr(""); onChange(o.value); }} accessibilityRole="button" accessibilityState={{ selected: !custom && value === o.value }} aria-selected={!custom && value === o.value} style={chip(!custom && value === o.value)}>
            <Text style={{ fontWeight: "800", color: C.navy }}>{o.label}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => setCustom(true)} accessibilityRole="button" accessibilityState={{ selected: custom }} aria-selected={custom} style={chip(custom)}>
          <Text style={{ fontWeight: "800", color: C.navy }}>{custom && value ? formatMinutes(value, lang) : t("tp.custom")}</Text>
        </Pressable>
      </View>
      {custom && (
        <View style={{ marginTop: 12 }}>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <TextInput style={[inputStyle.input, { width: 72, textAlign: "center" }]} value={h} onChangeText={(x) => setH(x.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="0" placeholderTextColor={PLACEHOLDER} maxLength={3} accessibilityLabel={t("tp.hours")} />
            <Text style={T.b}>{t("tp.hours")}</Text>
            <TextInput style={[inputStyle.input, { width: 72, textAlign: "center" }]} value={m} onChangeText={(x) => setM(x.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="0" placeholderTextColor={PLACEHOLDER} maxLength={2} accessibilityLabel={t("tp.minutes")} />
            <Text style={T.b}>{t("tp.minutes")}</Text>
          </View>
          <Btn label={t("tp.use")} variant="yellow" onPress={apply} />
          {clock && (
            <View style={{ marginTop: 4 }}>
              <Text style={T.small}>{t("tp.orClock")}</Text>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center", marginTop: 6 }}>
                <TextInput style={[inputStyle.input, { width: 104, textAlign: "center" }]} value={clk} onChangeText={setClk} placeholder="16:30" placeholderTextColor={PLACEHOLDER} keyboardType="numbers-and-punctuation" maxLength={5} accessibilityLabel={t("tp.clock")} />
                <Pressable onPress={applyClock} accessibilityRole="button" style={{ minHeight: 48, paddingHorizontal: 16, borderRadius: 14, borderWidth: 2, borderColor: C.blue, justifyContent: "center" }}>
                  <Text style={{ fontWeight: "800", color: C.blue }}>{t("tp.useClock")}</Text>
                </Pressable>
              </View>
            </View>
          )}
          {err ? <Text style={{ color: C.red, fontWeight: "700", marginTop: 8 }} accessibilityRole="alert">{err}</Text> : null}
        </View>
      )}
    </View>
  );
}

/** A settings row: title + help + current value; tap opens a sheet with the choices. */
export function ValueRow({ title, sub, valueLabel, first, children }: {
  title: string;
  sub?: string;
  valueLabel: string;
  first?: boolean;
  /** Content of the sheet; receives close(). */
  children: (close: () => void) => React.ReactNode;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${title}: ${valueLabel}`} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderTopColor: C.line }, pressed && { opacity: 0.7 }]}>
        <View style={{ flex: 1 }}>
          <Text style={T.b}>{title}</Text>
          {sub ? <Text style={T.mut}>{sub}</Text> : null}
        </View>
        <Text style={{ fontWeight: "800", color: C.blue, fontSize: 15 }}>{valueLabel}</Text>
        <Text style={{ fontSize: 22, color: C.mut }}>›</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(7,26,51,0.5)", justifyContent: "flex-end" }} onPress={() => setOpen(false)} accessibilityLabel={t("common.close")}>
          <Pressable onPress={() => {}} style={{ backgroundColor: C.card, borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 18, paddingBottom: 28 }}>
            <Text style={T.h3}>{title}</Text>
            {sub ? <Text style={[T.mut, { marginBottom: 12 }]}>{sub}</Text> : null}
            {children(() => setOpen(false))}
            <LinkBtn label={t("common.close")} color={C.mut} onPress={() => setOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

/** Time-of-day choice (e.g. 20:00) with an "Av" option and a typed time. */
export function ClockChoice({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const { t } = useT();
  const presets = [18 * 60, 20 * 60, 21 * 60];
  const isPreset = value === null || presets.includes(value);
  const [custom, setCustom] = useState(!isPreset);
  const [txt, setTxt] = useState(!isPreset && value !== null ? formatClock(value) : "");
  const [err, setErr] = useState("");
  return (
    <View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Pressable onPress={() => onChange(null)} accessibilityRole="button" accessibilityState={{ selected: value === null }} aria-selected={value === null} style={chip(value === null)}><Text style={{ fontWeight: "800", color: C.navy }}>{t("notif.off")}</Text></Pressable>
        {presets.map((p) => (
          <Pressable key={p} onPress={() => { setCustom(false); onChange(p); }} accessibilityRole="button" accessibilityState={{ selected: !custom && value === p }} aria-selected={!custom && value === p} style={chip(!custom && value === p)}><Text style={{ fontWeight: "800", color: C.navy }}>{formatClock(p)}</Text></Pressable>
        ))}
        <Pressable onPress={() => setCustom(true)} accessibilityRole="button" accessibilityState={{ selected: custom }} aria-selected={custom} style={chip(custom)}><Text style={{ fontWeight: "800", color: C.navy }}>{custom && value !== null ? formatClock(value) : t("tp.custom")}</Text></Pressable>
      </View>
      {custom && (
        <View style={{ marginTop: 12 }}>
          <Text style={T.small}>{t("tp.clockHelp")}</Text>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center", marginTop: 6 }}>
            <TextInput style={[inputStyle.input, { width: 104, textAlign: "center" }]} value={txt} onChangeText={setTxt} placeholder="19:30" placeholderTextColor={PLACEHOLDER} keyboardType="numbers-and-punctuation" maxLength={5} accessibilityLabel={t("tp.clock")} />
            <Pressable onPress={() => { const c = parseClock(txt); if (c === null) return setErr(t("tp.invalidClock")); setErr(""); onChange(c); }} accessibilityRole="button" style={{ minHeight: 48, paddingHorizontal: 16, borderRadius: 14, borderWidth: 2, borderColor: C.blue, justifyContent: "center" }}>
              <Text style={{ fontWeight: "800", color: C.blue }}>{t("tp.use")}</Text>
            </Pressable>
          </View>
          {err ? <Text style={{ color: C.red, fontWeight: "700", marginTop: 8 }} accessibilityRole="alert">{err}</Text> : null}
        </View>
      )}
    </View>
  );
}

/** Webbversion: webbläsarens egen datum- och tidsruta. */
import { createElement, useState } from "react";
import { Text, View } from "react-native";
import { minutesUntilDate } from "../../../packages/core/src/index.ts";
import { useT } from "../i18n";
import { C, LinkBtn, T } from "./kit";
import { endPickCheck, endPickLabel } from "./end-pick-shared";

const pad = (n: number) => String(n).padStart(2, "0");
const local = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

export function EndPick({ onChange, maxMinutes, noneLabel, alwaysNone }: { onChange: (mins: number | null) => void; maxMinutes?: number; noneLabel?: string; alwaysNone?: boolean }) {
  const { t, lang } = useT();
  const [sel, setSel] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [raw, setRaw] = useState("");
  const apply = (v: string) => {
    setRaw(v);
    const ms = v ? new Date(v).getTime() : NaN;
    if (!Number.isFinite(ms)) return;
    const now = Date.now();
    const bad = endPickCheck(ms, now, maxMinutes);
    if (bad === "past") return setErr(t("ep.past"));
    if (bad === "late") return setErr(t("ep.late", { time: endPickLabel(now + (maxMinutes ?? 0) * 60_000, now, lang) }));
    setErr("");
    setSel(ms);
    onChange(minutesUntilDate(ms, now));
  };
  return (
    <View>
      <Text style={T.small}>{t("ep.label")}</Text>
      {createElement("input", {
        type: "datetime-local", value: raw, "aria-label": t("ep.choose"), min: local(Date.now()), max: maxMinutes !== undefined ? local(Date.now() + maxMinutes * 60_000) : undefined,
        onChange: (e: { target: { value: string } }) => apply(e.target.value),
        style: { minHeight: 52, fontSize: 18, fontWeight: 800, borderRadius: 14, border: `2px solid ${C.blue}`, padding: "0 12px", marginTop: 4, color: C.navy, background: C.field },
      })}
      {err ? <Text style={{ color: C.red, fontWeight: "700", marginTop: 8 }} accessibilityRole="alert">{err}</Text> : null}
      {noneLabel && (alwaysNone || sel !== null) ? <LinkBtn label={noneLabel} color={C.mut} onPress={() => { setSel(null); setRaw(""); setErr(""); onChange(null); }} /> : null}
    </View>
  );
}

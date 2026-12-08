import { ActivityIndicator, Text, View } from "react-native";
import type { Hazard } from "../../../packages/core/src/index.ts";
import { useT, type Key, type T as TFn } from "../i18n";
import type { Ctl } from "../ctl";
import { AnswerBox, C, LinkBtn, T } from "./kit";

export const hazardWhat = (t: TFn, h: Hazard) => t(`sp.what.${h.kind}` as Key);

/**
 * "ca 7 m till övergångsstället", "Nära gränsen" or "Inget för nära enligt kartan".
 * The map is a warning only: yellow when something is close, blue information otherwise, never green.
 */
export function spacingAnswer(ctl: Ctl, t: TFn): { tone: "info" | "warn"; label: string; big: string; sub: string } | null {
  const c = ctl.spacing.check;
  if (!c) return null;
  const v = c.verdict;
  const w = v.worst;
  if (v.status === "nothing_found") return { tone: "info", label: t("sp.noneLabel"), big: t("sp.noneBig"), sub: t("sp.noneSub") };
  if (!w) return { tone: "info", label: t("sp.infoLabel"), big: t("sp.infoBig"), sub: t("sp.infoSub") };
  const big = t("sp.warnBig", { m: w.distanceM, what: hazardWhat(t, w) });
  if (v.status === "near_limit") return { tone: "warn", label: t("sp.nearLabel"), big, sub: t("sp.nearSub", { limit: w.limitM }) };
  const sub = w.kind === "bus_stop" ? t("sp.busSub")
    : w.kind === "crossing" ? `${t("sp.minSub", { limit: w.limitM })} ${t("sp.crossingBefore")}`
    : t("sp.minSub", { limit: w.limitM });
  return { tone: "warn", label: t("sp.warnLabel"), big, sub };
}

/**
 * Distance warning after "Jag har parkerat" and during parking.
 * compact: only shown when something is too close (start screen panel).
 */
export function SpacingCard({ ctl, compact }: { ctl: Ctl; compact?: boolean }) {
  const { t } = useT();
  const sp = ctl.spacing;
  const ans = spacingAnswer(ctl, t);
  const open = () => ctl.go("spacing");
  if (compact) {
    // On the map and during parking: only when something is close.
    if (!ans || ans.tone !== "warn") return null;
    return (
      <Text onPress={open} accessibilityRole="button" style={{ marginTop: 8, backgroundColor: C.yellowSoft, color: C.warnText, borderRadius: 12, padding: 10, fontSize: 14, fontWeight: "700", overflow: "hidden" }}>
        ! {ans.big}. {t("sp.minSub", { limit: sp.check!.verdict.worst!.limitM })}
      </Text>
    );
  }
  if (sp.status === "checking")
    return (
      <View style={{ flexDirection: "row", gap: 10, alignItems: "center", marginTop: 12 }}>
        <ActivityIndicator color={C.blue} />
        <Text style={[T.small, { flex: 1 }]}>{t("sp.checking")}</Text>
      </View>
    );
  if (sp.status === "error") return <Text style={[T.small, { marginTop: 12 }]} onPress={open}>{t("sp.failed")}</Text>;
  if (!ans) return null;
  return (
    <View style={{ marginTop: 12 }}>
      <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={ans.sub} />
      {ans.tone === "warn" && <LinkBtn label={t("sp.measure")} onPress={() => { ctl.setMeasureKind(sp.check!.verdict.worst!.kind); ctl.go("measure"); }} />}
      <LinkBtn label={t("sp.title")} color={C.mut} onPress={open} />
    </View>
  );
}

import { useEffect } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { SPACING_RULES, type HazardKind } from "../../../packages/core/src/index.ts";
import { useT, type Key } from "../i18n";
import { BACKEND } from "../api";
import type { Ctl } from "../ctl";
import { hazardWhat, spacingAnswer } from "../ui/SpacingCard";
import { AnswerBox, Btn, C, Card, LinkBtn, Row, Screen, T, TopBar, themed } from "../ui/kit";

const RULES: { n: string; title: Key; sub: Key; tone: "red" | "yellow" | "blue" }[] = [
  { n: String(SPACING_RULES.crossing.limitM), title: "sp.r.crossing", sub: "sp.r.crossingSub", tone: "red" },
  { n: String(SPACING_RULES.junction.limitM), title: "sp.r.junction", sub: "sp.r.junctionSub", tone: "red" },
  { n: String(SPACING_RULES.bus_stop.limitM), title: "sp.r.bus", sub: "sp.r.busSub", tone: "yellow" },
  { n: String(SPACING_RULES.level_crossing.limitM), title: "sp.r.rail", sub: "sp.r.railSub", tone: "yellow" },
  { n: "P", title: "sp.r.drive", sub: "sp.r.driveSub", tone: "blue" },
  { n: "▮", title: "sp.r.kerb", sub: "sp.r.kerbSub", tone: "blue" },
  { n: "→", title: "sp.r.side", sub: "sp.r.sideSub", tone: "blue" },
];
const BG = themed(() => ({ red: C.redSoft, yellow: C.yellowSoft, blue: C.blueSoft }));
const FG = themed(() => ({ red: C.red, yellow: C.warnText, blue: C.blue }));

/** "Hur står bilen?": distance to crossings etc. where the car is, and the rules. */
export function Spacing({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  const sp = ctl.spacing;
  const ans = spacingAnswer(ctl, t);
  const worst = sp.check?.verdict.worst ?? null;
  useEffect(() => {
    if (sp.status === "idle") ctl.recheckSpacing();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const measure = (k: HazardKind) => { ctl.setMeasureKind(k); ctl.go("measure"); };
  return (
    <Screen top={<TopBar title={t("sp.title")} onBack={() => ctl.go(null)} />}>
      <Card>
        {sp.status === "checking" && (
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            <ActivityIndicator color={C.blue} />
            <Text style={[T.mut, { flex: 1 }]}>{t("sp.checking")}</Text>
          </View>
        )}
        {sp.status === "error" && <Text style={T.mut}>{t("sp.failed")}</Text>}
        {sp.status === "done" && ans && <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={ans.sub} />}
        {sp.status === "done" && (sp.check?.hazards.length ?? 0) > 0 && (
          <View style={{ marginTop: 10 }}>
            <Text style={[T.small, { fontWeight: "700" }]}>{t("sp.nearby")}</Text>
            {sp.check!.hazards.slice(0, 4).map((h, i) => (
              <Text key={i} style={[T.small, h.distanceM < h.limitM && { color: C.red }]}>
                {t("sp.row", { what: hazardWhat(t, h), m: h.distanceM, limit: h.limitM })}{h.name ? ` · ${h.name}` : ""}
              </Text>
            ))}
          </View>
        )}
        {sp.status !== "checking" && <Text style={[T.small, { marginTop: 10 }]}>{t("sp.gpsNote")}</Text>}
        {BACKEND && <Btn label={t("car.open")} variant="yellow" onPress={() => ctl.go("carphoto")} />}
        {BACKEND ? <LinkBtn label={t("sp.measureApprox")} onPress={() => measure(worst?.kind ?? "crossing")} /> : <Btn label={t("sp.measureApprox")} variant="outline" onPress={() => measure(worst?.kind ?? "crossing")} />}
        {sp.status !== "checking" && <LinkBtn label={t(sp.status === "error" ? "zone.retry" : "sp.recheck")} onPress={ctl.recheckSpacing} />}
      </Card>

      <Card>
        <Text style={T.h3}>{t("sp.rulesTitle")}</Text>
        <Text style={[T.mut, { marginBottom: 4 }]}>{t("sp.rulesIntro")}</Text>
        {RULES.map((r, i) => (
          <Row key={r.title} first={i === 0}>
            <View style={{ width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: BG[r.tone] }}>
              <Text style={{ color: FG[r.tone], fontWeight: "900", fontSize: 15 }}>{r.n}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={T.b}>{t(r.title)}</Text>
              <Text style={T.mut}>{t(r.sub)}</Text>
            </View>
          </Row>
        ))}
      </Card>
      <Text style={[T.small, { textAlign: "center" }]}>{t("sp.source")}</Text>
    </Screen>
  );
}

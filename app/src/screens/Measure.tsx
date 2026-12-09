import { useEffect, useState } from "react";
import { TEST_TOOLS } from "../api";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { AR_MAX_REACH_M, arLimit, arVerdict, crossCheck, measuredGround, measureTarget, type ArKind, type ArSide } from "../../../packages/core/src/index.ts";
import { arDrop, arReset, arSupported, ArView, useAr } from "../ar";
import { useT, type Key } from "../i18n";
import type { Ctl } from "../ctl";
import { AnswerBox, Btn, C, Card, LinkBtn, Screen, Segmented, T, TopBar, themed } from "../ui/kit";

const KINDS: ArKind[] = ["crossing", "junction", "bus_stop"];

/**
 * Measure car → crossing / junction / bus stop sign with the camera (AR).
 * Asks first where the object is (in front of or behind the car), because the legal
 * minimum depends on it. The result is red (too close), yellow (within the margin) or
 * blue information (over the limit): never a green "the car stands right".
 */
export function Measure({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  const [ok, setOk] = useState<null | boolean>(null);
  const [noCam, setNoCam] = useState(false);
  const ar = useAr();
  const kind: ArKind = (KINDS as string[]).includes(ctl.measureKind) ? (ctl.measureKind as ArKind) : "crossing";
  const [side, setSide] = useState<ArSide>("ahead");
  const limit = arLimit(kind, side);
  const target = measureTarget(ctl.spacing.check?.hazards, kind);
  const back = () => { arReset(); ctl.go("spacing"); };

  useEffect(() => {
    arReset();
    let live = true;
    (async () => {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        if (live) { setNoCam(true); setOk(false); }
        return;
      }
      const sup = await arSupported();
      if (live) setOk(sup);
    })();
    return () => { live = false; arReset(); };
  }, []);

  if (ok !== true)
    return (
      <Screen top={<TopBar title={t("ar.title")} onBack={back} />}>
        <Card>
          {ok === null ? <ActivityIndicator color={C.blue} /> : <Text style={T.body}>{noCam ? t("ar.noCamera") : t("ar.unsupported")}</Text>}
          {ok === false && <LinkBtn label={t("common.back")} onPress={back} />}
        </Card>
      </Screen>
    );

  const what = t(`sp.what.${kind}` as Key);
  const res = ar.points.length === 2 && limit !== null ? measuredGround(ar.points[0], ar.points[1], limit) : null;
  const cc = res ? crossCheck(res.distanceM, target?.distanceM) : null;
  const finalM = cc?.distanceM ?? 0;
  const v = res && limit !== null ? arVerdict(finalM, limit) : null;
  const m = res ? finalM.toFixed(1).replace(".", ",") : "";
  const targetText = target
    ? t("ar.mapTarget", { what, m: target.distanceM, name: target.name ? ` (${target.name})` : "" })
    : t("ar.noMapTarget", { what });
  const margin = v ? v.marginM.toFixed(1).replace(".", ",") : "";
  const hintText = ar.lost ? t("ar.lost") : ar.hint === "tracking" ? t("ar.tracking") : ar.hint === "tooFar" ? t("ar.tooFar", { m: AR_MAX_REACH_M }) : null;
  const step = !ar.aim ? t("ar.searching")
    : ar.points.length === 0 ? t(side === "ahead" ? "ar.stepAFront" : "ar.stepABack", { what })
    : t(`ar.target.${kind}` as Key);
  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <ArView style={StyleSheet.absoluteFill} />
      <View style={s.top} pointerEvents="box-none">
        <TopBar title={<Text style={{ fontSize: 18, fontWeight: "800", color: C.navy }}>{t("ar.title")}</Text>} onBack={back} />
        <View style={{ paddingHorizontal: 14, paddingBottom: 10, gap: 6 }}>
          <Segmented<ArKind> options={KINDS.map((k) => ({ id: k, label: t(`sp.what.${k}` as Key).replace(/^(the |)/, "").replace(/^./, (c) => c.toUpperCase()) }))} value={kind} onChange={(k) => { ctl.setMeasureKind(k); arReset(); }} />
          <Text style={[T.small, { fontWeight: "700", color: C.navy }]}>{t("ar.sideQ", { what })}</Text>
          <Segmented<ArSide> options={[{ id: "ahead", label: t("ar.ahead") }, { id: "behind", label: t("ar.behind") }]} value={side} onChange={(x) => { setSide(x); arReset(); }} />
          <Text style={T.small}>{t("ar.sideHint")}</Text>
        </View>
      </View>
      {!res && limit !== null && (
        <View pointerEvents="none" style={s.aimWrap}>
          <View style={[s.aim, { borderColor: ar.aim ? C.yellow : "rgba(255,255,255,0.6)" }]} />
        </View>
      )}
      <View style={s.panel}>
        {limit === null ? (
          <AnswerBox tone="info" label={t("ar.noRuleLabel")} big={t("ar.noRuleBig")} sub={t("ar.noRuleSub")} />
        ) : res && !res.plausible ? (
          <>
            <Text style={T.body}>{t("ar.implausible")}</Text>
            <Btn label={t("ar.again")} variant="yellow" onPress={arReset} />
          </>
        ) : res && v ? (
          <>
            <AnswerBox
              tone={v.verdict === "too_close" ? "no" : v.verdict === "near_limit" ? "warn" : "info"}
              label={t(v.verdict === "too_close" ? "ar.tooCloseLabel" : v.verdict === "near_limit" ? "ar.nearLabel" : "ar.clearLabel")}
              big={t("ar.approx", { m })}
              sub={v.verdict === "too_close" ? t("ar.tooCloseSub", { limit, miss: v.missingM.toFixed(1).replace(".", ",") })
                : v.verdict === "near_limit" ? t("ar.nearSub", { limit, margin })
                : t("ar.clearSub", { limit, what })}
            />
            {cc && !cc.agree && <Text style={[T.body, { fontWeight: "700", marginTop: 8 }]}>{t("ar.disagree", { cam: res.distanceM.toFixed(1).replace(".", ","), map: target!.distanceM })}</Text>}
            <Text style={[T.small, { marginTop: 8 }]}>{t("ar.margin", { margin })}</Text>
            <Btn label={t("ar.again")} variant="yellow" onPress={arReset} />
          </>
        ) : (
          <>
            <Text style={[T.small, { fontWeight: "700", marginBottom: 4 }]}>{targetText}</Text>
            {TEST_TOOLS && <Text style={T.small}>{`AR: ${ar.seen ?? "väntar"} · spårning: ${ar.hint ?? "ok"}`}</Text>}
            {hintText && <Text style={[T.body, { fontWeight: "700", marginBottom: 6 }]}>{hintText}</Text>}
            <Text style={T.body}>{step}</Text>
            <Btn label={t("ar.set")} variant="yellow" disabled={!ar.aim} onPress={arDrop} />
          </>
        )}
      </View>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  top: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: C.glass },
  aimWrap: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  aim: { width: 34, height: 34, borderRadius: 17, borderWidth: 3 },
  panel: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: C.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, paddingBottom: 24 },
}));

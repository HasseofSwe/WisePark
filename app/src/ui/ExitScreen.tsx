/** Notis -> EN skärm: "Har du parkerat?" med bilens plats och en kort varning, sedan "Parkera" som byter knapparna på samma skärm mot "Öppna parkeringsapp" och "Kopiera adress". Blockerar aldrig. */
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { shouldAskRepeat } from "../../../packages/core/src/index.ts";
import { answerFor, whenText } from "../answer";
import { checkLocation, type CheckResult } from "../api";
import { clearAutoParked } from "../drive-watch";
import type { Ctl } from "../ctl";
import { reasonText, useT } from "../i18n";
import { ruleText } from "../place-text";
import { newId, recentExit } from "../store";
import { EXTRAS } from "../extras";
import { openDirections } from "../about";
import { openOperatorApp, operatorOf } from "../operator-link";
import { AnswerBox, Btn, C, Card, Icon, LinkBtn, Screen, T, TopBar } from "./kit";
import { Map } from "./Map";
import { OperatorPicker } from "./PayApp";

const clk = (ms: number) => { const x = Math.max(0, Math.floor(ms / 1000)); const p = (n: number) => String(n).padStart(2, "0"); return `${p(Math.floor(x / 3600))}:${p(Math.floor((x % 3600) / 60))}:${p(x % 60)}`; };
export function ExitScreen({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const a = ctl.st.active;
  const e = a ? { lat: a.parkedAt.lat, lng: a.parkedAt.lng, street: a.street } : recentExit(ctl.st);
  const op = operatorOf(ctl.st);
  const [changing, setChanging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [verdictOpen, setVerdictOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const [check, setCheck] = useState<CheckResult | null>(null);
  /** The street-side question: undefined = not asked yet, 0/1 = chosen side, "unknown" = strictest answer kept. */
  const [side, setSide] = useState<0 | 1 | "unknown" | undefined>(undefined);
  const [sideBusy, setSideBusy] = useState(false);
  const lat = e?.lat, lng = e?.lng;
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    let live = true;
    checkLocation(lat, lng, 15).then((c) => { if (live) setCheck(c); }).catch(() => {});
    return () => { live = false; };
  }, [lat, lng]);
  if (!e) return null;
  const parked = !!a || pressed;
  // Only a short warning: green, yellow or red. Missing data is yellow. Never a block.
  const full = check && !check.problem && check.assessment
    ? answerFor(check.assessment, lang, t, Date.now(), { noPermission: check.noPermission, unclear: check.unclear, reason: check.match.confidence !== "high" ? check.match.reason : undefined })
    : null;
  const ans = !check ? null
    : !full ? { tone: "info" as const, label: t("none.label"), big: t("none.big"), sub: t("none.sub") }
    : full.tone === "no" ? { tone: "no" as const, label: t("exit.maybeBanned"), big: t("exit.checkSign"), sub: full.sub }
    : full;
  const hm = (ms: number) => new Date(ms).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  // Time-limited free parking ("Max 2 tim"): the digital parking disc card with the arrival time and when we remind.
  const maxM = a?.deadlineReason?.match(/^Max (.+)$/);
  const pskiva = EXTRAS && a && maxM ? { max: maxM[1], remindAt: a.reminders.find((r) => r.at > Date.now())?.at ?? null } : null;
  // Parked here many times (5 in 30 days) and not saved or declined: offer to save the spot.
  const repeatN = a ? shouldAskRepeat(ctl.st.parkLog, e, Date.now(), [...ctl.st.places, ...(ctl.st.repeatDismissed ?? [])]) : 0;
  // Opens the chosen parking app; an app we cannot launch directly (typed name) gets a toast instead.
  const openOwn = () => {
    if (!op) return;
    openOperatorApp(op, null).catch(() => {});
    if (op.id === "other") ctl.toast(t("other.manual", { app: op.name }));
  };
  // "Avsluta parkering": WisePark's own parking ends (so no drive-off notice follows) and the user is sent to end it in their app.
  const endParking = () => { if (!op) return; openOwn(); ctl.stop(); };
  const park = async () => {
    setPressed(true);
    await Clipboard.setStringAsync(e.street || "").catch(() => {});
    setCopied(true);
    ctl.toast(t("exit.toastCopied"));
    if (a || !ctl.st.selectedPlate) return;
    try {
      const c = check ?? (await checkLocation(e.lat, e.lng, 15));
      if (c.problem !== "gps") {
        await ctl.confirm(undefined, { fix: { lat: e.lat, lng: e.lng, accuracy: 15 }, check: c });
        ctl.warnIfBanned(c);
        if (c.sides && !c.problem) ctl.update({ sideAsk: { lat: e.lat, lng: e.lng, accuracy: 15, sides: c.sides } });
      }
    } catch { /* the buttons are shown anyway */ }
  };
  return (
    <Screen top={<TopBar title={t("tabs.parking")} />}>
      <View>
        <Map points={[{ lat: e.lat, lng: e.lng, kind: "car" as const }]} center={{ lat: e.lat, lng: e.lng }} height={parked ? 200 : 260} />
        {parked && a && (
          <View style={{ position: "absolute", left: 10, top: 10, gap: 8 }}>
            <Pressable onPress={() => setRulesOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: rulesOpen }} accessibilityLabel={t("rl.show")} hitSlop={4} style={{ minHeight: 48, borderRadius: 24, paddingLeft: 11, paddingRight: 16, backgroundColor: rulesOpen ? C.blue : C.card, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6, alignSelf: "flex-start", elevation: 4 }}>
              <Icon name="info" color={rulesOpen ? "#fff" : C.blue} size={26} />
              <Text style={{ fontWeight: "800", color: rulesOpen ? "#fff" : C.navy }}>{t("rl.short")}</Text>
            </Pressable>
            <Pressable onPress={() => setVerdictOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: verdictOpen }} accessibilityLabel={t("rl.may2")} hitSlop={4} style={{ minHeight: 48, borderRadius: 24, paddingLeft: 11, paddingRight: 16, backgroundColor: verdictOpen ? C.blue : C.card, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6, alignSelf: "flex-start", elevation: 4 }}>
              <Icon name="check" color={verdictOpen ? "#fff" : C.blue} size={26} />
              <Text style={{ fontWeight: "800", color: verdictOpen ? "#fff" : C.navy }}>{t("rl.may2")}</Text>
            </Pressable>
          </View>
        )}
        {parked && (
          <View style={{ position: "absolute", right: 10, top: 10 }}>
            <Pressable onPress={() => openDirections(e.lat, e.lng)} accessibilityRole="button" accessibilityLabel={t("active.findCar")} style={{ minHeight: 48, paddingHorizontal: 16, borderRadius: 24, backgroundColor: C.card, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6, elevation: 4 }}>
              <Icon name="pin" color={C.blue} size={20} />
              <Text style={{ fontWeight: "800", color: C.navy }}>{t("active.findCar")}</Text>
            </Pressable>
          </View>
        )}
      </View>
      <Card style={{ marginTop: 12 }}>
        <Text style={T.b}>{parked ? t("exit.stands") : t("exit.areYouParked")}</Text>
        <Text style={[T.h1, { marginTop: 2 }]}>{e.street || t("exit.here")}</Text>
        {!parked && ans && <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={ans.sub} style={{ marginTop: 10 }} />}
        {!parked ? (
          <Btn label={t("btn.start")} sub={op ? t("btn.openAppSub") : undefined} variant="yellow" onPress={() => { Clipboard.setStringAsync(e.street || "").catch(() => {}); openOwn(); void park(); }} />
        ) : (
          <>
            {a && (
              <>
                <View style={{ alignItems: "center", marginVertical: 10 }}>
                  <Text style={[T.mut, { fontWeight: "800", letterSpacing: 1 }]}>{t("park.since")}</Text>
                  <Text accessibilityRole="timer" style={{ fontSize: 32, fontWeight: "900", color: C.navy, fontVariant: ["tabular-nums"], letterSpacing: -1, marginTop: 2 }}>{clk(now - a.startedAt)}</Text>
                  <Text style={T.mut}>{t("park.startedAt", { time: hm(a.startedAt) })}</Text>
                </View>
                {verdictOpen && (
                  !a.deadlineAt
                    ? <AnswerBox tone="info" label={t("rl.may2")} big={a.ruleWarn === "none" ? t("none.big") : t("rl.noTime")} sub={a.ruleWarn === "none" ? t("rl.warnNone") : t("rl.mayBeWrong")} style={{ marginBottom: 8 }} />
                    : <AnswerBox tone="ok" label={t("rl.may")} big={whenText(lang, t, a.deadlineAt)} sub={a.deadlineReason ? reasonText(lang, a.deadlineReason) : t("rl.mayBeWrong")} style={{ marginBottom: 8 }} />
                )}
                {rulesOpen && (
                  <>
                    <Text style={T.h3}>{t("rl.title")}</Text>
                    {a.deadlineAt && <Text style={[T.body, { marginTop: 4, fontWeight: "800" }]}>{t("mp2.moveBy", { time: whenText(lang, t, a.deadlineAt) })}</Text>}
                    {a.ruleLines?.length ? a.ruleLines.map((x) => <Text key={x} style={[T.body, { marginTop: 4 }]}>• {x}</Text>) : !a.deadlineAt && <Text style={[T.body, { marginTop: 4 }]}>{t("rl.warnNone")}</Text>}
                    <View style={{ padding: 10, borderRadius: 12, backgroundColor: C.yellowSoft, marginTop: 10, marginBottom: 6 }}>
                      <Text style={T.b}>{t("rl.mayBeWrong")}</Text>
                    </View>
                  </>
                )}
              </>
            )}
            {op ? <Btn label={t("btn.end")} sub={t("btn.openAppSub")} variant="danger" onPress={endParking} /> : <><Text style={T.b}>{t("exit.pickApp")}</Text><OperatorPicker ctl={ctl} onPick={() => setChanging(false)} /></>}
            <Btn label={t("btn.endHere")} variant="outline" onPress={() => ctl.stop()} />
            <Text style={[T.mut, { marginTop: 6, textAlign: "center" }]}>{t("btn.endHereHint")}</Text>
          </>
        )}
        {!a && <LinkBtn label={t("exit.forget")} onPress={() => { clearAutoParked(); ctl.update({ lastExit: null }); }} />}
      </Card>
    </Screen>
  );
}

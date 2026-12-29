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

export function ExitScreen({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const a = ctl.st.active;
  const e = a ? { lat: a.parkedAt.lat, lng: a.parkedAt.lng, street: a.street } : recentExit(ctl.st);
  const op = operatorOf(ctl.st);
  const [changing, setChanging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pressed, setPressed] = useState(false);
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
        <Map points={[{ lat: e.lat, lng: e.lng, kind: "car" as const }]} center={{ lat: e.lat, lng: e.lng }} height={260} />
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
            <AnswerBox tone="ok" label="Du får stå här" big="till fredag 00:00" sub="Städning fredag 00:00" style={{ marginBottom: 8 }} />
            <Text style={T.h3}>Regler här</Text>
            {["Avgift mån–fre 07–19, lör 11–15", "Boende: gratis med tillstånd", "Städning: fredagar 00–06"].map((x) => <Text key={x} style={[T.body, { marginTop: 4 }]}>• {x}</Text>)}
            <Text style={[T.h3, { marginTop: 12 }]}>Varningar</Text>
            <View style={{ padding: 10, borderRadius: 12, backgroundColor: C.yellowSoft, marginTop: 6 }}><Text style={T.b}>Förbudsskyltar finns inte i stadens data. Kolla skylten på plats.</Text></View>
            <Btn label="Fota skylt" variant="outline" onPress={() => {}} />
            {a && (
              <>
                <AnswerBox tone="ok" label={t("rl.may")} big={a.deadlineAt ? whenText(lang, t, a.deadlineAt) : t("ans.noLimit")} sub={a.deadlineReason ? reasonText(lang, a.deadlineReason) : undefined} style={{ marginBottom: 8 }} />
                {!!a.ruleLines?.length && (
                  <>
                    <Text style={T.h3}>{t("rl.title")}</Text>
                    {a.ruleLines.map((x) => <Text key={x} style={[T.body, { marginTop: 4 }]}>• {x}</Text>)}
                  </>
                )}
                <Text style={[T.h3, { marginTop: 12 }]}>{t("rl.warnTitle")}</Text>
                <View style={{ padding: 10, borderRadius: 12, backgroundColor: C.yellowSoft, marginTop: 6 }}>
                  <Text style={T.b}>{t(a.ruleWarn === "none" ? "rl.warnNone" : "rl.warnCity")}</Text>
                </View>
                <Btn label={t("home.camera")} variant="outline" onPress={() => ctl.showTab("sign")} />
              </>
            )}
            {ctl.st.sideAsk && (
              <Card style={{ backgroundColor: C.selected, marginBottom: 8 }}>
                <Text style={T.h3}>{t("side.title")}</Text>
                <Text style={[T.mut, { marginTop: 2 }]}>{t("side.why")}</Text>
                {ctl.st.sideAsk.sides.map((sd, i) => {
                  const what = sd.rules.length ? ruleText(lang, sd.rules[0]) : sd.rate;
                  const q = ctl.st.sideAsk!;
                  return <Btn key={i} label={t("side.with", { what })} variant="outline" disabled={sideBusy} onPress={async () => { setSideBusy(true); try { const c2 = await checkLocation(q.lat, q.lng, q.accuracy, i as 0 | 1); ctl.warnIfBanned(c2); } catch { /* keep the first answer */ } finally { setSideBusy(false); ctl.update({ sideAsk: null }); } }} />;
                })}
                <LinkBtn label={t("side.unknown")} onPress={() => { ctl.update({ sideAsk: null }); ctl.toast(t("side.strictWarn")); }} />
              </Card>
            )}
            {repeatN > 0 && (
              <Card style={{ backgroundColor: C.selected, marginBottom: 8 }}>
                <Text style={T.h3}>{t("repeat.title", { n: repeatN })}</Text>
                <Text style={T.mut}>{t("repeat.body", { street: e.street || t("exit.here") })}</Text>
                <Btn label={t("repeat.save")} variant="yellow" onPress={() => { ctl.update({ places: [...ctl.st.places, { id: newId(), name: e.street || t("exit.here"), lat: e.lat, lng: e.lng, address: e.street, auto: false }] }); ctl.toast(t("repeat.saved")); }} />
                <LinkBtn label={t("repeat.later")} onPress={() => ctl.update({ repeatDismissed: [...(ctl.st.repeatDismissed ?? []), { lat: e.lat, lng: e.lng }] })} />
              </Card>
            )}
            {a && pskiva && (
              <Card style={{ backgroundColor: C.selected, marginBottom: 8 }}>
                <Text style={T.h3}>{t("pskiva.title")}</Text>
                <Text style={T.b}>{t("pskiva.arrived", { time: hm(a.startedAt), max: pskiva.max })}</Text>
                {pskiva.remindAt && <Text style={T.mut}>{t("pskiva.remind", { time: hm(pskiva.remindAt) })}</Text>}
              </Card>
            )}
            {op ? <Btn label={t("btn.end")} sub={t("btn.openAppSub")} variant="danger" onPress={endParking} /> : <><Text style={T.b}>{t("exit.pickApp")}</Text><OperatorPicker ctl={ctl} onPick={() => setChanging(false)} /></>}
          </>
        )}
        {!a && <LinkBtn label={t("exit.forget")} onPress={() => { clearAutoParked(); ctl.update({ lastExit: null }); }} />}
      </Card>
    </Screen>
  );
}

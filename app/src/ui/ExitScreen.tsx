/** Notis -> EN skärm: "Har du parkerat?" med bilens plats och en kort varning, sedan "Parkera" som byter knapparna på samma skärm mot "Öppna parkeringsapp" och "Kopiera adress". Blockerar aldrig. */
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { formatMinutes, shouldAskRepeat } from "../../../packages/core/src/index.ts";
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
import { AnswerBox, Btn, C, Card, Chip, Icon, LinkBtn, Screen, T, type IconName } from "./kit";
import { AppHeader } from "./AppHeader";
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
  const [rulesOpen, setRulesOpen] = useState(false);
  const [verdictOpen, setVerdictOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(id); }, []);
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
  const ruleRows = (a?.ruleLines ?? []).map((line) => {
    const m = line.match(/^(Avgift|Fee|Städning|Street cleaning|Max|Förbud|No parking)\s*(.*)$/);
    const k = m?.[1] ?? "";
    const kind: "fee" | "clean" | "max" | "ban" | "other" = /Avgift|Fee/.test(k) ? "fee" : /Städ|Street/.test(k) ? "clean" : k === "Max" ? "max" : /Förbud|No parking/.test(k) ? "ban" : "other";
    return { kind, sub: kind === "max" ? line : (m?.[2] || line) };
  });
  const rowTitle = { fee: t("rl.fee"), clean: t("rl.clean"), max: t("rl.maxTime"), ban: t("rl.ban"), other: t("rl.other") };
  const rowIcon: Record<string, IconName> = { fee: "check", clean: "broom", max: "clock", ban: "warning", other: "info" };
  const since = a ? new Date(a.startedAt) : null;
  const sameDay = since ? since.toDateString() === new Date(now).toDateString() : true;
  const elapsed = a ? formatMinutes(Math.max(0, Math.floor((now - a.startedAt) / 60000)), lang) : "";
  const verdictRow = (open: () => void) => (
    <Pressable onPress={open} accessibilityRole="button" testID="verdict-row" style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 14, marginBottom: 10 }}>
      {a?.deadlineAt ? (
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: C.green, alignItems: "center", justifyContent: "center" }}><Icon name="checkPlain" color="#fff" size={20} /></View>
      ) : (
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" }}><Icon name="info" color={C.blue} size={22} /></View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16, fontWeight: "800", color: C.navy }}>{a?.deadlineAt ? t("rl.may") : t("rl.noTime")}</Text>
        <Text style={T.mut}>{a?.deadlineAt ? t("mp2.moveBy", { time: whenText(lang, t, a.deadlineAt) }) : t("rl.noTimeSub")}</Text>
        {(globalThis as any).__V === "C" && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.border }}>
            <Icon name="warning" color={C.warnBar} size={16} />
            <Text style={{ flex: 1, fontSize: 13, fontWeight: "700", color: C.warnText }}>Nära en korsning: stå minst 10 m bort</Text>
          </View>
        )}
      </View>
      <Icon name="chevronRight" color={C.navy} size={20} />
    </Pressable>
  );

  if (rulesOpen && a) {
    return (
      <Screen top={<AppHeader ctl={ctl} />}>
        <View style={{ backgroundColor: C.card, borderRadius: 20, padding: 16, marginTop: -4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 14 }}>
            <Pressable onPress={() => setRulesOpen(false)} accessibilityRole="button" accessibilityLabel={t("common.back")} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -10 }}><Icon name="chevronLeft" color={C.navy} size={24} /></Pressable>
            <Text style={{ flex: 1, fontSize: 20, fontWeight: "900", color: C.navy }}>{t("rl.pageTitle")}</Text>
            <Pressable onPress={() => setRulesOpen(false)} accessibilityRole="button" accessibilityLabel={t("common.close")} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: -10 }}><Icon name="x" color={C.navy} size={24} /></Pressable>
          </View>
          {a.deadlineAt ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: C.greenSoft, borderRadius: 14, padding: 14 }}>
              <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.green, alignItems: "center", justifyContent: "center" }}><Icon name="checkPlain" color="#fff" size={22} /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 19, fontWeight: "900", color: C.navy }}>{t("rl.may")}</Text>
                <Text style={{ fontSize: 15, color: C.navy }}>{t("rl.moveByShort", { time: whenText(lang, t, a.deadlineAt) })}</Text>
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: C.blueSoft, borderRadius: 14, padding: 14 }}>
              <Icon name="info" color={C.blue} size={30} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 19, fontWeight: "900", color: C.navy }}>{t("rl.noTime")}</Text>
                <Text style={{ fontSize: 15, color: C.navy }}>{t("rl.noTimeSub")}</Text>
              </View>
            </View>
          )}
          <View style={{ marginTop: 6 }}>
            {[...ruleRows, ...(ruleRows.some((r) => r.kind === "other") ? [] : [{ kind: "other" as const, sub: t("rl.warnCity") }])].map((r, i) => (
              <View key={`${r.kind}${i}`} style={{ flexDirection: "row", gap: 14, alignItems: "center", paddingVertical: 14, borderTopWidth: 1, borderTopColor: C.line }}>
                {r.kind === "fee"
                  ? <View style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: C.blueFill, alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#fff", fontWeight: "900", fontSize: 18 }}>P</Text></View>
                  : <View style={{ width: 30, alignItems: "center" }}><Icon name={rowIcon[r.kind]} color={C.blue} size={28} /></View>}
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 16, fontWeight: "800", color: C.navy }}>{rowTitle[r.kind]}</Text>
                  <Text style={T.mut}>{r.sub}</Text>
                </View>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: C.blueSoft, borderRadius: 14, padding: 14, marginTop: 10 }}>
            <Icon name="info" color={C.blue} size={24} />
            <Text style={{ flex: 1, fontSize: 15, color: C.navy, lineHeight: 21 }}>{t("rl.mayBeWrong")}</Text>
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen top={<AppHeader ctl={ctl} />}>
      <View style={{ borderRadius: 16, overflow: "hidden" }}>
        <Map points={[{ lat: e.lat, lng: e.lng, kind: "car" as const }]} center={{ lat: e.lat, lng: e.lng }} height={parked ? 150 : 230} />
      </View>
      <Card style={{ marginTop: 10, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" }}><Icon name="car" color={C.blue} size={22} /></View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 18, fontWeight: "900", color: C.navy }}>{parked ? t("exit.stands") : t("exit.areYouParked")}</Text>
          <Text style={T.mut} numberOfLines={2}>{e.street || t("exit.here")}</Text>
          {(globalThis as any).__V === "B" && parked && <View style={{ flexDirection: "row", marginTop: 6 }}><Chip label="⚠ Nära korsning · minst 10 m" tone="yellow" /></View>}
        </View>
      </Card>
      {!parked && ans && <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={ans.sub} style={{ marginBottom: 10 }} />}
      {!parked ? (
        <>
          <Btn label={t("btn.start")} iconRight={op ? "ext" : undefined} variant="primary" onPress={() => { Clipboard.setStringAsync(e.street || "").catch(() => {}); openOwn(); void park(); }} />
          <LinkBtn label={t("exit.forget")} onPress={() => { clearAutoParked(); ctl.update({ lastExit: null }); }} />
        </>
      ) : (
        <>
          {a && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.greenSoft, borderRadius: 16, padding: 14, marginBottom: 10 }} accessibilityRole="timer">
              <Icon name="clock" color={C.green} size={28} />
              <View>
                <Text style={{ fontSize: 17, fontWeight: "900", color: C.navy }}>{t("park.sinceTime", { time: hm(a.startedAt) })}</Text>
                <Text style={{ fontSize: 14, color: C.navy }}>{sameDay ? t("park.today", { d: elapsed }) : elapsed}</Text>
              </View>
            </View>
          )}
          {a && verdictRow(() => setRulesOpen(true))}
          {(globalThis as any).__V === "A" && (
            <View accessibilityRole="alert" style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.yellowSoft, borderRadius: 12, paddingVertical: 9, paddingHorizontal: 12, marginBottom: 10 }}>
              <Icon name="warning" color={C.warnBar} size={18} />
              <Text style={{ flex: 1, fontSize: 14, fontWeight: "700", color: C.navy }}>Du är parkerad nära en korsning. Stå minst 10 m bort.</Text>
            </View>
          )}
          <Btn label={t("active.findCar")} icon="pin" variant="outline" onPress={() => openDirections(e.lat, e.lng)} />
          {op ? <Btn label={t("btn.end")} iconRight="ext" variant="primary" onPress={endParking} /> : <><Text style={[T.b, { marginTop: 8 }]}>{t("exit.pickApp")}</Text><OperatorPicker ctl={ctl} onPick={() => setChanging(false)} /></>}
          <LinkBtn label={t("btn.endHere")} onPress={() => ctl.stop()} />
        </>
      )}
    </Screen>
  );
}

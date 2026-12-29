import { BanWarning } from "../ui/BanWarning";
import { OperatorPicker } from "../ui/PayApp";
import { openOperatorApp, operatorOf } from "../operator-link";
import { useEffect, useRef, useState } from "react";
import { EXTRAS } from "../extras";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { cleaningReminderTimes, formatMinutes, getOperator, zoneLabel } from "../../../packages/core/src/index.ts";
import { answerFor, permitNote, whenText } from "../answer";
import { userProfile } from "../store";
import { useT } from "../i18n";
import { ruleText } from "../place-text";
import { checkLocation } from "../api";
import type { Ctl } from "../ctl";
import { AnswerBox, Btn, C, Card, Chip, LinkBtn, Screen, T, TopBar } from "../ui/kit";
import { Map } from "../ui/Map";
import { EndPick } from "../ui/EndPick";
import { DurationDial } from "../ui/ClockRing";

/** Rules for the street where the user parked, then a confirmation sheet. */
export function Zone({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  /** Parking time chosen for the countdown (minutes); null = until the rules say move. */
  const [mins, setMins] = useState<number | null>(60);
  const [byDate, setByDate] = useState(false);
  const pc = ctl.parkCheck;
  const a = pc?.check.assessment ?? null;
  const street = pc?.check.streetName ?? "";
  const back = () => ctl.go(null);

  // Slim flow (no rule verdict in 1.0): a found position starts the parking at once. Parking starts at once and the spot card shows.
  // Different rules on the street's two sides: ask which side the car is on before anything starts.
  const [sideBusy, setSideBusy] = useState(false);
  const needSide = !!pc && !!pc.check.sides && !pc.check.problem && !!a;
  const auto = !EXTRAS && !needSide && !!pc && (!!a || pc.check.problem === "network") && pc.check.problem !== "gps";
  const started = useRef(false);
  useEffect(() => {
    if (auto && !started.current) { started.current = true; void ctl.confirm(undefined); }
  }, [auto]); // eslint-disable-line react-hooks/exhaustive-deps

  // 1) Finding the position, 2) fetching the rules: show where we think the car is meanwhile.
  if (ctl.seek?.for === "park" || !pc || auto) return <Seeking ctl={ctl} />;
  if (needSide && pc && pc.check.sides) {
    const pick = async (i: 0 | 1 | null) => {
      setSideBusy(true);
      try {
        const c = i === null ? pc.check : await checkLocation(pc.fix.lat, pc.fix.lng, pc.fix.accuracy, i);
        await ctl.confirm(undefined, { fix: pc.fix, check: { ...c, sides: undefined } });
      } finally { setSideBusy(false); }
    };
    return (
      <Screen top={<TopBar title={street} onBack={back} />}>
        <Card style={{ backgroundColor: C.selected }}>
          <Text style={T.h3}>{t("side.title")}</Text>
          <Text style={[T.mut, { marginTop: 2 }]}>{t("side.why")}</Text>
          {pc.check.sides.map((sd, i) => (
            <Btn key={i} label={t("side.with", { what: sd.rules.length ? ruleText(lang, sd.rules[0]) : sd.rate })} variant="outline" disabled={sideBusy} onPress={() => pick(i as 0 | 1)} />
          ))}
          <LinkBtn label={t("side.unknown")} onPress={() => pick(null)} />
          <Text style={[T.small, { marginTop: 8 }]}>{t("side.strictWarn")}</Text>
        </Card>
      </Screen>
    );
  }
  const problem = pc.check.problem;
  if (problem && !a) {
    const acc = Math.round(pc.fix.accuracy);
    return (
      <Screen top={<TopBar title={street || t("seek.title")} onBack={back} />}>
        <Map points={[{ lat: pc.fix.lat, lng: pc.fix.lng, kind: "me", accuracy: pc.fix.accuracy }]} center={pc.fix} height={220} />
        <Card>
          {problem === "gps" ? (
            <>
              <AnswerBox tone="warn" label={t("seek.gpsLabel", { m: acc })} big={t("seek.gpsBig")} sub={t("seek.gpsSub")} />
              <Btn label={t("zone.retry")} variant="yellow" onPress={ctl.iParked} disabled={ctl.busy} />
              <LinkBtn label={t("seek.pickOnMap")} onPress={ctl.requestPick} />
            </>
          ) : (
            <>
              <AnswerBox tone="warn" label={t("seek.netLabel")} big={t("seek.netBig")} sub={t("seek.netSub")} />
              <Btn label={t("zone.retry")} variant="yellow" onPress={ctl.retryRules} disabled={ctl.busy} />
            </>
          )}
          <LinkBtn label={t("seek.orPhoto")} onPress={() => ctl.showTab("sign")} />
        </Card>
      </Screen>
    );
  }
  const ans = answerFor(a, lang, t, Date.now(), { noPermission: pc.check.noPermission, unclear: pc.check.unclear, reason: pc.check.match.confidence !== "high" ? pc.check.match.reason : undefined, extra: permitNote(pc.check, userProfile(ctl.st).boende, t) });
  const demoRules = pc.check.source === "demo";
  if (!a)
    return (
      <Screen top={<TopBar title={street || t("ans.unsure")} onBack={back} />}>
        <Card>
          <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={ans.sub} />
          <Btn label={t("btn.start")} sub={operatorOf(ctl.st) ? t("btn.openAppSub") : undefined} variant="yellow" onPress={() => { ctl.go(null); void ctl.startNow(); }} />
          <Btn label={t("home.camera")} variant="outline" onPress={() => ctl.showTab("sign")} />
          <LinkBtn label={t("zone.retry")} onPress={ctl.iParked} />
        </Card>
      </Screen>
    );

  const op = operatorOf(ctl.st);
  const isPaid = a.allowedNow && a.paidNow && !!a.zoneCode;
  const full0 = a.minutesUntilDeadline !== null && a.minutesUntilDeadline <= 720 ? Math.max(10, a.minutesUntilDeadline) : 360;
  const m0 = Math.min(mins ?? Math.min(60, full0), full0);
  const endTxt = mins === null ? null : new Date(Date.now() + m0 * 60_000).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  const payAndWatch = async () => { await ctl.confirm(mins ?? undefined); if (op) await openOperatorApp(op, a.zoneCode); };
  return (
    <Screen top={<TopBar title={street} onBack={back} />}>
      {EXTRAS && isPaid && (
        <Card>
          {op ? (
            <>
              <Text style={T.h3}>{t("pay2.how")}</Text>
              <Text style={[T.body, { marginTop: 4 }]}>{t(endTxt ? "pay2.steps" : "pay2.stepsNoEnd", { app: op.name, zone: zoneLabel(a.zoneCode!), time: endTxt ?? "" })}</Text>
            </>
          ) : (
            <>
              <Text style={T.h3}>{t("pay2.pickTitle")}</Text>
              <Text style={[T.mut, { marginTop: 2 }]}>{t("pay2.pickSub")}</Text>
              <OperatorPicker ctl={ctl} />
            </>
          )}
        </Card>
      )}
      <Card>
        <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
          {a.zoneCode && <Chip label={a.zoneCode} />}
          {demoRules && <Chip label={t("home.demoRules")} tone="yellow" />}
        </View>
        <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={ans.sub} />
        {a.allowedNow && !pc.check.unclear && <BanWarning />}
        {EXTRAS && a.allowedNow && a.minutesUntilDeadline !== null && (() => {
          const nowMs = Date.now();
          const cleaning = /^(Servicedag|Städning)/.test(a.deadlineReason ?? "") ? cleaningReminderTimes(nowMs + a.minutesUntilDeadline * 60_000, nowMs, { eveningMin: ctl.st.notif.cleanEveMin, beforeMin: ctl.st.notif.cleanBeforeMin, aheadMin: ctl.st.notif.cleanAheadMin }) : [];
          const times = cleaning.length
            ? cleaning.map((c) => whenText(lang, t, c.at, nowMs)).join(" · ")
            : whenText(lang, t, nowMs + Math.max(0, a.minutesUntilDeadline - ctl.st.notif.soonMinutes) * 60_000, nowMs);
          return <Text style={[T.small, { marginTop: 8 }]}>{t("active.remindAt", { time: times })}</Text>;
        })()}
        {EXTRAS && a.allowedNow && (
          <View style={{ marginTop: 14 }}>
            <Text style={[T.b, { marginBottom: 8 }]}>{t("zone.howLong")}</Text>
            {(() => {
              const cap = a.minutesUntilDeadline;
              const full = cap !== null && cap <= 720 ? Math.max(10, cap) : 360;
              const m = Math.min(mins ?? Math.min(60, full), full);
              const endText = new Date(Date.now() + m * 60_000).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" });
              return (
                <>
                  <DurationDial minutes={m} maxMin={full} onChange={setMins} top={mins === null ? t("ep.none") : formatMinutes(m, lang)} sub={mins === null ? "" : t("ep.endsShort", { time: endText })} />
                  <Text style={{ textAlign: "center", color: C.mut, marginTop: 4 }}>{t("ep.dragHint")}</Text>
                  {byDate && <EndPick onChange={setMins} maxMinutes={cap ?? undefined} />}
                  <LinkBtn label={byDate ? t("ep.useDial") : t("ep.byDate")} onPress={() => setByDate(!byDate)} />
                  {mins !== null && <LinkBtn label={t("ep.none")} onPress={() => setMins(null)} />}
                </>
              );
            })()}
          </View>
        )}
        {isPaid && op && <Btn label={t("pay2.go", { app: op.name })} variant="yellow" onPress={payAndWatch} disabled={ctl.busy} />}
        {isPaid && op && <LinkBtn label={t("pay2.only")} onPress={() => ctl.confirm(mins ?? undefined)} />}
        {a.allowedNow && !(isPaid && op) && (() => {
          const dl = a.minutesUntilDeadline;
          const nowMs = Date.now();
          const remindAt = dl !== null ? nowMs + Math.max(0, dl - ctl.st.notif.soonMinutes) * 60_000 : null;
          return (
            <>
              <Text style={[T.mut, { marginTop: 10 }]}>
                {remindAt !== null ? t("zone.watchExplain", { time: whenText(lang, t, remindAt, nowMs), min: ctl.st.notif.soonMinutes, deadline: whenText(lang, t, nowMs + dl! * 60_000, nowMs) }) : t("zone.watchExplainNone")}
              </Text>
              <Btn label={remindAt !== null ? t("zone.watchMove") : t("zone.watchSave")} variant="yellow" onPress={() => ctl.confirm(mins ?? undefined)} disabled={ctl.busy} />
            </>
          );
        })()}
        {!a.allowedNow && <LinkBtn label={t("active.toMap")} onPress={back} />}
        <LinkBtn label={t("home.camera")} onPress={() => ctl.showTab("sign")} />
      </Card>
      <Text style={[T.small, { textAlign: "center" }]}>{pc.check.source === "ltf" ? `${t("zone.sourceLtf")} ` : ""}{t("common.checkSigns")}</Text>
    </Screen>
  );
}

/** "Hittar din plats …" with the position on the map, then "Hämtar reglerna …". */
function Seeking({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  const sk = ctl.seek;
  const fix = sk?.fix ?? null;
  const shown = fix;
  const rules = sk?.stage === "rules";
  const acc = fix ? Math.round(fix.accuracy) : null;
  return (
    <Screen top={<TopBar title={t("seek.title")} onBack={ctl.cancelSeek} />}>
      {shown
        ? <Map points={[{ lat: shown.lat, lng: shown.lng, kind: "me", accuracy: shown.accuracy }]} center={shown} height={260} />
        : <View style={{ height: 260, backgroundColor: C.map, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={C.blue} size="large" /></View>}
      <Card>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <ActivityIndicator color={C.blue} />
          <View style={{ flex: 1 }}>
            <Text style={[T.h3, { marginBottom: 0 }]}>{rules ? t("seek.rules") : t("seek.gps")}</Text>
            <Text style={[T.mut, { marginTop: 2 }]}>
              {rules ? t("seek.rulesSub") : acc === null ? t("seek.gpsFirst") : acc <= 15 ? t("seek.gpsGood", { m: acc }) : t("seek.gpsWait", { m: acc })}
            </Text>
          </View>
        </View>
        <LinkBtn label={t("common.cancel")} color={C.mut} onPress={ctl.cancelSeek} />
      </Card>
    </Screen>
  );
}


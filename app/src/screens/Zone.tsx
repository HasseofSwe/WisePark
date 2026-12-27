import { BanWarning } from "../ui/BanWarning";
import { OperatorPicker } from "../ui/PayApp";
import { openOperatorApp } from "../operator-link";
import { useEffect, useRef, useState } from "react";
import * as Clipboard from "expo-clipboard";
import { EXTRAS } from "../extras";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { cleaningReminderTimes, formatMinutes, getOperator, zoneLabel } from "../../../packages/core/src/index.ts";
import { answerFor, permitNote, whenText } from "../answer";
import { userProfile } from "../store";
import { useT } from "../i18n";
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
  const auto = !EXTRAS && !!pc && (!!a || pc.check.problem === "network") && pc.check.problem !== "gps";
  const started = useRef(false);
  useEffect(() => {
    if (auto && !started.current) { started.current = true; void ctl.confirm(undefined); }
  }, [auto]); // eslint-disable-line react-hooks/exhaustive-deps

  // 1) Finding the position, 2) fetching the rules: show where we think the car is meanwhile.
  if (ctl.seek?.for === "park" || !pc || auto) return <Seeking ctl={ctl} />;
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
    return <NoRules ctl={ctl} street={street} tone={ans.tone} label={ans.label} big={ans.big} sub={ans.sub} />;

  const op = getOperator(ctl.st.operatorId);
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
        {a.allowedNow && !(isPaid && op) && <Btn label={t("zone.watch")} variant="yellow" onPress={() => ctl.confirm(mins ?? undefined)} disabled={ctl.busy} />}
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


/** No rules for this spot: a short yellow warning, but the user can always park, open their parking app and copy the address. */
function NoRules({ ctl, street, tone, label, big, sub }: { ctl: Ctl; street: string; tone: "ok" | "warn" | "no" | "info"; label: string; big: string; sub?: string }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  const op = getOperator(ctl.st.operatorId);
  return (
    <Screen top={<TopBar title={street || t("ans.unsure")} onBack={() => ctl.go(null)} />}>
      <Card>
        <AnswerBox tone={tone} label={label} big={big} sub={sub} />
        <Btn label={t("exit.park")} variant="yellow" onPress={() => ctl.confirm(undefined)} disabled={ctl.busy} />
        {op
          ? <Btn label={t("exit.openApp")} variant="outline" onPress={() => openOperatorApp(op, null)} />
          : <><Text style={[T.b, { marginTop: 10 }]}>{t("exit.pickApp")}</Text><OperatorPicker ctl={ctl} /></>}
        <Btn label={copied ? t("exit.copied") : t("exit.copy")} variant="outline" onPress={async () => { await Clipboard.setStringAsync(street || "").catch(() => {}); setCopied(true); }} />
        <LinkBtn label={t("home.camera")} onPress={() => ctl.showTab("sign")} />
        <LinkBtn label={t("zone.retry")} onPress={ctl.iParked} />
      </Card>
    </Screen>
  );
}

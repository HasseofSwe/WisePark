import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { whenText } from "../answer";
import { formatMinutes, getOperator, zoneLabel } from "../../../packages/core/src/index.ts";
import { reasonText, useT } from "../i18n";
import type { Ctl } from "../ctl";
import { Btn, C, Card, LinkBtn, Screen, T, TopBar } from "../ui/kit";
import { Map } from "../ui/Map";
import { EndPick } from "../ui/EndPick";
import { ClockRing, DurationDial } from "../ui/ClockRing";
import { NotifOffCard } from "../ui/Permission";
import { OperatorPicker } from "../ui/PayApp";
import { openOperatorApp } from "../operator-link";
import { ExitSpotCard } from "../ui/ExitSpotCard";
import { openDirections } from "../about";

const pad = (n: number) => String(n).padStart(2, "0");
/** 01:23:45 */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** Min parkering: no parking yet (one button), or the ongoing one with a countdown, extend, find the car and end. */
export function Active({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const a = ctl.st.active;
  const top = <TopBar title={t("tabs.parking")} />;
  const [now, setNow] = useState(Date.now());
  const [extending, setExtending] = useState(false);
  const [changing, setChanging] = useState(false);
  const [dialMin, setDialMin] = useState<number | null>(60);
  const [zoneOk, setZoneOk] = useState(false);
  useEffect(() => {
    if (!a) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [a?.sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!a)
    return (
      <Screen top={top}>
        <Card style={{ alignItems: "center", paddingVertical: 28 }}>
          <Text style={{ fontSize: 40 }}>🅿️</Text>
          <Text style={[T.h1, { marginTop: 8, textAlign: "center" }]}>{t("mp2.noneTitle")}</Text>
          <Text style={[T.mut, { marginTop: 6, textAlign: "center" }]}>{t("mp2.noneBody")}</Text>
        </Card>
        {ctl.st.endedNotice && Date.now() - ctl.st.endedNotice.at < 12 * 3600_000 && (
          <Card>
            <Text style={T.h3}>{t("ended.title")}</Text>
            <Text style={T.mut}>{ctl.st.endedNotice.street} · {t("ended.body")}</Text>
            {getOperator(ctl.st.operatorId) && <Btn label={t("exit.openNamed", { app: getOperator(ctl.st.operatorId)!.name })} variant="yellow" onPress={() => openOperatorApp(getOperator(ctl.st.operatorId)!, null)} />}
            <LinkBtn label={t("ended.ok")} onPress={() => ctl.update({ endedNotice: null })} />
          </Card>
        )}
        <ExitSpotCard ctl={ctl} />
        <Btn label={t("home.iParked")} variant="yellow" onPress={ctl.iParked} disabled={ctl.busy} />
      </Screen>
    );

  const until = a.endAt ?? a.deadlineAt;
  const left = until !== null ? until - now : null;
  const nextRem = a.reminders.find((r) => r.at > now);
  const notifOff = a.reminderIds.length === 0 && a.reminders.length > 0;
  // Extending makes sense when a time was chosen and the rules allow more.
  const room = a.endAt != null ? (a.deadlineAt ? Math.floor((a.deadlineAt - a.endAt) / 60_000) : Infinity) : 0;
  const canExtend = a.endAt != null && room >= 1;
  const end = async () => { await ctl.stop(); ctl.showTab("home"); };
  return (
    <Screen top={top}>
      <Map points={[{ ...a.parkedAt, kind: "car" as const }]} center={a.parkedAt} height={190} />
      <Card style={{ marginTop: 12 }}>
        <Text style={T.mut}>{t("home.parkedAt")}</Text>
        <Text style={[T.h1, { marginTop: 2 }]}>{a.street}{a.zoneCode ? ` · ${a.zoneCode}` : ""}</Text>
        <Text style={[T.small, { marginTop: 2 }]}>{t("mp2.since", { time: whenText(lang, t, a.startedAt, now) })}</Text>
        <View style={{ alignItems: "center", marginTop: 14 }}>
          {left === null ? (
            <Text style={[T.big, { fontSize: 22 }]}>{t("mp2.noLimitLeft")}</Text>
          ) : (
            <>
              <ClockRing fraction={(until! - now) / Math.max(60_000, until! - a.startedAt)} top={formatMinutes(Math.max(0, Math.ceil(left / 60_000)), lang)} sub={t("mp2.left").toUpperCase()} size={150} warn={left < 5 * 60_000} />
              <Text accessibilityLabel={`${clock(left)} ${t("mp2.left")}`} style={{ fontSize: 22, fontWeight: "900", marginTop: 8, color: left < 15 * 60_000 ? C.red : C.navy, fontVariant: ["tabular-nums"], letterSpacing: -1 }}>{clock(left)}</Text>
              <Text style={T.mut}>{t("mp2.left")} · {a.endAt ? t("mp2.endsAt", { time: whenText(lang, t, until!, now) }) : `${t("mp2.moveBy", { time: whenText(lang, t, until!, now) })}${a.deadlineReason ? ` · ${reasonText(lang, a.deadlineReason)}` : ""}`}</Text>
            </>
          )}
        </View>
        {until !== null && (
          <Text style={[T.body, { color: C.mut, marginTop: 12 }]}>
            {notifOff || !nextRem ? t("active.remindOff") : t("active.remindAt", { time: whenText(lang, t, nextRem.at, now) })}
          </Text>
        )}
      </Card>
      <Btn label={t("mp2.closedOff")} variant="yellow" onPress={end} disabled={ctl.busy} />
      <NotifOffCard />
      {canExtend && !extending && <Btn label={t("mp2.extend")} variant="yellow" onPress={() => setExtending(true)} />}
      {extending && (
        <Card>
          <Text style={T.h3}>{t("mp2.extendTitle")}</Text>
          <Text style={T.mut}>{t("mp2.extendNow", { left: clock(left ?? 0) })}</Text>
          {a.deadlineAt && <Text style={[T.small, { marginTop: 4 }]}>{t("mp2.capped", { time: whenText(lang, t, a.deadlineAt, now) })}</Text>}
          <View style={{ flexDirection: "row", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            {[30, 60].filter((m) => m <= room || m === 30).map((m) => (
              <Pressable key={m} onPress={async () => { await ctl.extend(m); setExtending(false); }} accessibilityRole="button" style={{ paddingVertical: 12, paddingHorizontal: 16, borderRadius: 14, borderWidth: 2, borderColor: C.blue }}>
                <Text style={{ fontWeight: "800", color: C.blue }}>{t("mp2.plus", { m: Math.min(m, room) })}</Text>
              </Pressable>
            ))}
          </View>
          <LinkBtn label={t("common.cancel")} color={C.mut} onPress={() => setExtending(false)} />
        </Card>
      )}
      {!changing && <LinkBtn label={t("mp2.change")} onPress={() => { setExtending(false); setChanging(true); }} />}
      {changing && (
        <Card>
          <Text style={T.h3}>{t("mp2.changeTitle")}</Text>
          <Text style={[T.mut, { marginBottom: 10 }]}>{t("mp2.changeSub")}</Text>
          {a.deadlineAt && <Text style={[T.small, { marginBottom: 8 }]}>{t("mp2.capped", { time: whenText(lang, t, a.deadlineAt, now) })}</Text>}
          {(() => {
            const cap = a.deadlineAt ? Math.max(1, Math.floor((a.deadlineAt - now) / 60_000)) : undefined;
            const full = cap !== undefined && cap <= 720 ? Math.max(10, cap) : 360;
            const m = Math.min(dialMin ?? Math.min(60, full), full);
            const endText = new Date(now + m * 60_000).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" });
            return (
              <>
                <DurationDial minutes={m} maxMin={full} onChange={setDialMin} top={dialMin === null ? t("ep.none") : formatMinutes(m, lang)} sub={dialMin === null ? "" : t("ep.endsShort", { time: endText })} />
                <Text style={{ textAlign: "center", color: C.mut, marginTop: 4 }}>{t("ep.dragHint")}</Text>
                <Btn label={t("ep.save")} variant="yellow" onPress={async () => { await ctl.setDuration(dialMin === null ? null : m); setChanging(false); }} />
                <EndPick onChange={async (v) => { await ctl.setDuration(v); setChanging(false); }} maxMinutes={cap} />
                {dialMin !== null && <LinkBtn label={t("ep.none")} onPress={() => setDialMin(null)} />}
              </>
            );
          })()}
          <LinkBtn label={t("common.cancel")} color={C.mut} onPress={() => setChanging(false)} />
        </Card>
      )}
      {a.zoneCode && (() => {
        const op = getOperator(ctl.st.operatorId);
        const end = until !== null ? new Date(until).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" }) : null;
        return (
          <Card>
            {op ? (
              <>
                <Text style={T.h3}>{t("pay2.how")}</Text>
                <Text style={[T.body, { marginTop: 4 }]}>{t(end ? "pay2.steps" : "pay2.stepsNoEnd", { app: op.name, zone: zoneLabel(a.zoneCode!), time: end ?? "" })}</Text>
                <Btn label={t("pay2.go", { app: op.name })} variant="yellow" onPress={() => openOperatorApp(op, a.zoneCode)} />
                <LinkBtn label={t("pay.change")} onPress={() => ctl.update({ operatorId: null })} />
              </>
            ) : (
              <>
                <Text style={T.h3}>{t("pay2.pickTitle")}</Text>
                <Text style={[T.mut, { marginTop: 2 }]}>{t("pay2.pickSub")}</Text>
                <OperatorPicker ctl={ctl} />
              </>
            )}
          </Card>
        );
      })()}
      <Btn label={t("active.findCar")} variant="primary" onPress={() => openDirections(a.parkedAt.lat, a.parkedAt.lng)} />
      {a.zoneCode && (
        <Card>
          {zoneOk ? (
            <Text style={T.body}>{t("zc.done")}</Text>
          ) : (
            <>
              <Text style={T.h3}>{t("zc.title")}</Text>
              <Text style={[T.mut, { marginTop: 4 }]}>{t("zc.body", { zone: a.zoneCode })}</Text>
              <Btn label={t("zc.yes")} variant="outline" onPress={() => setZoneOk(true)} />
              <Btn label={t("zc.no")} variant="outline" onPress={() => ctl.showTab("sign")} />
            </>
          )}
        </Card>
      )}
    </Screen>
  );
}

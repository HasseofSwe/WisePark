import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { DEMO, TEST_TOOLS } from "../api";
import { whenText } from "../answer";
import { duration, reasonText, useT } from "../i18n";
import type { Ctl } from "../ctl";
import { AnswerBox, Btn, C, Card, Chip, LinkBtn, Ring, Screen, Segmented, Sheet, T, TopBar } from "../ui/kit";
import { SpacingCard } from "../ui/SpacingCard";
import { NotifOffCard } from "../ui/Permission";
import { openDirections } from "../about";
import { HubRow } from "../ui/HubRow";

/** Countdown: "2:05:09", or "5 d 3 tim" when more than a day is left. */
function hms(ms: number, lang: "sv" | "en" = "sv") {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s >= 86_400) {
    const d = Math.floor(s / 86_400), h = Math.floor((s % 86_400) / 3600);
    return lang === "sv" ? `${d} d ${h} tim` : `${d} d ${h} h`;
  }
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Ongoing parking: countdown, "flytta senast", one button to end. */
export function Active({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const [now, setNow] = useState(Date.now());
  const [ending, setEnding] = useState(false);
  const [extending, setExtending] = useState(false);
  const [extra, setExtra] = useState("30");
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const a = ctl.st.active;
  const op = ctl.operator;
  const loc = lang === "sv" ? "sv-SE" : "en-GB";
  const hm = (ms: number) => new Date(ms).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" });
  const home = () => ctl.showTab("home");
  const top = <TopBar title={t("tabs.parking")} />;
  const stopAndHome = async () => { setEnding(false); await ctl.stop(); home(); };
  const end_ = () => (a && !a.paid && op ? setEnding(true) : stopAndHome());

  const more = (
    <>
      <Text style={[T.h3, { marginTop: 14, marginLeft: 4 }]}>{t("park.more")}</Text>
      <Card>
        <HubRow first icon="history" title={t("hist.title")} sub={t("park.historySub")} onPress={() => ctl.showTab("history")} />
        <HubRow icon="disc" title={t("pdisc.title")} sub={t("park.pdiscSub")} onPress={() => ctl.go("pdisc")} />
        <HubRow icon="house" title={t("boende.title")} sub={t("park.boendeSub")} onPress={() => ctl.go("boende")} />
      </Card>
    </>
  );

  if (!a)
    return (
      <Screen top={top}>
        <Card>
          <Text style={T.h3}>{t("active.none")}</Text>
          <Text style={T.mut}>{t("active.noneSub")}</Text>
          <LinkBtn label={t("active.toMap")} onPress={home} />
        </Card>
        {more}
      </Screen>
    );

  const endSheet = ending && op && (
    <Sheet onClose={() => setEnding(false)}>
      <Text style={[T.h1, { marginBottom: 6 }]}>{t("end.title")}</Text>
      <Text style={T.mut}>{t("end.body", { app: op.name })}</Text>
      <Btn label={t("end.openStop", { app: op.name })} variant="yellow" onPress={async () => { await ctl.openOperator(a.zoneCode); await stopAndHome(); }} />
      <LinkBtn label={t("end.onlyHere")} onPress={stopAndHome} />
    </Sheet>
  );

  if (a.departed)
    return (
      <View style={{ flex: 1 }}>
        <Screen top={top}>
          <Card>
            <AnswerBox tone="no" label={t("active.departedTitle")} big={a.street} sub={t("active.departedBody", { street: a.street })} />
            <Btn label={t("active.end")} variant="yellow" onPress={end_} disabled={ctl.busy} />
            <LinkBtn label={t("active.stillHere")} onPress={ctl.stillParked} />
            <LinkBtn label={t("active.findCar")} onPress={() => openDirections(a.parkedAt.lat, a.parkedAt.lng)} />
          </Card>
        </Screen>
        {endSheet}
      </View>
    );

  const end = a.endAt ?? a.deadlineAt;
  const left = end ? end - now : null;
  const total = end ? end - a.startedAt : 1;
  const nextRem = a.reminders.find((r) => r.at > now && (r.kind !== "paid"));
  const notifOff = a.reminderIds.length === 0 && a.reminders.length > 0;
  const base = Math.max(now, end ?? now);
  const proposed = base + Number(extra) * 60_000;
  const capped = a.deadlineAt !== null ? Math.min(proposed, a.deadlineAt) : proposed;
  const atMax = a.deadlineAt !== null && (a.endAt ?? a.deadlineAt) >= a.deadlineAt;
  const payInApp = !!op && !a.paid;

  return (
    <View style={{ flex: 1 }}>
      <Screen top={top}>
        <Card style={{ alignItems: "center" }}>
          <Text style={T.mut}>{a.street}{a.zoneCode ? ` · ${a.zoneCode}` : ""}</Text>
          {left !== null ? (
            <Ring fraction={left / total} warn={left < ctl.st.notif.soonMinutes * 60_000}>
              <Text style={{ fontSize: left >= 86_400_000 ? 30 : 34, fontWeight: "900", color: C.navy, fontVariant: ["tabular-nums"] }}>{hms(left, lang)}</Text>
              <Text style={T.mut}>{t("active.left", { time: left >= 12 * 3_600_000 ? whenText(lang, t, end!, now) : hm(end!) })}</Text>
            </Ring>
          ) : (
            <Ring fraction={1}>
              <Text style={{ fontSize: 26, fontWeight: "900", color: C.navy }}>{duration(lang, Math.floor((now - a.startedAt) / 60_000))}</Text>
              <Text style={T.mut}>{t("active.since", { time: hm(a.startedAt) })}</Text>
            </Ring>
          )}
          {end ? (
            <>
              <Text style={{ fontSize: 20, fontWeight: "900", color: a.endAt ? C.navy : C.red, textAlign: "center" }}>{a.endAt ? t("active.parkedUntil", { time: whenText(lang, t, end, now) }) : t("active.moveByLine", { time: whenText(lang, t, end, now) })}</Text>
              <Text style={[T.body, { color: C.mut, marginTop: 2, textAlign: "center" }]}>
                {notifOff || !nextRem ? t("active.remindOff") : t("active.remindAt", { time: whenText(lang, t, nextRem.at, now) })}
              </Text>
              {a.endAt && a.deadlineAt && <Text style={[T.small, { marginTop: 4, textAlign: "center" }]}>{t("extend.maxNote", { time: whenText(lang, t, a.deadlineAt, now) })}</Text>}
            </>
          ) : (
            <Text style={[T.body, { color: C.mut, textAlign: "center" }]}>{t("home.watching")}</Text>
          )}
          <View style={{ marginTop: 10 }}>
            <Chip label={a.paid ? (DEMO ? t("active.paidDemo") : t("active.paidIn", { app: op?.name ?? "" })) : t("active.watching")} tone="green" />
          </View>
          <View style={{ alignSelf: "stretch" }}><SpacingCard ctl={ctl} compact /></View>
        </Card>

        <NotifOffCard />
        <Btn label={t("active.end")} variant="yellow" onPress={end_} disabled={ctl.busy} />
        <LinkBtn label={t("extend.link")} onPress={() => setExtending(true)} />
        <LinkBtn label={t("active.findCar")} onPress={() => openDirections(a.parkedAt.lat, a.parkedAt.lng)} />
        <Text style={[T.small, { textAlign: "center", marginTop: 10 }]}>{t("active.bgHint")}</Text>
        {TEST_TOOLS && <LinkBtn label={t("active.simulate")} color={C.mut} onPress={ctl.simulateDeparture} />}
        {more}
      </Screen>
      {endSheet}
      {extending && (
        <Sheet onClose={() => setExtending(false)}>
          <Text style={[T.h1, { marginBottom: 6 }]}>{t("extend.title")}</Text>
          {atMax ? (
            <>
              <AnswerBox tone="no" label={t("extend.atMax")} big={whenText(lang, t, a.deadlineAt!, now)} sub={a.deadlineReason ? reasonText(lang, a.deadlineReason) : undefined} />
              <LinkBtn label={t("common.close")} onPress={() => setExtending(false)} />
            </>
          ) : (
            <>
              <Segmented options={[["15", "+15 min"], ["30", "+30 min"], ["60", lang === "sv" ? "+1 tim" : "+1 h"], ["120", lang === "sv" ? "+2 tim" : "+2 h"]].map(([id, label]) => ({ id, label }))} value={extra} onChange={setExtra} />
              {a.deadlineAt !== null && <Text style={[T.small, { marginTop: 8 }]}>{t("extend.maxNote", { time: whenText(lang, t, a.deadlineAt, now) })}</Text>}
              <Btn
                label={payInApp ? t("extend.btnApp", { time: hm(capped), app: op!.name }) : t("extend.btn", { time: hm(capped) })}
                variant="yellow"
                onPress={async () => { setExtending(false); await ctl.extend(Number(extra), payInApp); }}
              />
              {payInApp && <LinkBtn label={t("extend.onlyHere")} onPress={async () => { setExtending(false); await ctl.extend(Number(extra), false); }} />}
              <LinkBtn label={t("common.cancel")} color={C.mut} onPress={() => setExtending(false)} />
            </>
          )}
        </Sheet>
      )}
    </View>
  );
}

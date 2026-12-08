import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { DEMO, TEST_TOOLS } from "../api";
import { whenText } from "../answer";
import { duration, reasonText, useT } from "../i18n";
import type { Ctl } from "../ctl";
import { AnswerBox, Btn, C, Card, Chip, Icon, LinkBtn, Ring, RiskLine, Screen, Segmented, Sheet, ShortBtn, ShortRow, T, TopBar, type IconName } from "../ui/kit";
import { ProfileBtn } from "../ui/ProfileBtn";
import { boendeState, stockholmDate } from "../../../packages/core/src/index.ts";
import { currentCar } from "../store";

/** Module-level: the last "Förläng" request from the map that this screen has opened. */
let extendHandled = 0;

function Line({ icon, title, sub, first }: { icon: IconName; title: string; sub: string; first?: boolean }) {
  return (
    <View style={{ flexDirection: "row", gap: 12, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderTopColor: C.line }}>
      <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" }}><Icon name={icon} color={C.blue} size={18} /></View>
      <View style={{ flex: 1 }}>
        <Text style={T.b}>{title}</Text>
        <Text style={T.mut}>{sub}</Text>
      </View>
    </View>
  );
}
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
  // "Förläng" on the map opens the sheet here.
  useEffect(() => {
    if (ctl.extendReq === extendHandled) return;
    extendHandled = ctl.extendReq;
    if (ctl.st.active && !ctl.st.active.departed) setExtending(true);
  }, [ctl.extendReq]); // eslint-disable-line react-hooks/exhaustive-deps
  const a = ctl.st.active;
  const op = ctl.operator;
  const loc = lang === "sv" ? "sv-SE" : "en-GB";
  const hm = (ms: number) => new Date(ms).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" });
  const home = () => ctl.showTab("home");
  const top = <TopBar title={t("tabs.parking")} right={<ProfileBtn ctl={ctl} />} />;
  const stopAndHome = async () => { setEnding(false); await ctl.stop(); home(); };
  const end_ = () => (a && !a.paid && op ? setEnding(true) : stopAndHome());

  const myCar = currentCar(ctl.st);
  const bs = myCar?.boende ? boendeState(myCar.boendePeriod, stockholmDate(new Date())) : null;
  const boendeSub = !myCar?.boende || !bs ? t("park.boendeStart")
    : bs.kind === "none" ? t("park.boendeUnfinished")
    : bs.kind === "expired" ? t("boende.expiredLabel")
    : bs.kind === "subscription" ? `${myCar.boende} · ${t("boende.subBig")}`
    : bs.kind === "active" ? `${myCar.boende} · ${bs.daysLeft === 1 ? t("boende.left1") : t("boende.left", { n: bs.daysLeft })}`
    : myCar.boende;
  const more = (
    <>
      <Text style={[T.h3, { marginTop: 14, marginLeft: 4 }]}>{t("park.more")}</Text>
      <Card>
        <HubRow first icon="history" title={t("hist.title")} sub={t("park.historySub")} onPress={() => ctl.showTab("history")} />
        <HubRow icon="disc" title={t("pdisc.title")} sub={t("park.pdiscSub")} onPress={() => ctl.go("pdisc")} />
        <HubRow icon="house" title={t("boende.title")} sub={boendeSub} onPress={() => ctl.go("boende")} />
      </Card>
    </>
  );

  if (!a)
    return (
      <Screen top={top}>
        <Card>
          <Text style={T.h3}>{t("active.none")}</Text>
          <Text style={T.mut}>{t("active.noneSub2")}</Text>
          <Btn label={t("home.iParked")} variant="yellow" onPress={ctl.iParked} disabled={ctl.busy} />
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
  const nextRem = [...a.reminders].sort((x, y) => x.at - y.at).find((r) => r.at > now);
  const notifOff = a.reminderIds.length === 0 && a.reminders.length > 0;
  const base = Math.max(now, end ?? now);
  const proposed = base + Number(extra) * 60_000;
  const capped = a.deadlineAt !== null ? Math.min(proposed, a.deadlineAt) : proposed;
  const atMax = a.deadlineAt !== null && (a.endAt ?? a.deadlineAt) >= a.deadlineAt;
  const payInApp = !!op && !a.paid;
  const evening = a.reminders.find((r) => r.kind === "evening" && r.at > now);
  const risk = a.deadlineAt && a.deadlineReason && (a.endAt == null ? !!evening : a.deadlineAt > a.endAt)
    ? `${reasonText(lang, a.deadlineReason)} ${whenText(lang, t, a.deadlineAt, now)}.` + (evening ? ` ${t("home.eveningNote", { time: whenText(lang, t, evening.at, now) })}` : "")
    : null;
  const remindWhat = (k?: string) => t(k === "end" ? "active.remEnd" : k === "evening" ? "active.remEvening" : k === "paid" ? "active.remPaid" : "active.remMove");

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
              {a.endAt && a.deadlineAt && <Text style={[T.small, { marginTop: 4, textAlign: "center" }]}>{t("extend.maxNote", { time: whenText(lang, t, a.deadlineAt, now) })}</Text>}
            </>
          ) : (
            <Text style={[T.body, { color: C.mut, textAlign: "center" }]}>{t("home.watching")}</Text>
          )}
          <View style={{ alignSelf: "stretch" }}><SpacingCard ctl={ctl} compact /></View>
        </Card>

        <Card>
          <Line first icon="bell" title={nextRem && !notifOff ? t("active.remindAt", { time: whenText(lang, t, nextRem.at, now) }) : t("active.remindOff")} sub={nextRem && !notifOff ? remindWhat(nextRem.kind) : t("active.remindOffSub")} />
          <Line icon="open" title={t("park.payment")} sub={a.paidSaid ? t("park.youSaidAt", { app: a.paidSaid, time: hm(a.startedAt) }) : a.paid ? (DEMO ? t("active.paidDemo") : t("active.paidIn", { app: op?.name ?? "" })) : a.noFee ? t("park.free") : t("park.noPaySaved")} />
          {risk && <RiskLine text={risk} />}
        </Card>

        <NotifOffCard />
        <ShortRow>
          <ShortBtn icon="plus" label={t("extend.short")} onPress={() => setExtending(true)} />
          <ShortBtn icon="pin" label={t("active.findCar")} onPress={() => openDirections(a.parkedAt.lat, a.parkedAt.lng)} />
        </ShortRow>
        <Btn label={t("active.end")} variant="outline" onPress={end_} disabled={ctl.busy} />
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

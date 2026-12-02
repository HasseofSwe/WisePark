import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { DEMO } from "../api";
import { whenText } from "../answer";
import { duration, reasonText, useT } from "../i18n";
import type { Ctl } from "../ctl";
import { AnswerBox, Badge, Btn, C, Card, Chip, LinkBtn, Ring, Row, Screen, Sheet, T, TopBar } from "../ui/kit";

function hms(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Ongoing parking: countdown, "flytta senast", one button to end. */
export function Active({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const [now, setNow] = useState(Date.now());
  const [ending, setEnding] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const a = ctl.st.active;
  const op = ctl.operator;
  const loc = lang === "sv" ? "sv-SE" : "en-GB";
  const hm = (ms: number) => new Date(ms).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" });
  const home = () => ctl.showTab("home");
  const top = <TopBar title={t("active.title")} onBack={home} />;
  const stopAndHome = async () => { setEnding(false); await ctl.stop(); home(); };
  const end = () => (a && !a.paid && op ? setEnding(true) : stopAndHome());

  if (!a)
    return (
      <Screen top={top}>
        <Card>
          <Text style={T.h3}>{t("active.none")}</Text>
          <Text style={T.mut}>{t("active.noneSub")}</Text>
          <LinkBtn label={t("active.toMap")} onPress={home} />
        </Card>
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
            <Btn label={t("active.end")} variant="yellow" onPress={end} disabled={ctl.busy} />
            <LinkBtn label={t("active.stillHere")} onPress={ctl.stillParked} />
          </Card>
        </Screen>
        {endSheet}
      </View>
    );

  const left = a.deadlineAt ? a.deadlineAt - now : null;
  const total = a.deadlineAt ? a.deadlineAt - a.startedAt : 1;
  const nextRem = a.reminders.find((r) => r.at > now);

  return (
    <View style={{ flex: 1 }}>
      <Screen top={top}>
        <Card style={{ alignItems: "center" }}>
          <Text style={T.mut}>{a.street}{a.zoneCode ? ` · ${a.zoneCode}` : ""}</Text>
          {left !== null ? (
            <Ring fraction={left / total} warn={left < ctl.st.notif.soonMinutes * 60_000}>
              <Text style={{ fontSize: 34, fontWeight: "900", color: C.navy, fontVariant: ["tabular-nums"] }}>{hms(left)}</Text>
              <Text style={T.mut}>{t("active.left", { time: hm(a.deadlineAt!) })}</Text>
            </Ring>
          ) : (
            <Ring fraction={1}>
              <Text style={{ fontSize: 26, fontWeight: "900", color: C.navy }}>{duration(lang, Math.floor((now - a.startedAt) / 60_000))}</Text>
              <Text style={T.mut}>{t("active.since", { time: hm(a.startedAt) })}</Text>
            </Ring>
          )}
          <View style={{ alignSelf: "center" }}>
            <Chip label={a.paid ? (DEMO ? t("active.paidDemo") : t("active.paidIn", { app: op?.name ?? "" })) : t("active.watching")} tone="green" />
          </View>
          {a.deadlineAt ? (
            <AnswerBox
              tone="warn"
              label={t("active.moveByLabel")}
              big={whenText(lang, t, a.deadlineAt, now)}
              sub={(a.deadlineReason ? `${reasonText(lang, a.deadlineReason)}. ` : "") + (nextRem ? t("active.moveBySub", { time: hm(nextRem.at) }) : t("active.moveBySubPlain"))}
              style={{ marginTop: 12, alignSelf: "stretch" }}
            />
          ) : (
            <AnswerBox tone="ok" label={t("status.watching")} big={t("ans.noLimit")} sub={t("active.moveBySubPlain")} style={{ marginTop: 12, alignSelf: "stretch" }} />
          )}
        </Card>

        <Btn label={t("active.end")} variant="yellow" onPress={end} disabled={ctl.busy} />
        {op && !a.paid && <LinkBtn label={t("active.extendIn", { app: op.name })} onPress={() => ctl.openOperator(a.zoneCode)} />}

        <Card style={{ marginTop: 12 }}>
          <Text style={T.h3}>{t("active.remind")}</Text>
          {a.reminders.length === 0 && <Text style={T.mut}>{a.reminderIds.length === 0 && a.deadlineAt ? t("active.notifOff") : t("active.remindNone")}</Text>}
          {a.reminders.map((r, i) => (
            <Row key={i} first={i === 0}>
              <Badge text={String(i + 1)} tone={i === a.reminders.length - 1 ? "yellow" : "blue"} />
              <View style={{ flex: 1 }}>
                <Text style={T.b}>{hm(r.at)}</Text>
                <Text style={T.mut}>{r.body}</Text>
              </View>
            </Row>
          ))}
          <Text style={[T.small, { marginTop: 8 }]}>{t("active.bgHint")}</Text>
        </Card>
        {DEMO && <LinkBtn label={t("active.simulate")} color={C.mut} onPress={ctl.simulateDeparture} />}
      </Screen>
      {endSheet}
    </View>
  );
}

import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { DEMO } from "../api";
import { duration, reasonText, useT } from "../i18n";
import type { Ctl } from "../ctl";
import { Badge, Btn, C, Card, Chip, Ring, Row, Screen, T, TopBar } from "../ui/kit";

function hms(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function Active({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const a = ctl.st.active;
  const op = ctl.operator;
  const loc = lang === "sv" ? "sv-SE" : "en-GB";
  const hm = (ms: number) => new Date(ms).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" });

  if (!a)
    return (
      <Screen top={<TopBar title={t("active.title")} />}>
        <Card>
          <Text style={T.h3}>{t("active.none")}</Text>
          <Text style={T.mut}>{t("active.noneSub")}</Text>
        </Card>
      </Screen>
    );

  if (a.departed)
    return (
      <Screen top={<TopBar title={t("active.title")} />}>
        <Card style={{ backgroundColor: C.yellowSoft, borderWidth: 2, borderColor: C.yellow }}>
          <Text style={T.h3}>{t("active.departedTitle")}</Text>
          <Text style={T.mut}>{t("active.departedBody", { street: a.street })}</Text>
          {!a.paid && (
            <Btn label={op ? t("push.stopIn", { app: op.name }) : t("push.openApp")} onPress={() => (op ? ctl.openOperator(a.zoneCode) : ctl.go("operator"))} />
          )}
          <Btn label={a.paid ? t("active.stop") : t("active.iStopped")} variant={a.paid ? "primary" : "outline"} onPress={ctl.stop} />
          <Btn label={t("active.stillHere")} variant="grey" onPress={ctl.stillParked} />
        </Card>
      </Screen>
    );

  const left = a.deadlineAt ? a.deadlineAt - now : null;
  const total = a.deadlineAt ? a.deadlineAt - a.startedAt : 1;

  return (
    <Screen top={<TopBar title={t("active.title")} />}>
      <Card style={{ alignItems: "center" }}>
        <Text style={T.mut}>{a.street}{a.zoneCode ? ` · ${a.zoneCode}` : ""}</Text>
        {left !== null ? (
          <Ring fraction={left / total} warn={left < 15 * 60_000}>
            <Text style={{ fontSize: 34, fontWeight: "900", color: C.navy, fontVariant: ["tabular-nums"] }}>{hms(left)}</Text>
            <Text style={T.mut}>{t("active.left", { time: hm(a.deadlineAt!) })}</Text>
          </Ring>
        ) : (
          <Ring fraction={1}>
            <Text style={{ fontSize: 26, fontWeight: "900", color: C.navy }}>{duration(lang, Math.floor((now - a.startedAt) / 60_000))}</Text>
            <Text style={T.mut}>{t("active.since", { time: hm(a.startedAt) })}</Text>
          </Ring>
        )}
        {a.deadlineReason && <Text style={[T.body, T.b]}>{reasonText(lang, a.deadlineReason)}</Text>}
        <View style={{ marginTop: 6 }}>
          <Chip label={a.paid ? (DEMO ? t("active.paidDemo") : t("active.paidIn", { app: op?.name ?? "" })) : t("active.watching")} tone="green" />
        </View>
      </Card>

      <Card>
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

      {op && !a.paid && <Btn label={t("active.extend", { app: op.name })} onPress={() => ctl.openOperator(a.zoneCode)} />}
      <Btn label={t("active.stop")} variant="grey" onPress={ctl.stop} disabled={ctl.busy} />
      {DEMO && <Btn label={t("active.simulate")} variant="outline" onPress={ctl.simulateDeparture} />}
    </Screen>
  );
}

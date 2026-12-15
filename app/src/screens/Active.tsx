import { Text } from "react-native";
import { whenText } from "../answer";
import { reasonText, useT } from "../i18n";
import type { Ctl } from "../ctl";
import { AnswerBox, Btn, C, Card, LinkBtn, Screen, T, TopBar } from "../ui/kit";
import { NotifOffCard } from "../ui/Permission";
import { openDirections } from "../about";

/** Ongoing parking: where the car is, "flytta senast", find the car, one button to end. */
export function Active({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const a = ctl.st.active;
  const top = <TopBar title={t("tabs.parking")} />;
  const home = () => ctl.showTab("home");
  const end = async () => { await ctl.stop(); home(); };
  const op = ctl.operator;
  const stopInApp = async () => { await ctl.openOperator(a?.zoneCode ?? null); await end(); };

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

  const until = a.deadlineAt;
  const nextRem = a.reminders.find((r) => r.at > Date.now());
  const notifOff = a.reminderIds.length === 0 && a.reminders.length > 0;
  return (
    <Screen top={top}>
      <Card>
        <Text style={T.mut}>{t("home.parkedAt")}</Text>
        <Text style={[T.h1, { marginTop: 2 }]}>{a.street}{a.zoneCode ? ` · ${a.zoneCode}` : ""}</Text>
        {until ? (
          <AnswerBox tone="warn" label={t("active.moveByLabel")} big={whenText(lang, t, until)} sub={a.deadlineReason ? reasonText(lang, a.deadlineReason) : undefined} style={{ marginTop: 10 }} />
        ) : (
          <AnswerBox tone="ok" label={t("status.watching")} big={t("ans.noLimit")} style={{ marginTop: 10 }} />
        )}
        {until && (
          <Text style={[T.body, { color: C.mut, marginTop: 8 }]}>
            {notifOff || !nextRem ? t("active.remindOff") : t("active.remindAt", { time: whenText(lang, t, nextRem.at) })}
          </Text>
        )}
      </Card>
      {a.departed && (
        <Card>
          <AnswerBox tone="no" label={t("active.departedTitle")} big={a.street} sub={t("active.departedBody", { street: a.street })} />
          <Btn label={t("active.stillHere")} variant="grey" onPress={ctl.stillParked} />
        </Card>
      )}
      <NotifOffCard />
      <Btn label={t("active.findCar")} variant={a.feeZone ? "outline" : "yellow"} onPress={() => openDirections(a.parkedAt.lat, a.parkedAt.lng)} />
      {a.feeZone && (
        <Btn label={op ? t("end.openStop", { app: op.name }) : t("zone.payPick")} variant="yellow" onPress={op ? stopInApp : () => ctl.go("operator")} disabled={ctl.busy} />
      )}
      <Btn label={a.feeZone ? t("end.onlyHere") : t("active.end")} variant="grey" onPress={end} disabled={ctl.busy} />
    </Screen>
  );
}

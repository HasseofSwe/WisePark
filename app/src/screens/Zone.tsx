import { Platform, Text, View } from "react-native";
import { estimateCost, reminderPlan } from "../../../packages/core/src/index.ts";
import { DEMO } from "../api";
import { duration, reasonText, useT } from "../i18n";
import type { Ctl } from "../ctl";
import { Badge, Btn, Card, Chip, Row, Screen, T, TopBar } from "../ui/kit";

const PAYMENTS_ENABLED = Platform.OS !== "web";

export function Zone({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const pc = ctl.parkCheck;
  const a = pc?.check.assessment ?? null;
  const street = pc?.check.streetName ?? "";
  const op = ctl.operator;
  const back = () => ctl.go(null);

  if (!pc) return null;
  if (!a)
    return (
      <Screen top={<TopBar title={street || t("home.uncertain")} onBack={back} />}>
        <Card>
          <Text style={[T.big, T.bad]}>{t("home.uncertain")}</Text>
          <Text style={T.mut}>{pc.check.match.confidence !== "high" ? pc.check.match.reason : ""}</Text>
          <Text style={T.mut}>{t("zone.uncertainBody")}</Text>
          <Btn label={t("zone.retry")} onPress={ctl.iParked} />
        </Card>
      </Screen>
    );

  const plan = reminderPlan(a, street);
  const now = Date.now();
  const at = (min: number) => new Date(now + min * 60_000).toLocaleString(lang === "sv" ? "sv-SE" : "en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <Screen top={<TopBar title={street} onBack={back} />}>
      <Card>
        <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
          {a.zoneCode && <Chip label={a.zoneCode} />}
          {DEMO && <Chip label={t("home.demoRules")} tone="yellow" />}
          {a.upcoming.some((u) => u.rule.kind === "service_day") && <Chip label={lang === "sv" ? "Städgata" : "Street cleaning"} tone="yellow" />}
        </View>
        <Text style={[T.big, a.allowedNow ? T.ok : T.bad, { marginTop: 8 }]}>{a.allowedNow ? t("zone.mayPark") : t("zone.mayNotPark")}</Text>
        {a.blockers.map((b) => (
          <Text key={b} style={[T.body, T.bad]}>• {reasonText(lang, b)}</Text>
        ))}
        {a.paidNow && a.pricePerHourSek !== null && (
          <Text style={T.body}>{t("zone.paid", { zone: a.zoneCode ?? "", price: a.pricePerHourSek, cost: estimateCost(a.pricePerHourSek, 60) })}</Text>
        )}
        {!a.paidNow && a.allowedNow && <Text style={T.body}>{t("zone.free")}</Text>}
        {a.upcoming.filter((u) => u.rule.kind === "paid").slice(0, 1).map((u) => (
          <Text key="paid" style={T.body}>{t("zone.paidStarts", { in: duration(lang, u.minutesUntil) })}</Text>
        ))}
        {a.minutesUntilDeadline !== null && a.deadlineReason && (
          <Text style={[T.body, T.b, T.bad, { marginTop: 4 }]}>{t("zone.moveBy", { reason: reasonText(lang, a.deadlineReason), time: at(a.minutesUntilDeadline) })}</Text>
        )}

        {a.allowedNow && (
          <>
            {a.paidNow && (
              <>
                <Btn
                  label={op ? t("zone.pay", { app: op.name, zone: a.zoneCode ?? "" }) : t("zone.payPick")}
                  onPress={() => (op ? ctl.confirm({ pay: false, openOperator: true }) : ctl.go("operator"))}
                  disabled={ctl.busy}
                />
                <Text style={[T.small, { marginTop: 6 }]}>
                  {t("zone.payHint", { app: op?.name ?? t("zone.yourApp") })}{" "}
                  {op && <Text style={{ color: "#0a4ea2", fontWeight: "700" }} onPress={() => ctl.go("operator")}>{t("zone.changeApp")}</Text>}
                </Text>
                {PAYMENTS_ENABLED && DEMO && <Btn label={t("zone.demoPay")} variant="grey" onPress={() => ctl.confirm({ pay: true, openOperator: false })} />}
              </>
            )}
            <Btn label={a.paidNow ? t("zone.watchOnly") : t("zone.watch")} variant={a.paidNow ? "outline" : "yellow"} onPress={() => ctl.confirm({ pay: false, openOperator: false })} disabled={ctl.busy} />
          </>
        )}
        <Text style={[T.small, { marginTop: 10 }]}>{t("common.checkSigns")}</Text>
      </Card>

      {plan.length > 0 && (
        <Card>
          <Text style={T.h3}>{t("zone.reminders")}</Text>
          {plan.map((r, i) => (
            <Row key={i} first={i === 0}>
              <Badge text={String(i + 1)} tone={r.kind === "paid_starts" ? "blue" : "red"} />
              <View style={{ flex: 1 }}>
                <Text style={T.b}>{at(r.inMinutes)}</Text>
                <Text style={T.mut}>{r.kind === "paid_starts" ? t("rem.paidTitle") : t("rem.moveTitle")}</Text>
              </View>
            </Row>
          ))}
        </Card>
      )}
    </Screen>
  );
}

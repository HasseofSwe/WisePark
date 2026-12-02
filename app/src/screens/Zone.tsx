import { useState } from "react";
import { Platform, Text, View } from "react-native";
import { reminderPlan } from "../../../packages/core/src/index.ts";
import { answerFor, priceText, whenText } from "../answer";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { AnswerBox, Badge, Btn, C, Card, Chip, LinkBtn, Row, Screen, Sheet, SumRow, T, TopBar } from "../ui/kit";

const PAYMENTS_ENABLED = Platform.OS !== "web";

/** Rules for the street where the user parked, then a confirmation sheet. */
export function Zone({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const [confirming, setConfirming] = useState<null | "pay" | "watch" | "demo">(null);
  const pc = ctl.parkCheck;
  const a = pc?.check.assessment ?? null;
  const street = pc?.check.streetName ?? "";
  const op = ctl.operator;
  const back = () => ctl.go(null);

  if (!pc) return null;
  const ans = answerFor(a, lang, t, Date.now(), { unclear: pc.check.unclear, reason: pc.check.match.confidence !== "high" ? pc.check.match.reason : undefined });
  const demoRules = pc.check.source === "demo";
  if (!a)
    return (
      <Screen top={<TopBar title={street || t("ans.unsure")} onBack={back} />}>
        <Card>
          <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={ans.sub} />
          <Text style={[T.mut, { marginTop: 10 }]}>{t("zone.uncertainBody")}</Text>
          <Btn label={t("zone.retry")} variant="yellow" onPress={ctl.iParked} />
        </Card>
      </Screen>
    );

  const now = Date.now();
  const plan = reminderPlan(a, street, ctl.st.notif.soonMinutes).filter((r) =>
    r.kind === "paid_starts" || r.kind === "max_duration" ? ctl.st.notif.soon : ctl.st.notif.move);
  const payFirst = a.allowedNow && a.paidNow;
  const pay = () => (op ? setConfirming("pay") : ctl.go("operator"));
  const watch = () => setConfirming("watch");
  const plate = ctl.st.selectedPlate ?? "";

  return (
    <View style={{ flex: 1 }}>
      <Screen top={<TopBar title={street} onBack={back} />}>
        <Card>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            {a.zoneCode && <Chip label={a.zoneCode} />}
            {a.upcoming.some((u) => u.rule.kind === "service_day") && <Chip label={lang === "sv" ? "Städgata" : "Street cleaning"} tone="yellow" />}
            {demoRules && <Chip label={t("home.demoRules")} tone="yellow" />}
          </View>
          <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={ans.sub} />
          {a.allowedNow ? (
            payFirst ? (
              <>
                <Btn label={op ? t("zone.pay", { app: op.name, zone: a.zoneCode ?? "" }) : t("zone.payPick")} variant="yellow" onPress={pay} disabled={ctl.busy} />
                <Text style={[T.small, { marginTop: 6, textAlign: "center" }]}>{t("zone.payHint", { app: op?.name ?? t("zone.yourApp") })}</Text>
                <LinkBtn label={t("zone.watchOnly")} onPress={watch} />
              </>
            ) : (
              <Btn label={t("zone.watch")} variant="yellow" onPress={watch} disabled={ctl.busy} />
            )
          ) : (
            <LinkBtn label={t("active.toMap")} onPress={back} />
          )}
          {a.allowedNow && PAYMENTS_ENABLED && demoRules && a.paidNow && <LinkBtn label={t("zone.demoPay")} color={C.mut} onPress={() => setConfirming("demo")} />}
          {op && a.allowedNow && <LinkBtn label={`${t("zone.changeApp")} (${op.name})`} color={C.mut} onPress={() => ctl.go("operator")} />}
        </Card>

        {a.allowedNow && plan.length > 0 && (
          <Card>
            <Text style={T.h3}>{t("zone.reminders")}</Text>
            {plan.map((r, i) => (
              <Row key={i} first={i === 0}>
                <Badge text={String(i + 1)} tone={r.kind === "paid_starts" ? "blue" : "red"} />
                <View style={{ flex: 1 }}>
                  <Text style={T.b}>{whenText(lang, t, now + r.inMinutes * 60_000, now)}</Text>
                  <Text style={T.mut}>{r.kind === "paid_starts" ? t("rem.paidTitle") : t("rem.moveTitle")}</Text>
                </View>
              </Row>
            ))}
          </Card>
        )}
        <Text style={[T.small, { textAlign: "center" }]}>{pc.check.source === "ltf" ? `${t("zone.sourceLtf")} ` : ""}{t("common.checkSigns")}</Text>
      </Screen>

      {confirming && (
        <Sheet onClose={() => setConfirming(null)}>
          <Text style={[T.h1, { marginBottom: 6 }]}>{t("conf.title")}</Text>
          <SumRow first label={t("conf.car")} value={plate.replace(/^([A-Z]{3})(.+)$/, "$1 $2")} />
          <SumRow label={t("conf.place")} value={`${street}${a.zoneCode ? ` · ${a.zoneCode}` : ""}`} />
          <SumRow label={t("conf.moveBy")} value={a.minutesUntilDeadline !== null ? whenText(lang, t, now + a.minutesUntilDeadline * 60_000, now) : t("conf.noLimit")} red={a.minutesUntilDeadline !== null} />
          <SumRow label={t("conf.price")} value={priceText(a, lang, t, now)} />
          {confirming === "pay" && op
            ? <SumRow label={t("conf.payIn")} value={op.name} />
            : <SumRow label={t("conf.payment")} value={confirming === "demo" ? t("zone.demoPay") : t("conf.noPay")} />}
          <Btn
            label={confirming === "pay" && op ? t("conf.startPay", { app: op.name }) : t("conf.startWatch")}
            variant="yellow"
            disabled={ctl.busy}
            onPress={() => {
              const mode = confirming;
              setConfirming(null);
              ctl.confirm({ pay: mode === "demo", openOperator: mode === "pay" });
            }}
          />
          <LinkBtn label={t("conf.change")} onPress={() => setConfirming(null)} />
        </Sheet>
      )}
    </View>
  );
}

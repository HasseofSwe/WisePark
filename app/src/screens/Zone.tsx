import { useState } from "react";
import { Platform, Text, View } from "react-native";
import { minutesUntilClock, reminderPlan, stockholmLocalTime } from "../../../packages/core/src/index.ts";
import { answerFor, permitNote, priceText, whenText } from "../answer";
import { userProfile } from "../store";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { AnswerBox, Btn, C, Card, Chip, LinkBtn, Screen, Segmented, Sheet, SumRow, T, TopBar } from "../ui/kit";
import { SpacingCard } from "../ui/SpacingCard";
import { TimeField } from "../ui/TimeField";
import { HelpButton } from "../ui/Help";

const PAYMENTS_ENABLED = Platform.OS !== "web";

/** Rules for the street where the user parked, then a confirmation sheet. */
export function Zone({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const [confirming, setConfirming] = useState<null | "pay" | "watch" | "demo">(null);
  const [dur, setDur] = useState<string>("max");
  const [until, setUntil] = useState<number | null>(null);
  const pc = ctl.parkCheck;
  const a = pc?.check.assessment ?? null;
  const street = pc?.check.streetName ?? "";
  const op = ctl.operator;
  const back = () => ctl.go(null);

  if (!pc) return null;
  const ans = answerFor(a, lang, t, Date.now(), { unclear: pc.check.unclear, reason: pc.check.match.confidence !== "high" ? pc.check.match.reason : undefined, extra: permitNote(pc.check, userProfile(ctl.st).boende, t) });
  const demoRules = pc.check.source === "demo";
  if (!a)
    return (
      <Screen top={<TopBar title={street || t("ans.unsure")} onBack={back} right={<HelpButton topic="zone" />} />}>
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
  const durOptions = [60, 120, 180].filter((m) => a.minutesUntilDeadline === null || m < a.minutesUntilDeadline);
  const open = (m: "pay" | "watch" | "demo") => { setDur(a.paidNow && durOptions.includes(60) ? "60" : "max"); setConfirming(m); };
  const pay = () => (op ? open("pay") : ctl.go("operator"));
  const watch = () => open("watch");
  const nowLocal = stockholmLocalTime(new Date(now)).minute;
  const customRaw = until === null ? null : minutesUntilClock(nowLocal, until);
  const customOver = customRaw !== null && a.minutesUntilDeadline !== null && customRaw > a.minutesUntilDeadline;
  const customMin = customRaw === null ? null : customOver ? a.minutesUntilDeadline : customRaw;
  const minutesChosen = dur === "max" ? null : dur === "custom" ? customMin : Number(dur);
  const endPreview = dur === "custom" ? (customMin !== null ? now + customMin * 60_000 : null) : dur === "max" ? (a.minutesUntilDeadline !== null ? now + a.minutesUntilDeadline * 60_000 : null) : now + Number(dur) * 60_000;
  const plate = ctl.st.selectedPlate ?? "";

  return (
    <View style={{ flex: 1 }}>
      <Screen top={<TopBar title={street} onBack={back} right={<HelpButton topic="zone" />} />}>
        <Card>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            {a.zoneCode && <Chip label={a.zoneCode} />}
            {a.upcoming.some((u) => u.rule.kind === "service_day") && <Chip label={lang === "sv" ? "Städgata" : "Street cleaning"} tone="yellow" />}
            {demoRules && <Chip label={t("home.demoRules")} tone="yellow" />}
          </View>
          <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={ans.sub} />
          {a.allowedNow && plan[0] && (
            <Text style={[T.small, { marginTop: 8 }]}>{t("active.remindAt", { time: whenText(lang, t, now + plan[0].inMinutes * 60_000, now) })}</Text>
          )}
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
          {a.allowedNow && PAYMENTS_ENABLED && demoRules && a.paidNow && <LinkBtn label={t("zone.demoPay")} color={C.mut} onPress={() => open("demo")} />}
          {op && a.allowedNow && <LinkBtn label={`${t("zone.changeApp")} (${op.name})`} color={C.mut} onPress={() => ctl.go("operator")} />}
        </Card>
        {a.allowedNow && <Card style={{ paddingTop: 4 }}><SpacingCard ctl={ctl} /></Card>}

        <Text style={[T.small, { textAlign: "center" }]}>{pc.check.source === "ltf" ? `${t("zone.sourceLtf")} ` : ""}{t("common.checkSigns")}</Text>
      </Screen>

      {confirming && (
        <Sheet onClose={() => setConfirming(null)}>
          <Text style={[T.h1, { marginBottom: 6 }]}>{t("conf.title")}</Text>
          <SumRow first label={t("conf.car")} value={plate.replace(/^([A-Z]{3})(.+)$/, "$1 $2")} />
          <SumRow label={t("conf.place")} value={`${street}${a.zoneCode ? ` · ${a.zoneCode}` : ""}`} />
          {(durOptions.length > 0 || a.minutesUntilDeadline === null || a.minutesUntilDeadline > 15) && (
            <View style={{ paddingVertical: 10, gap: 6, borderTopWidth: 1, borderTopColor: C.line }}>
              <Text style={T.mut}>{t("conf.howLong")}</Text>
              <Segmented options={[...durOptions.map((m) => ({ id: String(m), label: `${m / 60} ${lang === "sv" ? "tim" : "h"}` })), { id: "max", label: t("conf.max") }, { id: "custom", label: t("conf.custom") }]} value={dur} onChange={setDur} />
              {dur === "custom" && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 }}>
                  <Text style={T.body}>{t("conf.untilLabel")}</Text>
                  <TimeField value={until} onChange={setUntil} />
                  {customOver && <Text style={[T.small, { color: C.red, flexShrink: 1 }]}>{t("conf.customCapped")}</Text>}
                </View>
              )}
            </View>
          )}
          <SumRow label={dur === "max" ? t("conf.moveBy") : t("conf.parkedUntil")} value={endPreview !== null ? whenText(lang, t, endPreview, now) : t("conf.noLimit")} red={dur === "max" && endPreview !== null} />
          <SumRow label={t("conf.price")} value={priceText(a, lang, t, now)} />
          {confirming === "pay" && op
            ? <SumRow label={t("conf.payIn")} value={op.name} />
            : <SumRow label={t("conf.payment")} value={confirming === "demo" ? t("zone.demoPay") : t("conf.noPay")} />}
          <Btn
            label={confirming === "pay" && op ? t("conf.startPay", { app: op.name }) : t("conf.startWatch")}
            variant="yellow"
            disabled={ctl.busy || (dur === "custom" && customMin === null)}
            onPress={() => {
              const mode = confirming;
              setConfirming(null);
              ctl.confirm({ pay: mode === "demo", openOperator: mode === "pay", minutes: minutesChosen });
            }}
          />
          <LinkBtn label={t("conf.change")} onPress={() => setConfirming(null)} />
        </Sheet>
      )}
    </View>
  );
}

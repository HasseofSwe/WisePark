/**
 * The three fact lines under an answer (Avgift, Längsta tid, Nästa förbud), the source line
 * with "Fel svar?", and the sheet that sends a wrong answer to us with what the app knew.
 */
import { useState } from "react";
import { ActivityIndicator, Text, TextInput, View } from "react-native";
import type { Assessment } from "../../../packages/core/src/index.ts";
import { whenText } from "../answer";
import { appVersion, sendFeedback } from "../about";
import { BACKEND, type CheckResult } from "../api";
import { reasonText, useT, type Lang, type T as TFn } from "../i18n";
import { Btn, C, FactRow, LinkBtn, Sheet, T } from "./kit";
import { PLACEHOLDER, s as inputStyle } from "../screens/styles";

type Fact = { icon: "coin" | "clock" | "broom"; title: string; value: string; tone: "blue" | "yellow" | "red" | "green" };

/** What the answer box does not say: the fee, how long, and the next ban. */
export function factsFor(a: Assessment, lang: Lang, t: TFn, now = Date.now()): Fact[] {
  const at = (min: number) => whenText(lang, t, now + min * 60_000, now);
  const out: Fact[] = [];
  const taxa = a.zoneCode && /^Taxa/i.test(a.zoneCode) ? ` · ${a.zoneCode.toLowerCase()}` : "";
  const paidRule = a.upcoming.find((u) => u.rule.kind === "paid");
  const nextPrice = paidRule?.rule.kind === "paid" ? paidRule.rule.pricePerHourSek : null;
  const price = (p: number | null) => (p ? t("fact.perHour", { price: p }) : t("ans.fee"));
  if (!a.allowedNow) {
    out.push({ icon: "broom", title: t("fact.banNow"), value: a.blockers.map((b) => reasonText(lang, b)).join(", "), tone: "red" });
    if (a.blockedUntil != null) out.push({ icon: "clock", title: t("fact.againFrom"), value: at(a.blockedUntil), tone: "blue" });
    return out;
  }
  if (a.paidNow) {
    const until = a.paidUntil != null ? ` ${t("fact.until", { time: at(a.paidUntil) })}` : "";
    out.push({ icon: "coin", title: t("fact.fee"), value: price(a.pricePerHourSek) + until + taxa, tone: "blue" });
  } else if (a.nextPaidStart != null || paidRule) {
    const from = a.nextPaidStart ?? paidRule?.minutesUntil ?? null;
    out.push({ icon: "coin", title: t("fact.fee"), value: t("fact.freeThen", { fee: price(nextPrice ?? a.pricePerHourSek), time: from != null ? at(from) : "" }) + taxa, tone: "green" });
  } else {
    out.push({ icon: "coin", title: t("fact.fee"), value: t("fact.free"), tone: "green" });
  }
  out.push({ icon: "clock", title: t("fact.longest"), value: a.minutesUntilDeadline !== null ? t("fact.until", { time: at(a.minutesUntilDeadline) }) : t("fact.noLimit"), tone: "blue" });
  const ban = a.upcoming.find((u) => u.rule.kind === "service_day" || u.rule.kind === "no_parking");
  if (ban) out.push({ icon: "broom", title: t("fact.nextBan"), value: `${ban.rule.kind === "service_day" ? t("fact.cleaning") : t("fact.noParking")} ${at(ban.minutesUntil)}`, tone: "yellow" });
  return out;
}

export function Facts({ a, style }: { a: Assessment; style?: object }) {
  const { t, lang } = useT();
  const list = factsFor(a, lang, t);
  return (
    <View style={[{ marginTop: 6 }, style]}>
      {list.map((f, i) => <FactRow key={f.title} first={i === 0} icon={f.icon} title={f.title} value={f.value} tone={f.tone} />)}
    </View>
  );
}

/** "Källa: Stockholms stads trafikföreskrifter. Kontrollera alltid skyltarna." + "Fel svar?" */
export function SourceLine({ check, onWrong, sign }: { check?: CheckResult | null; onWrong?: () => void; sign?: boolean }) {
  const { t } = useT();
  const src = sign ? t("src.sign") : check?.source === "demo" ? t("src.demo") : check?.source === "ltf" || check?.source === "server" ? (check.assessment ? t("src.city") : t("src.cityPartial")) : "";
  return (
    <View style={{ flexDirection: "row", gap: 8, marginTop: 8, alignItems: "flex-start" }}>
      <Text style={[T.small, { flex: 1 }]}>{src ? `${src} ` : ""}{t("common.checkSigns")}</Text>
      {onWrong && BACKEND && <Text onPress={onWrong} accessibilityRole="button" style={{ color: C.blue, fontWeight: "800", fontSize: 13, paddingLeft: 6, paddingVertical: 2 }}>{t("wrong.link")}</Text>}
    </View>
  );
}

/** What the app knew when it answered: sent with "Fel svar?" so we can find the fault. */
export function diagnostics(check: CheckResult | null | undefined, fix: { lat: number; lng: number; accuracy?: number } | null | undefined, extra: Record<string, unknown> = {}) {
  const a = check?.assessment;
  return {
    version: appVersion(),
    at: new Date().toISOString(),
    pos: fix ? { lat: Math.round(fix.lat * 1e5) / 1e5, lng: Math.round(fix.lng * 1e5) / 1e5, acc: fix.accuracy ? Math.round(fix.accuracy) : undefined } : null,
    street: check?.streetName ?? null,
    source: check?.source ?? null,
    unclear: check?.unclear ?? null,
    problem: check?.problem ?? null,
    answer: a ? { allowed: a.allowedNow, paid: a.paidNow, price: a.pricePerHourSek, zone: a.zoneCode, deadlineMin: a.minutesUntilDeadline, reason: a.deadlineReason, blockers: a.blockers } : null,
    ...extra,
  };
}

/** "Fel svar?": the user says what is wrong; we send it with the diagnostics. */
export function WrongAnswerSheet({ onClose, info }: { onClose: () => void; info: () => Record<string, unknown> }) {
  const { t, lang } = useT();
  const [msg, setMsg] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const send = async () => {
    setState("sending");
    try {
      await sendFeedback("wrong_answer", `${msg.trim() || "-"}\n\n---\n${JSON.stringify(info())}`, null, lang);
      setState("sent");
    } catch {
      setState("failed");
    }
  };
  return (
    <Sheet onClose={onClose}>
      <Text style={[T.h1, { marginBottom: 4 }]}>{t("wrong.title")}</Text>
      {state === "sent" ? (
        <>
          <Text style={T.body}>{t("wrong.thanks")}</Text>
          <Btn label={t("common.close")} variant="yellow" onPress={onClose} />
        </>
      ) : (
        <>
          <Text style={T.mut}>{t("wrong.body")}</Text>
          <TextInput
            accessibilityLabel={t("wrong.title")}
            style={[inputStyle.input, { marginTop: 10, minHeight: 80, textAlignVertical: "top" }]}
            placeholder={t("wrong.placeholder")}
            placeholderTextColor={PLACEHOLDER}
            multiline
            value={msg}
            onChangeText={setMsg}
          />
          {state === "failed" && <Text style={[T.small, { color: C.red, marginTop: 6 }]}>{t("wrong.failed")}</Text>}
          {state === "sending" ? <ActivityIndicator color={C.blue} style={{ marginTop: 16 }} /> : <Btn label={t("wrong.send")} variant="yellow" onPress={send} />}
          <LinkBtn label={t("common.cancel")} color={C.mut} onPress={onClose} />
        </>
      )}
    </Sheet>
  );
}

/** Notis -> EN skärm: "Har du parkerat?" med bilens plats och en kort varning, sedan "Parkera" som byter knapparna på samma skärm mot "Öppna parkeringsapp" och "Kopiera adress". Blockerar aldrig. */
import { useEffect, useState } from "react";
import { Text } from "react-native";
import * as Clipboard from "expo-clipboard";
import { getOperator } from "../../../packages/core/src/index.ts";
import { answerFor } from "../answer";
import { checkLocation, type CheckResult } from "../api";
import { clearAutoParked } from "../drive-watch";
import type { Ctl } from "../ctl";
import { useT } from "../i18n";
import { recentExit } from "../store";
import { EXTRAS } from "../extras";
import { openDirections } from "../about";
import { openOperatorApp } from "../operator-link";
import { AnswerBox, Btn, C, Card, LinkBtn, Screen, T, TopBar } from "./kit";
import { Map } from "./Map";
import { OperatorPicker } from "./PayApp";

export function ExitScreen({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const a = ctl.st.active;
  const e = a ? { lat: a.parkedAt.lat, lng: a.parkedAt.lng, street: a.street } : recentExit(ctl.st);
  const op = getOperator(ctl.st.operatorId);
  const [changing, setChanging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [check, setCheck] = useState<CheckResult | null>(null);
  const lat = e?.lat, lng = e?.lng;
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    let live = true;
    checkLocation(lat, lng, 15).then((c) => { if (live) setCheck(c); }).catch(() => {});
    return () => { live = false; };
  }, [lat, lng]);
  if (!e) return null;
  const parked = !!a || pressed;
  // Only a short warning: green, yellow or red. Missing data is yellow. Never a block.
  const full = check && !check.problem && check.assessment
    ? answerFor(check.assessment, lang, t, Date.now(), { noPermission: check.noPermission, unclear: check.unclear, reason: check.match.confidence !== "high" ? check.match.reason : undefined })
    : null;
  const ans = !check ? null
    : !full ? { tone: "warn" as const, label: t("exit.noData"), big: t("exit.checkSign"), sub: undefined }
    : full.tone === "no" ? { tone: "no" as const, label: t("exit.maybeBanned"), big: t("exit.checkSign"), sub: full.sub }
    : full;
  const hm = (ms: number) => new Date(ms).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  // Time-limited free parking ("Max 2 tim"): the digital parking disc card with the arrival time and when we remind.
  const maxM = a?.deadlineReason?.match(/^Max (.+)$/);
  const pskiva = EXTRAS && a && maxM ? { max: maxM[1], remindAt: a.reminders.find((r) => r.at > Date.now())?.at ?? null } : null;
  const park = async () => {
    setPressed(true);
    await Clipboard.setStringAsync(e.street || "").catch(() => {});
    setCopied(true);
    ctl.toast(t("exit.toastCopied"));
    if (a || !ctl.st.selectedPlate) return;
    try {
      const c = check ?? (await checkLocation(e.lat, e.lng, 15));
      if (c.problem !== "gps") await ctl.confirm(undefined, { fix: { lat: e.lat, lng: e.lng, accuracy: 15 }, check: c });
    } catch { /* the buttons are shown anyway */ }
  };
  return (
    <Screen top={<TopBar title={t("tabs.parking")} />}>
      <Map points={[{ lat: e.lat, lng: e.lng, kind: "car" as const }]} center={{ lat: e.lat, lng: e.lng }} height={260} />
      <Card style={{ marginTop: 12 }}>
        <Text style={T.b}>{parked ? t("exit.stands") : t("exit.areYouParked")}</Text>
        <Text style={[T.h1, { marginTop: 2 }]}>{e.street || t("exit.here")}</Text>
        {!parked && ans && <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={ans.sub} style={{ marginTop: 10 }} />}
        {!parked ? (
          <Btn label={op ? t("exit.startApp") : t("exit.park")} variant="yellow" onPress={async () => { await park(); if (op) openOperatorApp(op, null).catch(() => {}); }} />
        ) : (
          <>
            {a && pskiva && (
              <Card style={{ backgroundColor: C.selected, marginBottom: 8 }}>
                <Text style={T.h3}>{t("pskiva.title")}</Text>
                <Text style={T.b}>{t("pskiva.arrived", { time: hm(a.startedAt), max: pskiva.max })}</Text>
                {pskiva.remindAt && <Text style={T.mut}>{t("pskiva.remind", { time: hm(pskiva.remindAt) })}</Text>}
              </Card>
            )}
            {op && !changing
              ? <Btn label={t("exit.openNamed", { app: op.name })} variant="yellow" onPress={() => openOperatorApp(op, null)} />
              : <><Text style={T.b}>{t("exit.pickApp")}</Text><OperatorPicker ctl={ctl} onPick={() => setChanging(false)} /></>}
            <LinkBtn label={t("active.findCar")} onPress={() => openDirections(e.lat, e.lng)} />
            <Btn label={t("exit.copy")} variant="outline" onPress={async () => { await Clipboard.setStringAsync(e.street || ""); setCopied(true); ctl.toast(t("exit.toastCopied")); }} />
            {op && !changing && <LinkBtn label={t("exit.changeApp")} onPress={() => setChanging(true)} />}
          </>
        )}
        <LinkBtn label={a ? t("exit.stopped") : t("exit.forget")} onPress={() => { if (a) ctl.stop(); else { clearAutoParked(); ctl.update({ lastExit: null }); } }} />
      </Card>
    </Screen>
  );
}

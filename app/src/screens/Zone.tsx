/**
 * "Jag har parkerat" in five steps:
 * 1 Vi hittar din bil (GPS), 2 Vi kontrollerar reglerna (checklist), 3 Det här behöver du göra,
 * 4 Betala (open the user's own parking app; skipped when free), 5 Vi bevakar din bil.
 * WisePark never says a parking is paid: only "Du sa att du startat i EasyPark".
 */
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Platform, Text, View } from "react-native";
import { eveningBefore } from "../../../packages/core/src/index.ts";
import { answerFor, permitNote, whenText } from "../answer";
import { userProfile, currentCar } from "../store";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { AnswerBox, Btn, C, Card, Chip, Icon, LinkBtn, Screen, Segmented, Sheet, Steps, T, TopBar, themed, type IconName } from "../ui/kit";
import { Facts, SourceLine, WrongAnswerSheet, diagnostics } from "../ui/Facts";
import { NotifOffCard } from "../ui/Permission";
import { Map } from "../ui/Map";

const PAYMENTS_ENABLED = Platform.OS !== "web";
/** How long the checklist in step 2 takes to tick through once the rules are in. */
const TICK_MS = 280;

type Mark = "ok" | "q" | "no" | "wait";

function CheckRow({ n, label, mark, first }: { n: number; label: string; mark: Mark; first?: boolean }) {
  const bg = { ok: C.greenSoft, q: C.yellowSoft, no: C.redSoft, wait: C.grey }[mark];
  const fg = { ok: C.green, q: C.warnText, no: C.red, wait: C.mut }[mark];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11, borderTopWidth: first ? 0 : 1, borderTopColor: C.line }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
        {mark === "ok" ? <Icon name="check" color={fg} size={16} /> : <Text style={{ color: fg, fontWeight: "900", fontSize: 14 }}>{mark === "q" ? "?" : mark === "no" ? "!" : n}</Text>}
      </View>
      <Text style={[T.body, { flex: 1 }]}>{label}</Text>
    </View>
  );
}

function SumLine({ icon, title, sub, first }: { icon: IconName; title: string; sub: string; first?: boolean }) {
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

export function Zone({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const pc = ctl.parkCheck;
  const a = pc?.check.assessment ?? null;
  const street = pc?.check.streetName ?? "";
  const op = ctl.operator;
  const back = () => ctl.go(null);
  const [step, setStep] = useState<3 | 4 | 5>(3);
  const [ticks, setTicks] = useState(0);
  const [dur, setDur] = useState<string>("max");
  const [paidIn, setPaidIn] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [wrong, setWrong] = useState(false);
  const opened = useRef(false);

  // New rules: run the checklist (step 2) once, then show step 3.
  useEffect(() => {
    if (!pc) return;
    setStep(3);
    setTicks(0);
    setPaidIn(null);
    const id = setInterval(() => setTicks((n) => { if (n >= 6) clearInterval(id); return n + 1; }), TICK_MS);
    return () => clearInterval(id);
  }, [pc]);

  // Back from the parking app: ask if the parking was started there.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (x) => { if (x === "active" && opened.current) setAsking(true); });
    return () => sub.remove();
  }, []);

  const top = (n: number) => (
    <>
      <TopBar title={t("park.title")} onBack={n <= 2 ? ctl.cancelSeek : n === 3 ? back : () => setStep(n === 5 && needsPay ? 4 : 3)} />
      <Steps n={n} />
    </>
  );

  // Step 1 and 2 while looking.
  if (ctl.seek?.for === "park" || !pc) return <Seeking ctl={ctl} top={top} />;

  const chk = pc.check;
  const problem = chk.problem;
  const prof = userProfile(ctl.st);
  const car = currentCar(ctl.st);
  const sp = ctl.spacing;
  const spacingMark: Mark = sp.status === "checking" || sp.status === "idle" ? "wait" : sp.check?.verdict.status === "too_close" || sp.check?.verdict.status === "near_limit" ? "no" : sp.check?.verdict.status === "nothing_found" || !sp.check ? "q" : "ok";
  const marks: Mark[] = [
    !a || (typeof chk.unclear === "object" && chk.unclear?.general) ? "q" : a.allowedNow || a.blockers.every((b) => /^Servicedag|^Städning|^Gatusopning/.test(b)) ? "ok" : "no",
    !a ? "q" : "ok",
    !a ? "q" : !a.allowedNow && a.blockers.some((b) => /^Servicedag|^Städning|^Gatusopning/.test(b)) ? "no" : "ok",
    chk.reservedFor?.length ? "no" : chk.boendeNoPeriod || chk.boendeExpired ? "q" : chk.unclear && !(typeof chk.unclear === "object" && chk.unclear.general) ? "q" : "ok",
    spacingMark,
  ];
  const labels = [t("park.c.ban"), t("park.c.fee"), t("park.c.cleaning"), t("park.c.car"), t("park.c.spacing")];

  if (problem && !a) {
    const acc = Math.round(pc.fix.accuracy);
    return (
      <Screen top={top(2)}>
        <Map points={[{ lat: pc.fix.lat, lng: pc.fix.lng, kind: "me", accuracy: pc.fix.accuracy }]} center={pc.fix} height={200} />
        <Card>
          {problem === "gps" ? (
            <>
              <AnswerBox tone="warn" label={t("seek.gpsLabel", { m: acc })} big={t("seek.gpsBig")} sub={t("seek.gpsSub")} />
              <Btn label={t("zone.retry")} variant="yellow" onPress={ctl.iParked} disabled={ctl.busy} />
              <LinkBtn label={t("seek.pickOnMap")} onPress={ctl.requestPick} />
            </>
          ) : (
            <>
              <AnswerBox tone="warn" label={t("seek.netLabel")} big={t("seek.netBig")} sub={t("seek.netSub")} />
              <Btn label={t("zone.retry")} variant="yellow" onPress={ctl.retryRules} disabled={ctl.busy} />
            </>
          )}
          <LinkBtn label={t("seek.orPhoto")} onPress={() => ctl.showTab("sign")} />
        </Card>
      </Screen>
    );
  }

  // Step 2: the checklist ticks through.
  if (ticks < 6) {
    return (
      <Screen top={top(2)}>
        <Text style={s.h}>{t("park.checking")}</Text>
        <Text style={[T.mut, { marginBottom: 10 }]}>{t("park.on", { street: street || "—" })}{car ? ` · ${car.plate}` : ""}</Text>
        <Card>{labels.map((l, i) => <CheckRow key={l} n={i + 1} first={i === 0} label={l} mark={i < ticks ? marks[i] : "wait"} />)}</Card>
      </Screen>
    );
  }

  const ans = answerFor(a, lang, t, Date.now(), { unclear: chk.unclear, reason: chk.match.confidence !== "high" ? chk.match.reason : undefined, extra: permitNote(chk, prof.boende, t) });
  const kind: "ok" | "sign" | "no" = !a || chk.unclear ? "sign" : !a.allowedNow ? "no" : "ok";
  const now = Date.now();
  const needsPay = !!a && a.allowedNow && a.paidNow && !chk.boende && PAYMENTS_ENABLED;
  const durOptions = a ? [60, 120, 180].filter((m) => a.minutesUntilDeadline === null || m < a.minutesUntilDeadline) : [];
  const deadlineAt = a?.minutesUntilDeadline != null ? now + a.minutesUntilDeadline * 60_000 : null;
  const endAt = dur === "max" ? null : now + Number(dur) * 60_000;
  const hm = (ms: number) => whenText(lang, t, ms, now);
  const wrongSheet = wrong && <WrongAnswerSheet onClose={() => setWrong(false)} info={() => diagnostics(chk, pc.fix, { screen: "park" })} />;

  // Step 3: the answer and what to do.
  if (step === 3) {
    return (
      <View style={{ flex: 1 }}>
        <Screen top={top(3)}>
          <Text style={s.h}>{kind === "ok" ? t("park.todo") : kind === "no" ? t("park.moveCar") : t("park.needHelp")}</Text>
          <Card>
            <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
              <Chip label={street || "—"} />
              {chk.source === "demo" && <Chip label={t("home.demoRules")} tone="yellow" />}
            </View>
            <AnswerBox tone={ans.tone} label={ans.label} big={ans.big} sub={kind === "ok" ? (a!.minutesUntilDeadline !== null ? t("park.moveThen") : permitNote(chk, prof.boende, t) ?? undefined) : ans.sub} />
            {a && kind !== "sign" && <Facts a={a} />}
            <SourceLine check={chk} onWrong={() => setWrong(true)} />
          </Card>
          {kind === "ok" ? (
            <Btn label={needsPay ? t("park.nextPay") : t("park.next")} variant="yellow" onPress={() => setStep(needsPay ? 4 : 5)} disabled={ctl.busy} />
          ) : kind === "sign" ? (
            <>
              <Btn label={t("home.camera")} variant="yellow" onPress={() => ctl.showTab("sign")} />
              {a ? <LinkBtn label={t("park.watchAnyway")} onPress={() => setStep(5)} /> : <LinkBtn label={t("zone.retry")} onPress={ctl.iParked} />}
            </>
          ) : (
            <>
              <Btn label={t("home.otherPlaceBtn")} variant="yellow" onPress={ctl.requestPick} />
              <LinkBtn label={t("home.signSaysOther")} onPress={() => ctl.showTab("sign")} />
            </>
          )}
          {kind !== "no" && <LinkBtn label={t("park.wrongStreet")} color={C.mut} onPress={ctl.requestPick} />}
        </Screen>
        {wrongSheet}
      </View>
    );
  }

  // Step 4: pay in the user's own app.
  if (step === 4 && a) {
    const openApp = async () => {
      if (!op) return ctl.go("operator");
      opened.current = true;
      await ctl.openOperator(a.zoneCode);
      if (Platform.OS === "web") setAsking(true);
    };
    return (
      <View style={{ flex: 1 }}>
        <Screen top={top(4)}>
          <Text style={s.h}>{t("park.payTitle")}</Text>
          <Card>
            <SumLine first icon="coin" title={t("park.feeNow")} sub={`${a.pricePerHourSek ? t("fact.perHour", { price: a.pricePerHourSek }) : t("ans.fee")}${a.paidUntil != null ? ` ${t("fact.until", { time: hm(now + a.paidUntil * 60_000) })}` : ""}${a.zoneCode ? ` · ${a.zoneCode.toLowerCase()}` : ""}`} />
            {durOptions.length > 0 && (
              <>
                <Text style={[T.small, { fontWeight: "800", marginTop: 8 }]}>{t("conf.howLong")}</Text>
                <Segmented options={[...durOptions.map((m) => ({ id: String(m), label: `${m / 60} ${lang === "sv" ? "tim" : "h"}` })), { id: "max", label: t("conf.max") }]} value={dur} onChange={setDur} />
                <Text style={[T.small, { marginTop: 8 }]}>{endAt ? t("park.paidUntil", { time: hm(endAt) }) : deadlineAt ? t("park.moveByShort", { time: hm(deadlineAt) }) : t("conf.noLimit")}</Text>
              </>
            )}
          </Card>
          <Btn label={op ? t("park.openApp", { app: op.name }) : t("zone.payPick")} variant="yellow" onPress={openApp} />
          <Text style={[T.small, { textAlign: "center", marginTop: 6 }]}>{t("park.zoneHint")}</Text>
          <LinkBtn label={t("park.payOther")} onPress={() => { setPaidIn(null); setStep(5); }} />
          {!!car?.boende && <LinkBtn label={t("park.haveBoende")} color={C.mut} onPress={() => { setPaidIn(null); setStep(5); }} />}
          {op && <LinkBtn label={`${t("zone.changeApp")} (${op.name})`} color={C.mut} onPress={() => ctl.go("operator")} />}
        </Screen>
        {asking && op && (
          <Sheet onClose={() => setAsking(false)}>
            <Text style={T.small}>{t("park.backFrom", { app: op.name })}</Text>
            <Text style={[T.h1, { marginVertical: 4 }]}>{t("park.didStart", { app: op.name })}</Text>
            <Text style={T.mut}>{t("park.didStartSub")}</Text>
            <Btn label={t("park.yesStarted")} variant="yellow" onPress={() => { opened.current = false; setAsking(false); setPaidIn(op.name); setStep(5); }} />
            <LinkBtn label={t("park.notYet")} onPress={() => { setAsking(false); openApp(); }} />
          </Sheet>
        )}
      </View>
    );
  }

  // Step 5: what we will watch.
  const ns = ctl.st.notif;
  const endRem = endAt && ns.soon ? endAt - ns.soonMinutes * 60_000 : null;
  const moveRem = deadlineAt && ns.move ? deadlineAt - ns.soonMinutes * 60_000 : null;
  const evening = deadlineAt && ns.move ? eveningBefore(deadlineAt, now, 20, ns.soonMinutes) : null;
  return (
    <Screen top={top(5)}>
      <Text style={s.h}>{t("park.watchTitle")}</Text>
      <Card>
        {endRem ? <SumLine first icon="bell" title={hm(endRem)} sub={t("park.remEnd", { m: ns.soonMinutes })} /> : null}
        {moveRem ? <SumLine first={!endRem} icon="bell" title={hm(moveRem)} sub={t("park.remMove", { m: ns.soonMinutes, reason: a?.deadlineReason ?? "" })} /> : null}
        {evening ? <SumLine icon="moon" title={hm(evening)} sub={t("park.remEvening")} /> : null}
        {!endRem && !moveRem && <SumLine first icon="bell" title={t("park.noLimitTitle")} sub={t("home.watching")} />}
        {ns.departure && <SumLine icon="car" title={t("park.ifLeave")} sub={t("park.ifLeaveSub")} />}
        <SumLine icon="open" title={t("park.payment")} sub={paidIn ? t("park.youSaid", { app: paidIn }) : a?.paidNow && !chk.boende ? t("park.noPaySaved") : t("park.free")} />
        {kind !== "ok" && <Text style={[T.small, { color: C.warnText, marginTop: 6 }]}>{t("park.partial")}</Text>}
      </Card>
      <NotifOffCard />
      <Btn label={t("park.start")} variant="yellow" disabled={ctl.busy}
        onPress={() => ctl.confirm({ pay: false, openOperator: false, minutes: endAt ? Number(dur) : null, paidIn })} />
    </Screen>
  );
}

/** Step 1 "Vi hittar din bil" with the position on the map, then step 2 while the rules load. */
function Seeking({ ctl, top }: { ctl: Ctl; top: (n: number) => React.ReactNode }) {
  const { t } = useT();
  const sk = ctl.seek;
  const fix = sk?.fix ?? null;
  const rules = sk?.stage === "rules";
  const acc = fix ? Math.round(fix.accuracy) : null;
  if (rules)
    return (
      <Screen top={top(2)}>
        <Text style={s.h}>{t("park.checking")}</Text>
        <Card>
          {[t("park.c.ban"), t("park.c.fee"), t("park.c.cleaning"), t("park.c.car"), t("park.c.spacing")].map((l, i) => <CheckRow key={l} n={i + 1} first={i === 0} label={l} mark="wait" />)}
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center", marginTop: 8 }}>
            <ActivityIndicator color={C.blue} />
            <Text style={T.mut}>{t("seek.rulesSub")}</Text>
          </View>
        </Card>
      </Screen>
    );
  return (
    <Screen top={top(1)}>
      <Text style={s.h}>{t("park.finding")}</Text>
      {fix
        ? <Map points={[{ lat: fix.lat, lng: fix.lng, kind: "me", accuracy: fix.accuracy }]} center={fix} height={240} />
        : <View style={{ height: 240, backgroundColor: C.map, alignItems: "center", justifyContent: "center", borderRadius: 20 }}><ActivityIndicator color={C.blue} size="large" /></View>}
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center", marginTop: 12 }}>
        <ActivityIndicator color={C.blue} />
        <View style={{ flex: 1 }}>
          <Text style={T.b}>{acc === null ? t("seek.gps") : t("park.accuracy", { m: acc })}</Text>
          <Text style={T.mut}>{acc === null ? t("seek.gpsFirst") : acc <= 15 ? t("park.accGood") : t("park.accWait")}</Text>
        </View>
      </View>
      <Text style={[T.small, { marginTop: 12 }]}>{t("park.autoNext")}</Text>
      <LinkBtn label={t("seek.pickOnMap")} onPress={ctl.requestPick} />
    </Screen>
  );
}

const s = themed(() => ({ h: { fontSize: 24, fontWeight: "900" as const, color: C.navy, marginBottom: 8, marginTop: 2 } }));

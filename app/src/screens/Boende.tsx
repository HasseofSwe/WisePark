/**
 * Boendeparkering: area, boendekod, the paid period (from–to) and reminders
 * before it runs out. "Förnya nu" copies the code and opens the user's parking
 * app or Stockholms stad. The period can be read from a screenshot of the purchase.
 */
import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, Text, TextInput, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import { BOENDE_AREAS, BOENDE_PAYS, boendeReminderPlan, boendeState, dateKey, nextPeriod, normalizePermitRead, parseDateInput, parseKey, shiftKey, stockholmDate, stockholmNow, suggestedTo, daysBetween, type BoendePay, type BoendePeriod, type PermitReadResult } from "../../../packages/core/src/index.ts";
import { useT, type Key, type T as TFn } from "../i18n";
import type { Ctl } from "../ctl";
import type { Car } from "../store";
import { openOperatorApp } from "../operator-link";
import { readPermit } from "../photo-ai";
import { AnswerBox, Btn, C, Card, Chip, LinkBtn, Row, Screen, Segmented, T, Toggle, TopBar } from "../ui/kit";
import { PLACEHOLDER, s as inputStyle } from "./styles";

/** Stockholm stad's e-service for residents' parking (BankID). */
export const CITY_BOENDE_URL = "https://parkering.stockholm/boende";

const plateText = (p: string) => p.replace(/^([A-Z]{3})(.+)$/, "$1 $2");

/** "fre 18 dec" (+ year when not this year). */
export function dayLabel(key: string, lang: string, withYear = false): string {
  const c = parseKey(key);
  if (!c) return key;
  const d = new Date(c.y, c.m - 1, c.d, 12);
  return d.toLocaleDateString(lang === "sv" ? "sv-SE" : "en-GB", { weekday: "short", day: "numeric", month: "short", ...(withYear || c.y !== new Date().getFullYear() ? { year: "numeric" } : {}) });
}

/** Typed date with one-day steps. Shows "fre 18 dec", edits as text ("18/12", "18 dec"). */
function DateField({ label, value, onChange, lang, t }: { label: string; value: string | null; onChange: (k: string) => void; lang: string; t: TFn }) {
  const [text, setText] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const commit = () => {
    if (text === null) return;
    const k = parseDateInput(text, stockholmDate(new Date()));
    setBad(!k && text.trim() !== "");
    if (k) onChange(k);
    setText(null);
  };
  const step = (n: number) => onChange(value ? shiftKey(value, n) : dateKey(stockholmDate(new Date())));
  const arrow = (n: number, a11y: string) => (
    <Pressable onPress={() => step(n)} accessibilityRole="button" accessibilityLabel={a11y} hitSlop={6}
      style={{ width: 40, height: 46, borderRadius: 12, backgroundColor: C.grey, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: 20, fontWeight: "800", color: C.navy }}>{n < 0 ? "‹" : "›"}</Text>
    </Pressable>
  );
  return (
    <View style={{ marginTop: 10 }}>
      <Text style={[T.small, { fontWeight: "800", marginBottom: 4 }]}>{label}</Text>
      <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
        {arrow(-1, t("boende.prevDay"))}
        <TextInput
          accessibilityLabel={label}
          style={[inputStyle.input, { flex: 1, minWidth: 0, width: 0, paddingVertical: 10, fontWeight: "700", textAlign: "center" }, bad && { borderColor: C.red }]}
          placeholderTextColor={PLACEHOLDER}
          placeholder="18/12"
          value={text ?? (value ? dayLabel(value, lang, true) : "")}
          onFocus={() => setText("")}
          onChangeText={setText}
          onBlur={commit}
          onSubmitEditing={commit}
          returnKeyType="done"
        />
        {arrow(1, t("boende.nextDay"))}
      </View>
      {bad && <Text style={[T.small, { color: C.red, marginTop: 4 }]}>{t("boende.badDate")}</Text>}
    </View>
  );
}

function StatusBox({ car, lang, t }: { car: Car; lang: string; t: TFn }) {
  const p = car.boendePeriod;
  const s = boendeState(p, stockholmDate(new Date()));
  const range = p?.to ? `${dayLabel(p.from, lang)} – ${dayLabel(p.to, lang)}` : "";
  if (s.kind === "none") return <AnswerBox tone="warn" label={t("boende.emptyLabel")} big={t("boende.emptyBig")} sub={t("boende.emptySub")} />;
  if (s.kind === "subscription") return <AnswerBox tone="ok" label={t("boende.subLabel")} big={t("boende.subBig")} sub={t("boende.subSub")} />;
  if (s.kind === "expired") return <AnswerBox tone="no" label={t("boende.expiredLabel")} big={t("boende.expiredBig", { date: dayLabel(p!.to!, lang) })} sub={t("boende.expiredSub")} />;
  if (s.kind === "upcoming") return <AnswerBox tone="ok" label={t("boende.startsLabel")} big={t("boende.startsBig", { date: dayLabel(p!.from, lang) })} sub={range} />;
  const left = s.daysLeft === 0 ? t("boende.lastDay") : s.daysLeft === 1 ? t("boende.left1") : t("boende.left", { n: s.daysLeft });
  return <AnswerBox tone={s.daysLeft <= 1 ? "warn" : "ok"} label={t("boende.validLabel")} big={t("boende.validBig", { date: dayLabel(p!.to!, lang) })} sub={`${left} · ${range}`} />;
}

type Read = { busy: true } | { busy: false; res: PermitReadResult; error?: Key };

function CarBoende({ ctl, car, part = "all", onEditArea }: { ctl: Ctl; car: Car; part?: "all" | "period" | "status"; onEditArea?: () => void }) {
  const { t, lang } = useT();
  const set = (patch: Partial<Car>) => ctl.update({ cars: ctl.st.cars.map((c) => (c.plate === car.plate ? { ...c, ...patch } : c)) });
  const p = car.boendePeriod ?? null;
  const pay: BoendePay = p?.pay ?? "period30";
  const [renewOpen, setRenewOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [read, setRead] = useState<Read | null>(null);
  const today = dateKey(stockholmDate(new Date()));
  const n = ctl.st.notif;

  const setPeriod = (np: BoendePeriod) => set({ boendePeriod: np });
  const setPay = (v: BoendePay) => {
    const from = p?.from ?? today;
    setPeriod({ pay: v, from, to: v === "subscription" ? null : p?.to && p.pay !== "subscription" && v === pay ? p.to : suggestedTo(v, from) });
  };
  const setFrom = (k: string) => setPeriod({ pay, from: k, to: pay === "subscription" ? null : pay === "period30" || !p?.to || p.to < k ? suggestedTo(pay, k) : p.to });
  const setTo = (k: string) => setPeriod({ pay, from: p?.from ?? k, to: k });

  const copy = async () => {
    if (!car.boendeCode) return;
    await Clipboard.setStringAsync(car.boendeCode).catch(() => {});
  };
  const renew = async () => {
    await copy();
    setRenewOpen(true);
  };
  const renewed = () => {
    if (!p) return;
    const np = nextPeriod(p);
    setPeriod(np);
    setNote(t("boende.renewedNote", { from: dayLabel(np.from, lang), to: dayLabel(np.to!, lang) }));
  };

  async function photo() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 });
    const a = res.canceled ? null : res.assets[0];
    if (!a) return;
    setRead({ busy: true });
    const ai = await readPermit({ uri: a.uri, width: a.width, height: a.height }, today);
    if (!ai.ok) {
      setRead({ busy: false, res: { ok: false, problem: null }, error: ai.error === "quota" ? "boende.readQuota" : ai.error === "offline" || ai.error === "not_configured" ? "boende.readOffline" : "boende.readFailed" });
      return;
    }
    const r = normalizePermitRead(ai.data.read);
    setRead({ busy: false, res: r, error: r.ok ? undefined : "boende.readFailed" });
  }
  function saveRead(r: Extract<PermitReadResult, { ok: true }>) {
    set({ boendePeriod: r.period, ...(r.code ? { boendeCode: r.code } : {}) });
    setRead(null);
  }

  const plan = boendeReminderPlan(p, { d3: true, d1: true, d0: true }, stockholmNow(new Date()));
  const when = (k: "d3" | "d1" | "d0") => {
    const r = plan.find((x) => x.kind === k);
    return r ? `${dayLabel(dateKey(r.date), lang)} ${String(r.hour).padStart(2, "0")}:00` : null;
  };
  const days = p?.to ? daysBetween(parseKey(p.from)!, parseKey(p.to)!) + 1 : 0;
  const op = ctl.operator;

  return (
    <>
      {part !== "period" && <Card>
        <Row first>
          <View style={{ flex: 1 }}>
            <Text style={[T.b, { letterSpacing: 1 }]}>{plateText(car.plate)}</Text>
            {!!car.boende && <Text style={T.small}>{car.boende}</Text>}
          </View>
          {car.boendeCode ? <Chip label={car.boendeCode} /> : null}
        </Row>
        <StatusBox car={car} lang={lang} t={t} />
        {p && p.pay !== "subscription" && (
          <>
            <Btn label={t("boende.renew")} variant="yellow" onPress={renew} />
            {renewOpen && (
              <View style={{ marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: C.bg }}>
                <Text style={T.body}>{car.boendeCode ? t("boende.renewWhere", { code: car.boendeCode }) : t("boende.renewWhereNoCode")}</Text>
                {op && <Btn label={t("boende.renewApp", { app: op.name })} onPress={() => { setRenewOpen(false); openOperatorApp(op, car.boendeCode); }} />}
                <Btn label={t("boende.renewCity")} variant={op ? "grey" : "primary"} onPress={() => { setRenewOpen(false); Linking.openURL(CITY_BOENDE_URL).catch(() => {}); }} />
              </View>
            )}
            <LinkBtn label={t("boende.renewed")} onPress={renewed} />
          </>
        )}
        {note && <Text style={[T.small, { color: C.green, marginTop: 6 }]}>{note}</Text>}
      </Card>}

      {part === "all" && <Card>
        <Text style={T.h3}>{t("boende.permit")}</Text>
        <Row first onPress={onEditArea ?? (() => ctl.showTab("account"))}>
          <View style={{ flex: 1 }}>
            <Text style={T.b}>{t("boende.area")}</Text>
            <Text style={T.mut}>{car.boende || t("boende.pickArea")}</Text>
          </View>
          <Text style={T.mut}>›</Text>
        </Row>
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={T.b}>{t("boende.code")}</Text>
            <Text style={T.small}>{t("boende.codeSub")}</Text>
          </View>
          <TextInput accessibilityLabel={t("boende.code")} style={[inputStyle.input, { width: 86, paddingVertical: 8, textAlign: "center", fontWeight: "800" }]} placeholderTextColor={PLACEHOLDER} placeholder={t("boende.codePlaceholder")} autoCapitalize="characters" value={car.boendeCode ?? ""} onChangeText={(v) => set({ boendeCode: v.slice(0, 12) || null })} />
          {!!car.boendeCode && <Text style={{ color: C.blue, fontWeight: "700" }} onPress={async () => { await copy(); setNote(t("boende.copied")); }}>{t("boende.copy")}</Text>}
        </Row>
      </Card>}

      {part !== "status" && <Card>
        <Text style={T.h3}>{t("boende.pay")}</Text>
        <Segmented options={BOENDE_PAYS.map((id) => ({ id, label: t(`boende.pay.${id}` as Key) }))} value={pay} onChange={setPay} />
        <Text style={[T.mut, { marginTop: 8 }]}>{t(`boende.payTxt.${pay}` as Key)}</Text>
        <DateField label={t("boende.from")} value={p?.from ?? null} onChange={setFrom} lang={lang} t={t} />
        {pay !== "subscription" && <DateField label={t("boende.to")} value={p?.to ?? null} onChange={setTo} lang={lang} t={t} />}
        {pay !== "subscription" && p?.to && (
          <Text style={[T.small, { marginTop: 6 }]}>{days === 1 ? t("boende.days1") : t("boende.days", { n: days })}{pay === "period30" ? `. ${t("boende.autoTo")}` : ""}</Text>
        )}
        {!read && <Btn label={t("boende.photo")} variant="outline" onPress={photo} />}
        {!read && <Text style={[T.small, { marginTop: 6 }]}>{t("boende.photoHint")}</Text>}
        {read?.busy && (
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center", marginTop: 12 }}>
            <ActivityIndicator color={C.blue} />
            <Text style={T.body}>{t("boende.reading")}</Text>
          </View>
        )}
        {read && !read.busy && read.res.ok && (() => {
          const r = read.res;
          return (
            <View style={{ marginTop: 12, padding: 12, borderRadius: 14, backgroundColor: C.bg }}>
              <Text style={T.h3}>{t("boende.readTitle")}</Text>
              <Text style={T.body}>{t("boende.readPeriod")}: <Text style={T.b}>{r.period.to ? `${dayLabel(r.period.from, lang)} – ${dayLabel(r.period.to, lang)}` : dayLabel(r.period.from, lang)}</Text></Text>
              {r.code && <Text style={T.body}>{t("boende.readCode")}: <Text style={T.b}>{r.code}</Text></Text>}
              {r.plate && <Text style={[T.body, r.plate !== car.plate && { color: C.red }]}>{t("boende.readPlate")}: <Text style={T.b}>{r.plate === car.plate ? t("boende.readPlateOk", { plate: plateText(r.plate) }) : t("boende.readPlateOther", { plate: plateText(r.plate), mine: plateText(car.plate) })}</Text></Text>}
              <Text style={[T.small, { marginTop: 6 }]}>{t("boende.readCheck")}</Text>
              <Btn label={t("boende.readSave")} variant="yellow" onPress={() => saveRead(r)} />
              <LinkBtn label={t("common.cancel")} onPress={() => setRead(null)} />
            </View>
          );
        })()}
        {read && !read.busy && !read.res.ok && (
          <View style={{ marginTop: 12 }}>
            <Text style={[T.body, { color: C.red }]}>{read.res.problem ?? t(read.error ?? "boende.readFailed")}</Text>
            <LinkBtn label={t("boende.photo")} onPress={photo} />
          </View>
        )}
      </Card>}

      {part !== "status" && pay !== "subscription" && (
        <Card>
          <Text style={T.h3}>{t("boende.reminders")}</Text>
          {(["d3", "d1", "d0"] as const).map((k, i) => {
            const key = k === "d3" ? "boende3" : k === "d1" ? "boende1" : "boende0";
            const label = t(`boende.${k}` as Key);
            return (
              <Row key={k} first={i === 0}>
                <View style={{ flex: 1 }}>
                  <Text style={T.b}>{label}</Text>
                  {when(k) && <Text style={T.mut}>{when(k)}</Text>}
                </View>
                <Toggle value={n[key]} onChange={(v) => ctl.update({ notif: { ...ctl.st.notif, [key]: v } })} label={label} />
              </Row>
            );
          })}
        </Card>
      )}
    </>
  );
}

/** Bil → Område → Period → Klart, at the top of the guide. */
function GuideSteps({ n }: { n: number }) {
  const { t } = useT();
  const labels = [t("bg.car"), t("bg.area"), t("bg.period"), t("bg.done")];
  return (
    <View style={{ paddingHorizontal: 18, paddingBottom: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {labels.map((_, i) => (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", flex: i < 3 ? 1 : 0 }}>
            <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: i + 1 <= n ? C.blue : C.border, backgroundColor: i + 1 === n ? C.blue : i + 1 < n ? C.blueSoft : C.card }}>
              <Text style={{ fontWeight: "800", fontSize: 13, color: i + 1 === n ? "#fff" : i + 1 < n ? C.blue : C.mut }}>{i + 1 < n ? "✓" : i + 1}</Text>
            </View>
            {i < 3 && <View style={{ flex: 1, height: 2, backgroundColor: i + 1 < n ? C.blue : C.border }} />}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}>
        {labels.map((l) => <Text key={l} style={[T.small, { fontWeight: "700" }]}>{l}</Text>)}
      </View>
    </View>
  );
}

const done = (c?: Car | null) => !!c?.boende && !!c.boendePeriod;

/**
 * Boendeparkering as a guide: 1 Välj bil, 2 Område och boendekod, 3 Period och påminnelser, 4 Klart.
 * When everything is filled in, the status page (with Förnya) shows instead.
 */
export function Boende({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  const all = ctl.st.cars;
  const [plate, setPlate] = useState<string | null>(ctl.st.selectedPlate ?? all[0]?.plate ?? null);
  const car = all.find((c) => c.plate === plate) ?? null;
  const firstStep = all.length > 1 && !done(car) && !car?.boende ? 1 : !car?.boende ? 2 : !car.boendePeriod ? 3 : 0;
  const [step, setStep] = useState<number>(firstStep);
  const set = (patch: Partial<Car>) => car && ctl.update({ cars: ctl.st.cars.map((c) => (c.plate === car.plate ? { ...c, ...patch } : c)) });
  const close = () => ctl.go(null);
  const ready = all.filter(done);

  if (step === 0 && car && done(car)) {
    ready.sort((a, b) => (a.plate === plate ? -1 : b.plate === plate ? 1 : 0));
    return (
      <Screen top={<TopBar title={t("boende.title")} onBack={close} />}>
        {ready.map((c) => <CarBoende key={c.plate} ctl={ctl} car={c} onEditArea={() => { setPlate(c.plate); setStep(2); }} />)}
        {all.some((c) => !done(c)) && <LinkBtn label={t("bg.otherCar")} onPress={() => setStep(1)} />}
        <Text style={[T.small, { textAlign: "center" }]}>{t("boende.cleaning")}</Text>
      </Screen>
    );
  }

  const n = step === 0 ? 1 : step;
  const top = <><TopBar title={t("boende.title")} onBack={n === 1 || (n === 2 && all.length <= 1) ? close : () => setStep(n - 1)} /><GuideSteps n={n} /></>;
  const h = (title: string, sub: string) => (
    <>
      <Text style={{ fontSize: 24, fontWeight: "900", color: C.navy }}>{title}</Text>
      <Text style={[T.mut, { marginBottom: 10 }]}>{sub}</Text>
    </>
  );

  if (n === 1 || !car)
    return (
      <Screen top={top}>
        {h(t("bg.carTitle"), t("bg.carSub"))}
        {all.length === 0 && <Card><Text style={T.body}>{t("bg.noCar")}</Text></Card>}
        {all.map((c) => (
          <Card key={c.plate} onPress={() => setPlate(c.plate)} style={c.plate === plate ? { borderWidth: 2, borderColor: C.blue } : undefined}>
            <Text style={[T.b, { fontSize: 17, letterSpacing: 1 }]}>{c.plate === plate ? "● " : "○ "}{plateText(c.plate)}</Text>
            {!!c.boende && <Text style={T.mut}>{c.boende}</Text>}
          </Card>
        ))}
        <LinkBtn label={t("bg.addCar")} onPress={() => ctl.showTab("account")} />
        {car && <Btn label={t("bg.next")} variant="yellow" onPress={() => setStep(2)} />}
      </Screen>
    );

  if (n === 2)
    return (
      <Screen top={top}>
        {h(t("bg.areaTitle"), t("bg.areaSub"))}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {BOENDE_AREAS.map((ar) => {
            const on = car.boende === ar;
            return (
              <Pressable key={ar} onPress={() => set({ boende: ar })} accessibilityRole="button" accessibilityState={{ selected: on }} aria-selected={on}
                style={{ borderWidth: 2, borderColor: on ? C.blue : C.border, backgroundColor: on ? C.selected : C.card, borderRadius: 99, paddingVertical: 8, paddingHorizontal: 14, minHeight: 40 }}>
                <Text style={{ fontWeight: "700", color: on ? C.blue : C.navy }}>{ar}</Text>
              </Pressable>
            );
          })}
        </View>
        <Card style={{ marginTop: 14 }}>
          <Text style={T.b}>{t("boende.code")}</Text>
          <Text style={T.small}>{t("bg.codeSub")}</Text>
          <TextInput accessibilityLabel={t("boende.code")} style={[inputStyle.input, { marginTop: 8, fontWeight: "800" }]} placeholderTextColor={PLACEHOLDER} placeholder={t("boende.codePlaceholder")} autoCapitalize="characters" value={car.boendeCode ?? ""} onChangeText={(v) => set({ boendeCode: v.slice(0, 12) || null })} />
        </Card>
        <Btn label={t("bg.next")} variant="yellow" disabled={!car.boende} onPress={() => setStep(3)} />
        {!car.boende && <Text style={[T.small, { textAlign: "center", marginTop: 6 }]}>{t("bg.pickArea")}</Text>}
      </Screen>
    );

  if (n === 3)
    return (
      <Screen top={top}>
        {h(t("bg.periodTitle"), t("bg.periodSub"))}
        <CarBoende ctl={ctl} car={car} part="period" />
        <Btn label={t("bg.save")} variant="yellow" disabled={!car.boendePeriod} onPress={() => setStep(4)} />
        {!car.boendePeriod && <Text style={[T.small, { textAlign: "center", marginTop: 6 }]}>{t("bg.pickPeriod")}</Text>}
      </Screen>
    );

  return (
    <Screen top={top}>
      {h(t("bg.doneTitle"), t("bg.doneSub"))}
      <CarBoende ctl={ctl} car={car} part="status" />
      <Card>
        <Text style={T.b}>{t("bg.mapNote")}</Text>
        <Text style={T.mut}>{t("bg.mapNoteSub", { area: car.boende ?? "" })}</Text>
      </Card>
      <Btn label={t("bg.finish")} variant="yellow" onPress={() => { setStep(0); close(); }} />
    </Screen>
  );
}

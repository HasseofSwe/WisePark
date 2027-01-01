import { useEffect, useState } from "react";
import { serviceRulesFromAssessment } from "../place-clean";
import { cleaningReminderTimes, formatClock, formatMinutes } from "../../../packages/core/src/index.ts";
import { TimeField } from "../ui/TimeField";
import { ensureNotificationPermission } from "../reminders";
import { EXTRAS } from "../extras";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { nextPlaceBan, type PlaceRule, type Weekday, type WeekParity } from "../../../packages/core/src/index.ts";
import { checkLocation, placeInfoAt, type CheckResult } from "../api";
import { answerFor, whenText } from "../answer";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { banTimeText, banWeek, dayShort, ruleText } from "../place-text";
import { newId, type Place } from "../store";
import { AddressSearch } from "../ui/AddressSearch";
import { Map } from "../ui/Map";
import { AnswerBox, Badge, Btn, C, Card, Icon, LinkBtn, Row, Screen, T, Toggle, TopBar, type IconName } from "../ui/kit";
import { AppHeader } from "../ui/AppHeader";
import { FoldRow } from "../ui/ProfileKit";
import { ClockChoice, TimeChoice, ValueRow } from "../ui/TimePick";
import { PLACEHOLDER, s as inputStyle } from "./styles";

/** Hem and Jobb are always listed; the user adds the address. Own places get their own id. */
const FIXED = ["home", "work"] as const;
type Mode = { kind: "list" } | { kind: "show"; id: string } | { kind: "edit"; id: string | null; fixed?: "home" | "work" };

/**
 * Mina platser: saved places with the parking rules there, opened by the user.
 * Information only: no watching, no notifications tied to places.
 */
export function Places({ ctl }: { ctl: Ctl }) {
  const [mode, setMode] = useState<Mode>({ kind: "list" });
  const places = ctl.st.places;
  const find = (id: string) => places.find((p) => p.id === id) ?? null;
  const save = (p: Place) => ctl.update({ places: places.some((x) => x.id === p.id) ? places.map((x) => (x.id === p.id ? p : x)) : [...places, p] });

  if (mode.kind === "edit")
    return <Edit ctl={ctl} place={mode.id ? find(mode.id) : null} fixed={mode.fixed} onCancel={() => setMode(mode.id ? { kind: "show", id: mode.id } : { kind: "list" })} onSave={(p) => { save(p); setMode({ kind: "show", id: p.id }); }} />;
  if (mode.kind === "show") {
    const p = find(mode.id);
    if (p)
      return <Show ctl={ctl} place={p} onBack={() => setMode({ kind: "list" })} onEdit={() => setMode({ kind: "edit", id: p.id, fixed: (FIXED as readonly string[]).includes(p.id) ? (p.id as "home" | "work") : undefined })} onRemove={() => { ctl.update({ places: places.filter((x) => x.id !== p.id) }); setMode({ kind: "list" }); }} />;
  }
  return <List ctl={ctl} onOpen={(id) => setMode({ kind: "show", id })} onEdit={(id, fixed) => setMode({ kind: "edit", id, fixed })} />;
}

function List({ ctl, onOpen, onEdit }: { ctl: Ctl; onOpen: (id: string) => void; onEdit: (id: string | null, fixed?: "home" | "work") => void }) {
  const { t } = useT();
  const places = ctl.st.places;
  const own = places.filter((p) => !(FIXED as readonly string[]).includes(p.id));
  const placeCard = (key: string, icon: IconName, name: string, sub: string, onPress: () => void) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 14, marginBottom: 12 }, pressed && { opacity: 0.85 }]}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" }}><Icon name={icon} color={C.blue} size={26} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 17, fontWeight: "900", color: C.navy }}>{name}</Text>
        <Text style={T.mut}>{sub}</Text>
      </View>
      <Icon name="chevronRight" color={C.navy} size={20} />
    </Pressable>
  );
  const fixedRow = (id: "home" | "work") => {
    const p = places.find((x) => x.id === id);
    return placeCard(id, id === "home" ? "house" : "briefcase", t(id === "home" ? "mp.home" : "mp.work"), p?.address ?? t("mp.addAddress"), () => (p ? onOpen(id) : onEdit(null, id)));
  };
  const pins = places.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  const label = (p: Place) => (p.id === "home" ? t("mp.home") : p.id === "work" ? t("mp.work") : p.name);
  return (
    <Screen top={<AppHeader ctl={ctl} />}>
      <Text style={{ fontSize: 28, fontWeight: "900", letterSpacing: -0.5, color: C.navy, marginBottom: 12 }}>{t("mp.title")}</Text>
      {fixedRow("home")}
      {fixedRow("work")}
      {own.map((p) => placeCard(p.id, "pin", p.name, p.address ?? "", () => onOpen(p.id)))}
      <Btn label={t("mp.add")} icon="plus" variant="outline" onPress={() => onEdit(null)} />
      <Card style={{ marginTop: 16 }}>
        <CleanNotifs ctl={ctl} />
      </Card>
    </Screen>
  );
}

function Edit({ ctl, place, fixed, onCancel, onSave }: { ctl: Ctl; place: Place | null; fixed?: "home" | "work"; onCancel: () => void; onSave: (p: Place) => void }) {
  const { t } = useT();
  const [name, setName] = useState(place?.name ?? "");
  const [pick, setPick] = useState<{ lat: number; lng: number; address: string } | null>(place ? { lat: place.lat, lng: place.lng, address: place.address ?? "" } : null);
  const [note, setNote] = useState<string | null>(null);
  const label = fixed ? t(fixed === "home" ? "mp.home" : "mp.work") : name.trim();
  const submit = () => {
    if (!pick) return setNote(t("mp.needAddress"));
    if (!label) return setNote(t("mp.needName"));
    onSave({ ...(place ?? { auto: false }), id: place?.id ?? fixed ?? newId(), name: label, lat: pick.lat, lng: pick.lng, address: pick.address, auto: false });
  };
  return (
    <Screen top={<TopBar title={place ? t("mp.editTitle") : t("mp.newTitle")} onBack={onCancel} />}>
      <Card>
        {!fixed && (
          <>
            <Text style={T.small}>{t("mp.name")}</Text>
            <TextInput accessibilityLabel={t("mp.name")} style={[inputStyle.input, { marginTop: 4 }]} placeholderTextColor={PLACEHOLDER} placeholder={t("mp.namePh")} value={name} onChangeText={setName} />
          </>
        )}
        <Text style={[T.small, { marginTop: fixed ? 0 : 12 }]}>{t("mp.address")}</Text>
        {pick && <Text style={[T.b, { marginTop: 4 }]}>✓ {pick.address || t("mp.pickedOnMap")}</Text>}
        <AddressSearch style={{ marginTop: 6 }} near={ctl.here?.fix} onFound={(lat, lng, a) => setPick({ lat, lng, address: a?.title ?? "" })} />
        {note && <Text style={{ color: C.red, marginTop: 8 }}>{note}</Text>}
      </Card>
      <Btn label={t("common.save")} variant="primary" onPress={submit} />
      <LinkBtn label={t("common.cancel")} onPress={onCancel} />
    </Screen>
  );
}

function Show({ ctl, place, onBack, onEdit, onRemove }: { ctl: Ctl; place: Place; onBack: () => void; onEdit: () => void; onRemove: () => void }) {
  const { t, lang } = useT();
  const [info, setInfo] = useState<{ check: CheckResult; rules: PlaceRule[] } | "error" | null>(null);
  const [tries, setTries] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [denied, setDenied] = useState(false);
  const [tab, setTab] = useState<"rules" | "clean">("rules");
  const fixed = (FIXED as readonly string[]).includes(place.id);
  useEffect(() => {
    let live = true;
    setInfo(null);
    Promise.all([checkLocation(place.lat, place.lng, 10), placeInfoAt(place.lat, place.lng).catch(() => ({ address: "", rules: [] as PlaceRule[], fromCity: false }))])
      .then(([check, pi]) => { if (live) setInfo(check.problem ? "error" : { check, rules: pi.rules }); })
      .catch(() => { if (live) setInfo("error"); });
    return () => { live = false; };
  }, [place.lat, place.lng, tries]);

  const now = Date.now();
  const title = fixed ? t(place.id === "home" ? "mp.home" : "mp.work") : place.name;
  let body;
  if (!info)
    body = <Card><View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}><ActivityIndicator color={C.blue} /><Text style={T.b}>{t("mp.loading")}</Text></View></Card>;
  else if (info === "error")
    body = (
      <>
        <AnswerBox tone="warn" label={t("mp.errLabel")} big={t("mp.errBig")} sub={t("mp.errSub")} />
        <Btn label={t("zone.retry")} variant="primary" onPress={() => setTries((n) => n + 1)} />
      </>
    );
  else {
    const a = info.check.assessment;
    const ans = answerFor(a, lang, t, now, { noPermission: info.check.noPermission, unclear: info.check.unclear, reason: info.check.match.confidence !== "high" ? info.check.match.reason : undefined });
    const paidRule = a?.upcoming.find((u) => u.rule.kind === "paid")?.rule;
    const fee = !!a?.paidNow || !!paidRule;
    const cleaningUp = a?.upcoming.find((u) => u.rule.kind === "service_day");
    const own = place.rules ?? [];
    const allRules = [...info.rules, ...own, ...(info.rules.length || own.length ? [] : serviceRulesFromAssessment(a))];
    const ban = allRules.length ? nextPlaceBan(allRules, now) : null;
    body = (
      <>
        {EXTRAS && tab === "rules" && <AnswerBox tone={ans.tone === "ok" && info.check.unclear ? "warn" : ans.tone} label={ans.label} big={ans.big} sub={ans.sub} />}
        {tab === "rules" && <Card>
          <Text style={T.h3}>{t("mp.rulesHere")}</Text>
          <Row first>
            <Text style={[T.small, { flex: 1 }]}>{t("mp.fee")}</Text>
            <Text style={T.b}>{fee ? `${t("ans.fee")}${a?.zoneCode ? ` · ${a.zoneCode}` : ""}` : a ? t("mp.noFeeNow") : t("mp.unknown")}</Text>
          </Row>
          {info.rules.length > 0 ? (
            <>
              <Row><Text style={[T.small, { flex: 1 }]}>{t("mp.cleaning")}</Text><View style={{ alignItems: "flex-end" }}>{info.rules.map((r, i) => <Text key={i} style={[T.b, { fontSize: 14 }]}>{ruleText(lang, r)}</Text>)}</View></Row>
              {ban && <Row><Text style={[T.small, { flex: 1 }]}>{t("mp.nextBan")}</Text><Text style={[T.b, ban.now ? { color: C.red } : null]}>{ban.now ? t("pl.bannedNow", { time: banTimeText(lang, ban.end, now) }) : `${banTimeText(lang, ban.start, now)} (v ${banWeek(ban.start)})`}</Text></Row>}
            </>
          ) : (
            <Row><Text style={[T.small, { flex: 1 }]}>{t("mp.cleaning")}</Text><Text style={T.b}>{cleaningUp ? whenText(lang, t, now + cleaningUp.minutesUntil * 60_000, now) : t("mp.noCleaning")}</Text></Row>
          )}
          {own.length > 0 && !info.rules.length && ban && <Row><Text style={[T.small, { flex: 1 }]}>{t("mp.nextBan")}</Text><Text style={[T.b, ban.now ? { color: C.red } : null]}>{ban.now ? t("pl.bannedNow", { time: banTimeText(lang, ban.end, now) }) : `${banTimeText(lang, ban.start, now)} (v ${banWeek(ban.start)})`}</Text></Row>}
          <Text style={[T.small, { marginTop: 8 }]}>{t("mp.source")}</Text>
        </Card>}
        {tab === "clean" && (() => {
          const next = allRules.length ? nextPlaceBan(allRules, now) : null;
          const times = next && !next.now ? cleaningReminderTimes(next.start, now, place.cleanTimes ? { eveningMin: place.cleanTimes.eveMin, beforeMin: place.cleanTimes.beforeMin, aheadMin: place.cleanTimes.aheadMin } : { eveningMin: ctl.st.notif.cleanEveMin, beforeMin: ctl.st.notif.cleanBeforeMin, aheadMin: ctl.st.notif.cleanAheadMin }) : [];
          const on = !!place.cleanRemind;
          const toggle = async () => {
            if (!on && !(await ensureNotificationPermission().catch(() => false))) { setDenied(true); return; }
            ctl.update({ places: ctl.st.places.map((p) => (p.id === place.id ? { ...p, cleanRemind: !on } : p)) });
          };
          return (
            <Card>
              <Text style={T.h3}>{t("pc.title")}</Text>
              {next ? <Text style={T.mut}>{t("pc.next", { when: next.now ? t("pl.bannedNow", { time: banTimeText(lang, next.end, now) }) : banTimeText(lang, next.start, now) })}</Text> : <Text style={T.mut}>{t("pc.none")}</Text>}
              {on && times.length > 0 && <Text style={[T.b, { marginTop: 6 }]}>{t("pc.when", { times: times.map((c) => whenText(lang, t, c.at, now)).join(" · ") })}</Text>}
              {(next || on) && <Btn label={on ? t("pc.on") : t("pc.off")} variant={on ? "outline" : "primary"} onPress={toggle} />}
              {denied && <Text style={[T.small, { color: C.red }]}>{t("pc.denied")}</Text>}
              <Text style={T.small}>{t("pc.where")}</Text>
              {on && <OwnCleanTimes ctl={ctl} place={place} />}
            </Card>
          );
        })()}
      </>
    );
  }
  return (
    <Screen top={<TopBar title={<View><Text style={{ fontSize: 20, fontWeight: "900", color: C.navy }}>{title}</Text>{!!place.address && <Text style={T.mut}>{place.address}</Text>}</View>} onBack={onBack} />}>
      <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: C.border, marginBottom: 12 }}>
        {(["rules", "clean"] as const).map((k) => (
          <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} style={{ flex: 1, alignItems: "center", paddingVertical: 10, borderBottomWidth: 3, borderBottomColor: tab === k ? C.blue : "transparent" }}>
            <Text style={{ fontWeight: "800", fontSize: 16, color: tab === k ? C.blue : C.mut }}>{t(k === "rules" ? "mp.tabRules" : "mp.tabClean")}</Text>
          </Pressable>
        ))}
      </View>
      {body}
      {tab === "clean" && <OwnTimes ctl={ctl} place={place} />}
      {tab === "rules" && <Btn label={t("mp.openMap")} variant="primary" onPress={() => { ctl.showTab("home"); ctl.setManualPlace(place.lat, place.lng); }} />}
      {tab === "rules" && <Btn label={t("mp.edit")} variant="outline" onPress={onEdit} />}
      {tab === "rules" && (confirm ? (
        <Card><Text style={T.body}>{t("mp.removeAsk", { name: title })}</Text><Btn label={t("mp.remove")} variant="danger" onPress={onRemove} /><LinkBtn label={t("common.cancel")} onPress={() => setConfirm(false)} /></Card>
      ) : (
        <LinkBtn label={t("mp.remove")} color={C.red} onPress={() => setConfirm(true)} />
      ))}
      
    </Screen>
  );
}

/** Own cleaning times, one step at a time: kind -> days -> weeks -> months -> time (or a single date -> time). */
type Kind = "repeat" | "date";
function OwnTimes({ ctl, place }: { ctl: Ctl; place: Place }) {
  const { t, lang } = useT();
  const [step, setStep] = useState(0); // 0 = list, 1.. = steps
  const [kind, setKind] = useState<Kind>("repeat");
  const [days, setDays] = useState<Weekday[]>([]);
  const [weeks, setWeeks] = useState<WeekParity>("all");
  const [nth, setNth] = useState<number | null>(null); // 1 = first, -1 = last
  const [months, setMonths] = useState<number[]>([]);
  const [date, setDate] = useState("");
  const [from, setFrom] = useState(8 * 60);
  const [to, setTo] = useState(10 * 60);
  const [err, setErr] = useState<string | null>(null);
  const rules = place.rules ?? [];
  const set = (next: PlaceRule[]) => ctl.update({ places: ctl.st.places.map((x) => (x.id === place.id ? { ...x, rules: next } : x)) });
  const reset = () => { setStep(0); setKind("repeat"); setDays([]); setWeeks("all"); setNth(null); setMonths([]); setDate(""); setFrom(8 * 60); setTo(10 * 60); setErr(null); };
  const last = 3; // last step number (kind -> days, weeks and months on one page -> time)
  const parseDate = () => {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(date.trim());
    if (!m) return null;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? { y, m: mo, d } : null;
  };
  const next = () => {
    setErr(null);
    if (kind === "repeat" && step === 2 && !days.length) return setErr(t("mp.ownNeedDay"));
    if (kind === "date" && step === 2 && !parseDate()) return setErr(t("mp.ownBadDate"));
    if (step < last) return setStep(step + 1);
    if (from === to) return setErr(t("mp.ownBadTime"));
    const times = { start: from, end: to }; // end before start = overnight (e.g. 22:00-06:00)
    const rule: PlaceRule = kind === "date"
      ? { days: [], weeks: "all", date: parseDate()!, ...times }
      : { days: [...days].sort() as Weekday[], weeks, ...times, ...(nth ? { nth: [nth] } : {}), ...(months.length ? { months: [...months].sort((x, y) => x - y) } : {}) };
    set([...rules, rule]);
    reset();
  };
  const chip = (on: boolean, label: string, onPress: () => void) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} aria-selected={on}
      style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 2, borderColor: on ? C.blue : C.border, backgroundColor: on ? C.selected : C.field }}>
      <Text style={{ fontWeight: "800", color: C.navy }}>{label}</Text>
    </Pressable>
  );
  const wrap = { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 8, marginTop: 8 };
  const monthNames = lang === "sv" ? ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"] : ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return (
    <Card>
      <Text style={T.h3}>{t("mp.ownTitle")}</Text>
      {rules.length === 0 && step === 0 && <Text style={T.mut}>{t("mp.ownNone")}</Text>}
      {rules.map((r, i) => (
        <Row key={i} first={i === 0}>
          <Text style={[T.b, { flex: 1 }]}>{ruleText(lang, r)}</Text>
          <Text style={{ color: C.red, fontWeight: "700" }} accessibilityRole="button" onPress={() => set(rules.filter((_, j) => j !== i))}>{t("mp.ownRemove")}</Text>
        </Row>
      ))}
      {step > 0 ? (
        <View style={{ marginTop: 10 }}>
          <Text style={T.small}>{t("mp.ownStep", { n: step, of: last })}</Text>
          {step === 1 && (
            <>
              <Text style={[T.h3, { marginTop: 4 }]}>{t("mp.ownKind")}</Text>
              <View style={wrap}>
                {chip(kind === "repeat", t("mp.ownRepeat"), () => setKind("repeat"))}
                {chip(kind === "date", t("mp.ownOneDate"), () => setKind("date"))}
              </View>
            </>
          )}
          {step === 2 && kind === "repeat" && (
            <>
              <Text style={[T.h3, { marginTop: 4 }]}>{t("mp.ownDays")}</Text>
              <View style={wrap}>{([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((d) => chip(days.includes(d), dayShort(lang, d), () => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]))))}</View>
            </>
          )}
          {step === 2 && kind === "date" && (
            <>
              <Text style={[T.h3, { marginTop: 4 }]}>{t("mp.ownDate")}</Text>
              <Text style={T.small}>{t("mp.ownDateHint")}</Text>
              <TextInput accessibilityLabel={t("mp.ownDate")} placeholder="2027-05-12" style={[inputStyle.input, { marginTop: 6 }]} value={date} onChangeText={setDate} />
            </>
          )}
          {step === 2 && kind === "repeat" && (
            <>
              <Text style={[T.h3, { marginTop: 4 }]}>{t("mp.ownWeeks")}</Text>
              <View style={wrap}>
                {chip(weeks === "all" && !nth, t("pl.wAll"), () => { setWeeks("all"); setNth(null); })}
                {chip(weeks === "even", t("mp.ownEven"), () => { setWeeks("even"); setNth(null); })}
                {chip(weeks === "odd", t("mp.ownOdd"), () => { setWeeks("odd"); setNth(null); })}
                {chip(nth === 1, t("mp.ownFirst"), () => { setNth(1); setWeeks("all"); })}
                {chip(nth === -1, t("mp.ownLast"), () => { setNth(-1); setWeeks("all"); })}
              </View>
              <Text style={[T.small, { marginTop: 6 }]}>{t("mp.ownWeeksHint")}</Text>
            </>
          )}
          {step === 2 && kind === "repeat" && (
            <>
              <Text style={[T.h3, { marginTop: 4 }]}>{t("mp.ownMonths")}</Text>
              <View style={wrap}>
                {chip(months.length === 0, t("mp.ownAllYear"), () => setMonths([]))}
                {monthNames.map((n, i) => chip(months.includes(i + 1), n, () => setMonths((cur) => (cur.includes(i + 1) ? cur.filter((x) => x !== i + 1) : [...cur, i + 1]))))}
              </View>
            </>
          )}
          {step === last && (
            <>
              <Text style={[T.h3, { marginTop: 14 }]}>{t("mp.ownTime")}</Text>
              <View style={{ flexDirection: "row", gap: 12, marginTop: 6 }}>
                <TimeField label={t("mp.ownFrom")} value={from} onChange={setFrom} />
                <TimeField label={t("mp.ownTo")} value={to} onChange={setTo} />
              </View>
              <Text style={[T.small, { marginTop: 8 }]}>{to <= from ? t("mp.ownNight", { from: formatClock(from), to: formatClock(to) }) : t("mp.ownDay", { from: formatClock(from), to: formatClock(to) })}</Text>
            </>
          )}
          {err && <Text style={{ color: C.red, marginTop: 8 }}>{err}</Text>}
          <Btn label={step === last ? t("common.save") : t("mp.ownNext")} variant="primary" onPress={next} />
          <LinkBtn label={step === 1 ? t("common.cancel") : t("mp.ownBack")} color={C.mut} onPress={() => (step === 1 ? reset() : setStep(step - 1))} />
        </View>
      ) : (
        <Btn label={t("mp.ownAdd")} variant="outline" onPress={() => setStep(1)} />
      )}
      <Text style={[T.small, { marginTop: 6 }]}>{t("mp.ownNote")}</Text>
    </Card>
  );
}

/** Cleaning reminders for saved places: closed until opened. */
function CleanNotifs({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const n = ctl.st.notif;
  const eve = n.cleanEveMin === undefined ? 1200 : n.cleanEveMin;
  const ahead = n.cleanAheadMin === undefined ? 720 : n.cleanAheadMin ?? 0;
  const before = n.cleanBeforeMin === undefined ? 60 : n.cleanBeforeMin ?? 0;
  const off = t("notif.off");
  const summary = [eve === null ? null : formatClock(eve), ahead ? formatMinutes(ahead, lang) : null, before ? formatMinutes(before, lang) : null].filter(Boolean).join(" · ") || off;
  return (
    <FoldRow first icon="bell" title={t("pc.cleanNotifs")} sub={summary}>
      <ValueRow first title={t("notif.cleanEve")} valueLabel={eve === null ? off : formatClock(eve)}>
        {(close) => <ClockChoice value={eve} onChange={(v) => { ctl.update({ notif: { ...n, cleanEveMin: v } }); close(); }} />}
      </ValueRow>
      <ValueRow title={t("notif.cleanAhead")} valueLabel={ahead === 0 ? off : formatMinutes(ahead, lang)}>
        {(close) => <TimeChoice options={[0, 360, 720, 1440].map((m) => ({ value: m, label: m === 0 ? off : formatMinutes(m, lang) }))} value={ahead} max={1440} onChange={(v) => { ctl.update({ notif: { ...n, cleanAheadMin: v ?? 0 } }); close(); }} />}
      </ValueRow>
      <ValueRow title={t("notif.cleanBefore")} valueLabel={before === 0 ? off : formatMinutes(before, lang)}>
        {(close) => <TimeChoice options={[0, 30, 60, 120].map((m) => ({ value: m, label: m === 0 ? off : formatMinutes(m, lang) }))} value={before} max={720} onChange={(v) => { ctl.update({ notif: { ...n, cleanBeforeMin: v ?? 0 } }); close(); }} />}
      </ValueRow>
    </FoldRow>
  );
}

/** Own cleaning reminder times for one place: off = the shared standard from Mina platser applies. */
function OwnCleanTimes({ ctl, place }: { ctl: Ctl; place: Place }) {
  const { t, lang } = useT();
  const n = ctl.st.notif;
  const std = { eveMin: n.cleanEveMin === undefined ? 1200 : n.cleanEveMin, aheadMin: n.cleanAheadMin === undefined ? 720 : n.cleanAheadMin ?? 0, beforeMin: n.cleanBeforeMin === undefined ? 60 : n.cleanBeforeMin ?? 0 };
  const own = place.cleanTimes;
  const cur = own ?? std;
  const setOwn = (v: typeof std | undefined) => ctl.update({ places: ctl.st.places.map((p) => (p.id === place.id ? { ...p, cleanTimes: v } : p)) });
  const off = t("notif.off");
  return (
    <View style={{ marginTop: 10, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={T.b}>{t("pc.ownTitle")}</Text>
          <Text style={T.mut}>{own ? t("pc.ownOn") : t("pc.ownOff")}</Text>
        </View>
        <Toggle value={!!own} onChange={(v) => setOwn(v ? { ...std } : undefined)} label={t("pc.ownTitle")} />
      </View>
      {own && (
        <>
          <ValueRow first title={t("notif.cleanEve")} valueLabel={cur.eveMin === null ? off : formatClock(cur.eveMin)}>
            {(close) => <ClockChoice value={cur.eveMin} onChange={(v) => { setOwn({ ...cur, eveMin: v }); close(); }} />}
          </ValueRow>
          <ValueRow title={t("notif.cleanAhead")} valueLabel={cur.aheadMin === 0 ? off : formatMinutes(cur.aheadMin, lang)}>
            {(close) => <TimeChoice options={[0, 360, 720, 1440].map((m) => ({ value: m, label: m === 0 ? off : formatMinutes(m, lang) }))} value={cur.aheadMin} max={1440} onChange={(v) => { setOwn({ ...cur, aheadMin: v ?? 0 }); close(); }} />}
          </ValueRow>
          <ValueRow title={t("notif.cleanBefore")} valueLabel={cur.beforeMin === 0 ? off : formatMinutes(cur.beforeMin, lang)}>
            {(close) => <TimeChoice options={[0, 30, 60, 120].map((m) => ({ value: m, label: m === 0 ? off : formatMinutes(m, lang) }))} value={cur.beforeMin} max={720} onChange={(v) => { setOwn({ ...cur, beforeMin: v ?? 0 }); close(); }} />}
          </ValueRow>
        </>
      )}
    </View>
  );
}

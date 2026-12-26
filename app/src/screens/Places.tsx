import { useEffect, useState } from "react";
import { serviceRulesFromAssessment } from "../place-clean";
import { cleaningReminderTimes } from "../../../packages/core/src/index.ts";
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
import { AnswerBox, Badge, Btn, C, Card, LinkBtn, Row, Screen, T, TopBar } from "../ui/kit";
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
  const fixedRow = (id: "home" | "work") => {
    const p = places.find((x) => x.id === id);
    return (
      <Row key={id} first={id === "home"} onPress={() => (p ? onOpen(id) : onEdit(null, id))}>
        <Badge text={id === "home" ? "🏠" : "💼"} />
        <View style={{ flex: 1 }}>
          <Text style={T.b}>{t(id === "home" ? "mp.home" : "mp.work")}</Text>
          <Text style={T.small}>{p?.address ?? t("mp.addAddress")}</Text>
        </View>
        <Text style={{ color: C.mut, fontSize: 22 }}>›</Text>
      </Row>
    );
  };
  const pins = places.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  const label = (p: Place) => (p.id === "home" ? t("mp.home") : p.id === "work" ? t("mp.work") : p.name);
  return (
    <Screen top={<TopBar title={t("mp.title")} />}>
      <Text style={[T.mut, { marginBottom: 10 }]}>{t("mp.intro")}</Text>
      {pins.length > 0 && (
        <View style={{ borderRadius: 20, overflow: "hidden", marginBottom: 12 }} accessibilityLabel={t("mp.title")}>
          <Map points={pins.map((p) => ({ lat: p.lat, lng: p.lng, kind: "place" as const, label: label(p) }))} center={{ lat: pins[0].lat, lng: pins[0].lng }} height={190} />
        </View>
      )}
      <Card>
        {fixedRow("home")}
        {fixedRow("work")}
        {own.map((p) => (
          <Row key={p.id} onPress={() => onOpen(p.id)}>
            <Badge text="📍" />
            <View style={{ flex: 1 }}>
              <Text style={T.b}>{p.name}</Text>
              {!!p.address && <Text style={T.small}>{p.address}</Text>}
            </View>
            <Text style={{ color: C.mut, fontSize: 22 }}>›</Text>
          </Row>
        ))}
      </Card>
      {own.length === 0 && (
        <Card>
          <Text style={T.b}>{t("mp.emptyTitle")}</Text>
          <Text style={[T.mut, { marginTop: 4 }]}>{t("mp.emptyBody")}</Text>
        </Card>
      )}
      <Btn label={t("mp.add")} variant="yellow" onPress={() => onEdit(null)} />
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
      <Btn label={t("common.save")} variant="yellow" onPress={submit} />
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
    const fee = a?.pricePerHourSek ?? (paidRule && "pricePerHourSek" in paidRule ? paidRule.pricePerHourSek : null);
    const cleaningUp = a?.upcoming.find((u) => u.rule.kind === "service_day");
    const own = place.rules ?? [];
    const allRules = [...info.rules, ...own, ...(info.rules.length || own.length ? [] : serviceRulesFromAssessment(a))];
    const ban = allRules.length ? nextPlaceBan(allRules, now) : null;
    body = (
      <>
        {EXTRAS && <AnswerBox tone={ans.tone === "ok" && info.check.unclear ? "warn" : ans.tone} label={ans.label} big={ans.big} sub={ans.sub} />}
        <Card>
          <Text style={T.h3}>{t("mp.rulesHere")}</Text>
          <Row first>
            <Text style={[T.small, { flex: 1 }]}>{t("mp.fee")}</Text>
            <Text style={T.b}>{fee ? `${fee} kr/tim${a?.zoneCode ? ` · ${a.zoneCode}` : ""}` : a ? t("mp.noFeeNow") : t("mp.unknown")}</Text>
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
        </Card>
        {(() => {
          const next = allRules.length ? nextPlaceBan(allRules, now) : null;
          const times = next && !next.now ? cleaningReminderTimes(next.start, now, { eveningMin: ctl.st.notif.cleanEveMin, beforeMin: ctl.st.notif.cleanBeforeMin, aheadMin: ctl.st.notif.cleanAheadMin }) : [];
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
              {(next || on) && <Btn label={on ? t("pc.on") : t("pc.off")} variant={on ? "outline" : "yellow"} onPress={toggle} />}
              {denied && <Text style={[T.small, { color: C.red }]}>{t("pc.denied")}</Text>}
              <Text style={T.small}>{t("pc.where")}</Text>
            </Card>
          );
        })()}
      </>
    );
  }
  return (
    <Screen top={<TopBar title={title} onBack={onBack} />}>
      {!!place.address && <Text style={[T.mut, { marginBottom: 10 }]}>{place.address}</Text>}
      {body}
      {EXTRAS && <OwnTimes ctl={ctl} place={place} />}
      <Btn label={t("mp.openMap")} variant="primary" onPress={() => { ctl.showTab("home"); ctl.setManualPlace(place.lat, place.lng); }} />
      <Btn label={t("mp.edit")} variant="outline" onPress={onEdit} />
      {confirm ? (
        <Card><Text style={T.body}>{t("mp.removeAsk", { name: title })}</Text><Btn label={t("mp.remove")} variant="danger" onPress={onRemove} /><LinkBtn label={t("common.cancel")} onPress={() => setConfirm(false)} /></Card>
      ) : (
        <LinkBtn label={t("mp.remove")} color={C.red} onPress={() => setConfirm(true)} />
      )}
      
    </Screen>
  );
}

/** Cleaning times the user read on the sign, saved on the place and shown with the city's times. */
function OwnTimes({ ctl, place }: { ctl: Ctl; place: Place }) {
  const { t, lang } = useT();
  const [adding, setAdding] = useState(false);
  const [days, setDays] = useState<Weekday[]>([]);
  const [weeks, setWeeks] = useState<WeekParity>("all");
  const [from, setFrom] = useState("0");
  const [to, setTo] = useState("6");
  const [err, setErr] = useState<string | null>(null);
  const rules = place.rules ?? [];
  const set = (next: PlaceRule[]) => ctl.update({ places: ctl.st.places.map((x) => (x.id === place.id ? { ...x, rules: next } : x)) });
  const save = () => {
    const f = Number(from), e = Number(to);
    if (!days.length) return setErr(t("mp.ownNeedDay"));
    if (!Number.isFinite(f) || !Number.isFinite(e) || f < 0 || e > 24 || e <= f) return setErr(t("mp.ownBadTime"));
    set([...rules, { days: [...days].sort() as Weekday[], weeks, start: Math.round(f * 60), end: Math.round(e * 60) }]);
    setAdding(false); setDays([]); setWeeks("all"); setErr(null);
  };
  const chip = (on: boolean, label: string, onPress: () => void) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} aria-selected={on}
      style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 2, borderColor: on ? C.blue : C.border, backgroundColor: on ? C.selected : C.field }}>
      <Text style={{ fontWeight: "800", color: C.navy }}>{label}</Text>
    </Pressable>
  );
  return (
    <Card>
      <Text style={T.h3}>{t("mp.ownTitle")}</Text>
      {rules.length === 0 && !adding && <Text style={T.mut}>{t("mp.ownNone")}</Text>}
      {rules.map((r, i) => (
        <Row key={i} first={i === 0}>
          <Text style={[T.b, { flex: 1 }]}>{ruleText(lang, r)}</Text>
          <Text style={{ color: C.red, fontWeight: "700" }} accessibilityRole="button" onPress={() => set(rules.filter((_, j) => j !== i))}>{t("mp.ownRemove")}</Text>
        </Row>
      ))}
      {adding ? (
        <View style={{ marginTop: 10 }}>
          <Text style={T.small}>{t("mp.ownDays")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
            {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((d) => chip(days.includes(d), dayShort(lang, d), () => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]))))}
          </View>
          <Text style={[T.small, { marginTop: 10 }]}>{t("mp.ownWeeks")}</Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
            {([["all", "pl.wAll"], ["even", "pl.wEven"], ["odd", "pl.wOdd"]] as const).map(([w, k]) => chip(weeks === w, t(k), () => setWeeks(w)))}
          </View>
          <View style={{ flexDirection: "row", gap: 12, marginTop: 10 }}>
            <View style={{ flex: 1 }}><Text style={T.small}>{t("mp.ownFrom")}</Text><TextInput accessibilityLabel={t("mp.ownFrom")} keyboardType="number-pad" style={[inputStyle.input, { marginTop: 4 }]} value={from} onChangeText={setFrom} placeholderTextColor={PLACEHOLDER} /></View>
            <View style={{ flex: 1 }}><Text style={T.small}>{t("mp.ownTo")}</Text><TextInput accessibilityLabel={t("mp.ownTo")} keyboardType="number-pad" style={[inputStyle.input, { marginTop: 4 }]} value={to} onChangeText={setTo} placeholderTextColor={PLACEHOLDER} /></View>
          </View>
          {err && <Text style={{ color: C.red, marginTop: 8 }}>{err}</Text>}
          <Btn label={t("common.save")} variant="yellow" onPress={save} />
          <LinkBtn label={t("common.cancel")} color={C.mut} onPress={() => { setAdding(false); setErr(null); }} />
        </View>
      ) : (
        <LinkBtn label={t("mp.ownAdd")} onPress={() => setAdding(true)} />
      )}
      <Text style={[T.small, { marginTop: 6 }]}>{t("mp.ownNote")}</Text>
    </Card>
  );
}

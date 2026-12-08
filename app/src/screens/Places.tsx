import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { nextPlaceBan, type PlaceRule, type Weekday } from "../../../packages/core/src/index.ts";
import { placeInfoAt } from "../api";
import { useT, type Key } from "../i18n";
import type { Ctl } from "../ctl";
import { banTimeText, banWeek, dayShort, hourText, ruleText } from "../place-text";
import { newId, type Place } from "../store";
import { Map } from "../ui/Map";
import { AddressSearch } from "../ui/AddressSearch";
import { AnswerBox, Badge, Btn, C, Card, Chip, LinkBtn, RiskLine, Row, Screen, Segmented, Sheet, T, Toggle, TopBar, themed } from "../ui/kit";
import { ProfileBtn } from "../ui/ProfileBtn";
import { PLACEHOLDER, s as inputStyle } from "./styles";

const STOCKHOLM = { lat: 59.3326, lng: 18.0649 };
/** No city data: the user picks the day(s) from the sign. Never prefill a made-up day. */
const EMPTY_RULE: PlaceRule = { days: [], weeks: "all", start: 0, end: 360 };

/** A yellow map pin standing on the map centre. */
function CenterPin() {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
      <Svg width={36} height={48} viewBox="-18 -46 36 48" style={{ marginTop: -48 }}>
        <Path d="M0 0 C-4 -9 -16 -16 -16 -30 A16 16 0 0 1 16 -30 C16 -16 4 -9 0 0Z" fill={C.yellow} stroke={C.ink} strokeWidth={2.5} />
        <Circle cx={0} cy={-30} r={6} fill={C.ink} />
      </Svg>
    </View>
  );
}

type Mode = { kind: "list" } | { kind: "pick" } | { kind: "loading" } | { kind: "edit"; place: Place; isNew: boolean };

/** Mina platser: saved places with their own no-parking times and reminders before them. */
export function Places({ ctl }: { ctl: Ctl }) {
  const [mode, setMode] = useState<Mode>({ kind: "list" });
  const open = async (lat: number, lng: number, typed?: string) => {
    setMode({ kind: "loading" });
    const info = await placeInfoAt(lat, lng).catch(() => ({ address: "", rules: [] as PlaceRule[], fromCity: false }));
    // The chosen "Gatan 20" beats reverse geocoding, which can land on the neighbour number.
    if (typed) info.address = typed;
    setMode({
      kind: "edit",
      isNew: true,
      place: { id: newId(), name: "", lat, lng, auto: false, address: info.address, rules: info.rules.length ? info.rules : [EMPTY_RULE], fromCity: info.fromCity },
    });
  };
  if (mode.kind === "pick") return <Pick ctl={ctl} onBack={() => setMode({ kind: "list" })} onPick={open} />;
  if (mode.kind === "loading") return <Screen><ActivityIndicator color={C.blue} style={{ marginTop: 80 }} /></Screen>;
  if (mode.kind === "edit") return <Edit ctl={ctl} initial={mode.place} isNew={mode.isNew} onDone={() => setMode({ kind: "list" })} />;
  return (
    <List
      ctl={ctl}
      onAdd={() => setMode({ kind: "pick" })}
      onHere={async () => {
        // Where the car stands (when parked), not where the phone is.
        const car = ctl.st.active?.parkedAt;
        const f = car ?? (await ctl.fixNow());
        if (f) await open(f.lat, f.lng);
      }}
      onOpen={(p) => setMode({ kind: "edit", place: p, isNew: false })}
    />
  );
}

function List({ ctl, onAdd, onHere, onOpen }: { ctl: Ctl; onAdd: () => void; onHere: () => void; onOpen: (p: Place) => void }) {
  const { t, lang } = useT();
  const now = Date.now();
  const rows = ctl.st.places
    .map((p) => ({ p, ban: p.rules?.length ? nextPlaceBan(p.rules, now) : null }))
    .sort((a, b) => (a.ban?.start ?? Infinity) - (b.ban?.start ?? Infinity));
  return (
    <Screen top={<TopBar title={t("places.title")} right={<ProfileBtn ctl={ctl} />} />}>
      <Text style={[T.mut, { marginBottom: 10 }]}>{t("pl.intro")}</Text>
      {rows.length === 0 && <Card><Text style={T.mut}>{t("places.empty")}</Text></Card>}
      {rows.map(({ p, ban }) => {
        const here = ctl.carPlace.placeId === p.id;
        const soon = ban && ban.start - now < 48 * 3_600_000;
        return (
          <Card key={p.id} onPress={() => onOpen(p)}>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <Badge text={(p.name || "?").slice(0, 1).toUpperCase()} tone={here ? "yellow" : "blue"} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <Text style={[T.body, T.b]}>{p.name}</Text>
                  {here && <Chip label={t("pl.carHere")} tone="yellow" />}
                </View>
                {!!p.address && <Text style={T.mut}>{p.address}</Text>}
                {(p.rules ?? []).map((r, i) => <Text key={i} style={T.mut}>{ruleText(lang, r)}</Text>)}
                {!(ban && (soon || ban.now)) && (
                  <Text style={{ fontSize: 14, fontWeight: "700", marginTop: 2, color: C.mut }}>
                    {!ban ? t("pl.noRules") : t(here ? "pl.moveBy" : "pl.nextBan", { time: banTimeText(lang, ban.start, now) })}
                  </Text>
                )}
              </View>
            </View>
            {ban && (soon || ban.now) ? (
              <RiskLine red={ban.now} text={ban.now ? t("pl.bannedNow", { time: banTimeText(lang, ban.end, now) }) : `${t("pl.riskBan", { time: banTimeText(lang, ban.start, now) })} ${t("pl.riskMove")}`} />
            ) : (
              <Text style={{ backgroundColor: C.soft, borderRadius: 12, padding: 10, marginTop: 8, fontSize: 14, color: C.mut, overflow: "hidden" }}>{ban ? t("pl.nothingWeek") : t("pl.noRulesHint")}</Text>
            )}
          </Card>
        );
      })}
      <Btn label={t("pl.add")} variant="yellow" onPress={onAdd} />
      <LinkBtn label={t("pl.saveHere")} onPress={onHere} />
      {Platform.OS !== "web" && !ctl.bgRunning && ctl.st.places.length > 0 && <Text style={[T.small, { marginTop: 8 }]}>{t("pl.bgNote")}</Text>}
    </Screen>
  );
}

/** Search the address, then move the map so the pin is on the right side of the street. */
function Pick({ ctl, onBack, onPick }: { ctl: Ctl; onBack: () => void; onPick: (lat: number, lng: number, address?: string) => void }) {
  const { t } = useT();
  const start = ctl.here?.fix ?? STOCKHOLM;
  const [center, setCenter] = useState({ lat: start.lat, lng: start.lng });
  const [now, setNow] = useState({ lat: start.lat, lng: start.lng });
  const [found, setFound] = useState<{ title: string; lat: number; lng: number } | null>(null);
  // Keep the searched address only while the pin is still on it (about 40 m).
  const typed = found && /\d/.test(found.title) && Math.abs(found.lat - now.lat) < 0.00036 && Math.abs(found.lng - now.lng) < 0.0007 ? found.title : undefined;
  return (
    <View style={{ flex: 1 }}>
      <TopBar title={t("pl.newTitle")} onBack={onBack} />
      <AddressSearch style={{ paddingHorizontal: 18, paddingBottom: 8 }} near={ctl.here?.fix} onFound={(lat, lng, a) => { setCenter({ lat, lng }); setNow({ lat, lng }); setFound(a ? { title: a.title, lat, lng } : null); }} />
      <View style={{ flex: 1 }}>
        <Map points={[]} center={center} onMove={setNow} />
        <CenterPin />
      </View>
      <View style={st.sheet}>
        <Text style={T.h3}>{t("pl.pickHint")}</Text>
        <Btn label={t("pl.next")} variant="yellow" onPress={() => onPick(now.lat, now.lng, typed)} />
      </View>
    </View>
  );
}

function RuleEditor({ rule, onChange, onRemove }: { rule: PlaceRule; onChange: (r: PlaceRule) => void; onRemove?: () => void }) {
  const { t, lang } = useT();
  const step = (k: "start" | "end", d: number) => {
    const v = Math.max(k === "start" ? 0 : 60, Math.min(k === "start" ? 1380 : 1440, rule[k] + d));
    const next = { ...rule, [k]: v };
    if (next.end <= next.start) {
      if (k === "start") next.end = next.start + 60;
      else next.start = next.end - 60;
    }
    onChange(next);
  };
  const Stepper = ({ k }: { k: "start" | "end" }) => (
    <View style={st.stepper}>
      <Pressable onPress={() => step(k, -60)} style={st.stepBtn} accessibilityRole="button" accessibilityLabel={lang === "sv" ? "-1 timme" : "-1 hour"}><Text style={st.stepTxt}>−</Text></Pressable>
      <Text style={{ fontSize: 17, fontWeight: "800", color: C.navy, minWidth: 50, textAlign: "center" }}>{hourText(rule[k] === 1440 ? 0 : rule[k])}</Text>
      <Pressable onPress={() => step(k, 60)} style={st.stepBtn} accessibilityRole="button" accessibilityLabel={lang === "sv" ? "+1 timme" : "+1 hour"}><Text style={st.stepTxt}>+</Text></Pressable>
    </View>
  );
  return (
    <View>
      <Text style={st.lbl}>{t("pl.day")}</Text>
      <View style={{ flexDirection: "row", gap: 4 }}>
        {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((d) => {
          const on = rule.days.includes(d);
          return (
            <Pressable key={d} onPress={() => onChange({ ...rule, days: on ? rule.days.filter((x) => x !== d) : [...rule.days, d].sort() })}
              style={[st.day, on && st.dayOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={{ fontWeight: "800", fontSize: 13, color: on ? "#fff" : C.navy }}>{dayShort(lang, d)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={st.lbl}>{t("pl.weeks")}</Text>
      <Segmented
        options={[{ id: "all", label: t("pl.wAll") }, { id: "even", label: t("pl.wEven") }, { id: "odd", label: t("pl.wOdd") }]}
        value={rule.weeks}
        onChange={(w) => onChange({ ...rule, weeks: w as PlaceRule["weeks"] })}
      />
      <Text style={st.lbl}>{t("pl.time")}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <Stepper k="start" /><Text style={T.mut}>{t("pl.to")}</Text><Stepper k="end" />
      </View>
      {onRemove && <LinkBtn label={t("pl.removeRule")} color={C.red} onPress={onRemove} />}
    </View>
  );
}

function Edit({ ctl, initial, isNew, onDone }: { ctl: Ctl; initial: Place; isNew: boolean; onDone: () => void }) {
  const { t, lang } = useT();
  const [p, setP] = useState<Place>(initial);
  const rules = p.rules ?? [];
  const valid = rules.filter((r) => r.days.length);
  const ban = useMemo(() => (valid.length ? nextPlaceBan(valid, Date.now()) : null), [valid]);
  const hoursKey: Record<number, Key> = { 24: "notif.h24", 12: "notif.h12", 2: "notif.h2" };
  const setRule = (i: number, r: PlaceRule | null) => setP({ ...p, rules: r ? rules.map((x, j) => (j === i ? r : x)) : rules.filter((_, j) => j !== i) });
  // A saved place keeps its changes however the user leaves (back arrow, Android
  // back, menu), like every other setting in the app. Only a new place needs "Spara".
  const done = useRef(false);
  const save = () => {
    const out = { ...p, name: p.name.trim() || p.address || t("pl.newTitle"), rules: valid };
    done.current = true;
    ctl.savePlace(out);
    return out;
  };
  const leave = useRef<() => void>(() => {});
  leave.current = () => {
    if (isNew || done.current || JSON.stringify(p) === JSON.stringify(initial)) return;
    save();
  };
  useEffect(() => () => leave.current(), []);
  return (
    <Screen top={<TopBar title={t("pl.editTitle")} onBack={onDone} />}>
      <Card>
        <Text style={st.lbl}>{t("pl.name")}</Text>
        <TextInput style={[inputStyle.input, { fontWeight: "800" }]} value={p.name} placeholderTextColor={PLACEHOLDER} placeholder={t("pl.namePh")} onChangeText={(name) => setP({ ...p, name })} autoFocus={isNew} />
        {!!p.address && <Text style={[T.mut, { marginTop: 6 }]}>{p.address}</Text>}
      </Card>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, justifyContent: "space-between" }}>
          <Text style={T.h3}>{t("pl.forbidden")}</Text>
          {p.fromCity && <Chip label={t("pl.fromCity")} tone="green" />}
        </View>
        <Text style={T.mut}>{p.fromCity ? t("pl.fromCitySub") : isNew ? t("pl.noCity") : t("pl.fromCitySub")}</Text>
        {rules.map((r, i) => (
          <View key={i} style={i > 0 ? { borderTopWidth: 1, borderTopColor: C.line, marginTop: 12 } : null}>
            <RuleEditor rule={r} onChange={(x) => setRule(i, x)} onRemove={rules.length > 1 ? () => setRule(i, null) : undefined} />
          </View>
        ))}
        <LinkBtn label={t("pl.addRule")} onPress={() => setP({ ...p, rules: [...rules, { ...EMPTY_RULE }] })} />
      </Card>
      {ban ? (
        <AnswerBox tone="no" label={t("pl.nextLabel")} big={banTimeText(lang, ban.start)} sub={`${ruleText(lang, ban.rule)}. ${t("pl.nextSub", { week: banWeek(ban.start) })}`} />
      ) : (
        <AnswerBox tone="warn" label={t("pl.nextLabel")} big={t("pl.pickDay")} sub={t("pl.pickDaySub")} />
      )}
      <Card style={{ marginTop: 12 }}>
        <Row first onPress={() => ctl.showTab("notif")}>
          <View style={{ flex: 1 }}>
            <Text style={T.b}>{t("pl.rem")}</Text>
            <Text style={T.mut}>{ctl.placeHours.length ? t("pl.remSub", { list: ctl.placeHours.map((h) => t(hoursKey[h])).join(", ").replace(/ innan| before/g, "") }) : t("pl.remOff")}</Text>
          </View>
          <Text style={T.mut}>›</Text>
        </Row>
        <Row>
          <View style={{ flex: 1 }}><Text style={T.b}>{t("pl.auto")}</Text></View>
          <Toggle value={p.auto} onChange={(auto) => { setP({ ...p, auto }); if (!isNew) ctl.setPlace(p.id, { auto }); }} label={t("pl.auto")} />
        </Row>
      </Card>
      <Btn label={t("pl.save")} variant="yellow" onPress={() => { save(); onDone(); }} />
      {ctl.carPlace.placeId !== p.id && valid.length > 0 && (
        <LinkBtn label={t("pl.setCar")} onPress={async () => { const out = save(); onDone(); await ctl.setCarAt(out.id, out); }} />
      )}
      {!isNew && <LinkBtn label={t("pl.delete")} color={C.red} onPress={() => { done.current = true; ctl.setPlace(p.id, null); onDone(); }} />}
    </Screen>
  );
}

/** "Står du på Hemma A eller Hemma B?" */
export function PlaceAsk({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  const [a, b] = (ctl.askPlaces ?? []).map((id) => ctl.st.places.find((p) => p.id === id));
  if (!a || !b) return null;
  return (
    <Sheet onClose={() => ctl.answerAsk(null)}>
      <Text style={[T.h1, { fontSize: 20 }]}>{t("pl.askTitle", { a: a.name, b: b.name })}</Text>
      <Text style={[T.mut, { marginTop: 4 }]}>{t("pl.askSub")}</Text>
      <Btn label={a.address ? `${a.name} · ${a.address}` : a.name} variant="yellow" onPress={() => ctl.answerAsk(a.id)} />
      <Btn label={b.address ? `${b.name} · ${b.address}` : b.name} variant="grey" onPress={() => ctl.answerAsk(b.id)} />
      <LinkBtn label={t("pl.askNone")} onPress={() => ctl.answerAsk(null)} />
    </Sheet>
  );
}

const st = themed(() => StyleSheet.create({
  lbl: { fontSize: 13, fontWeight: "700", color: C.mut, marginTop: 12, marginBottom: 6 },
  day: { flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 2, borderColor: C.border, alignItems: "center", justifyContent: "center", backgroundColor: C.field },
  dayOn: { backgroundColor: C.blueFill, borderColor: C.blueFill },
  stepper: { flexDirection: "row", alignItems: "center", borderWidth: 2, borderColor: C.border, borderRadius: 12, backgroundColor: C.field },
  stepBtn: { width: 36, height: 44, alignItems: "center", justifyContent: "center" },
  stepTxt: { fontSize: 22, fontWeight: "800", color: C.blue },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, paddingTop: 14 },
}));

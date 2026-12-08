import { Text, View } from "react-native";
import { addDays, dateKey, seasonalWarnings, signDayType, stockholmDate, type SeasonalWarning } from "../../../packages/core/src/index.ts";
import { reasonText } from "../i18n";
import { useT, type Lang, type T as TFn } from "../i18n";
import type { Ctl } from "../ctl";
import { StudVoiceRows } from "../ui/StudVoice";
import { C, Card, Chip, Row, Screen, T, Toggle, TopBar } from "../ui/kit";

export function warningText(w: SeasonalWarning, t: TFn, lang: Lang): { title: string; body: string; chip: string; tone: "red" | "yellow" | "blue" } {
  switch (w.kind) {
    case "studded_ban":
      return { title: t("season.studdedTitle"), body: t("season.studdedBody", { streets: w.streets.join(", ") }), chip: t("season.nowChip"), tone: "red" };
    case "date_parking": {
      const parity = w.tonightOddDate ? t("season.odd") : t("season.even");
      return { title: t("season.dateTitle"), body: t("season.dateBody", { parity }), chip: t("season.winterChip"), tone: "yellow" };
    }
    case "holiday_soon": {
      const name = lang === "sv" ? w.holidaySv : w.holidayEn;
      return {
        title: w.daysUntil === 0 ? t("season.holidayToday", { name }) : t("season.holidayTitle", { name, days: w.daysUntil }),
        body: t("season.holidayBody"),
        chip: t("season.soonChip"),
        tone: "blue",
      };
    }
  }
}

/** Kommande regler: the next seven days where the car is (or where you are), then seasonal warnings. */
export function Seasonal({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const today = stockholmDate(new Date());
  const list = seasonalWarnings(today, { studdedTyres: ctl.st.studded });
  const now = Date.now();
  const act = ctl.st.active;
  const a = act ? null : ctl.here?.check.assessment ?? null;
  const street = act?.street ?? ctl.here?.check.streetName ?? null;
  // Bans coming up: the car's deadline, or the next bans in the rules where you stand.
  const events: { at: number; text: string }[] = [];
  if (act?.deadlineAt && act.deadlineReason) events.push({ at: act.deadlineAt, text: reasonText(lang, act.deadlineReason) });
  for (const u of a?.upcoming ?? []) {
    if (u.rule.kind !== "service_day" && u.rule.kind !== "no_parking") continue;
    events.push({ at: now + u.minutesUntil * 60_000, text: u.rule.kind === "service_day" ? t("fact.cleaning") : t("fact.noParking") });
  }
  const hm = (ms: number) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
  const days = Array.from({ length: 7 }, (_, i) => {
    const c = addDays(today, i);
    const k = dateKey(c);
    const kind = signDayType(c);
    const evs = events.filter((e) => dateKey(stockholmDate(new Date(e.at))) === k);
    const d = new Date(c.y, c.m - 1, c.d, 12);
    const name = i === 0 ? t("up.today") : i === 1 ? t("up.tomorrow") : d.toLocaleDateString(lang === "sv" ? "sv-SE" : "en-GB", { weekday: "long", day: "numeric", month: "short" }).replace(/^./, (c) => c.toUpperCase());
    return { k, name, kind, evs };
  });
  return (
    <Screen top={<TopBar title={t("up.title")} onBack={() => ctl.go(null)} />}>
      <Text style={[T.mut, { marginBottom: 10 }]}>{street ? t(act ? "up.forCar" : "up.forHere", { street }) : t("up.noPlace")}</Text>
      <Card>
        {days.map((d, i) => (
          <Row key={d.k} first={i === 0}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: d.evs.length ? C.red : d.kind === "red" ? C.red : d.kind === "day_before_red" ? C.warnBar : C.border }} />
            <View style={{ flex: 1 }}>
              <Text style={T.b}>{d.name}</Text>
              {d.evs.map((e, j) => <Text key={j} style={[T.body, { color: C.red, fontWeight: "700" }]}>{t("up.event", { time: hm(e.at), what: e.text })}</Text>)}
              <Text style={T.mut}>{d.kind === "red" ? t("up.red") : d.kind === "day_before_red" ? t("up.beforeRed") : t("up.weekday")}</Text>
            </View>
          </Row>
        ))}
      </Card>
      {list.length > 0 && <Text style={[T.h3, { marginTop: 6, marginLeft: 4 }]}>{t("season.title")}</Text>}
      {list.map((w, i) => {
        const x = warningText(w, t, lang);
        return (
          <Card key={i} style={x.tone === "red" ? { borderWidth: 2, borderColor: C.red } : undefined}>
            <Chip label={x.chip} tone={x.tone} />
            <Text style={[T.h3, { marginTop: 8 }]}>{x.title}</Text>
            <Text style={T.mut}>{x.body}</Text>
          </Card>
        );
      })}
      <Card>
        <Row first>
          <View style={{ flex: 1 }}>
            <Text style={T.b}>{t("account.studded")}</Text>
            <Text style={T.mut}>{t("account.studdedSub")}</Text>
          </View>
          <Toggle value={ctl.st.studded} onChange={(v) => ctl.update({ studded: v })} label={t("account.studded")} />
        </Row>
        <StudVoiceRows ctl={ctl} />
      </Card>
    </Screen>
  );
}

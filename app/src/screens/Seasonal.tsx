import { Text, View } from "react-native";
import { seasonalWarnings, stockholmDate, type SeasonalWarning } from "../../../packages/core/src/index.ts";
import { useT, type Lang, type T as TFn } from "../i18n";
import type { Ctl } from "../ctl";
import { StudVoiceRows } from "../ui/StudVoice";
import { C, Card, Chip, Row, Screen, T, Toggle, TopBar } from "../ui/kit";
import { HelpButton } from "../ui/Help";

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

export function Seasonal({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const list = seasonalWarnings(stockholmDate(new Date()), { studdedTyres: ctl.st.studded });
  return (
    <Screen top={<TopBar title={t("season.title")} onBack={() => ctl.go(null)} right={<HelpButton topic="season" />} />}>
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

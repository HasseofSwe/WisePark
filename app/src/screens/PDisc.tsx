import { useState } from "react";
import { Text, View } from "react-native";
import { clock, pDisc } from "../../../packages/core/src/index.ts";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { Btn, C, Card, Screen, Segmented, T, TopBar } from "../ui/kit";
import { HelpButton } from "../ui/Help";

const OPTIONS = [30, 60, 120, 180, 240];

export function PDisc({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const [max, setMax] = useState(120);
  const d = new Date();
  const arrival = d.getHours() * 60 + d.getMinutes();
  const r = pDisc(arrival, max);
  const label = (m: number) => (m < 60 ? `${m} min` : t("pdisc.hours", { h: m / 60 }));
  const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

  return (
    <Screen top={<TopBar title={t("pdisc.title")} onBack={() => ctl.go(null)} right={<HelpButton topic="pdisc" />} />}>
      <Card>
        <Text style={T.h3}>{t("pdisc.max")}</Text>
        <Segmented options={OPTIONS.map((m) => ({ id: String(m), label: label(m) }))} value={String(max)} onChange={(v) => setMax(Number(v))} />
      </Card>
      <Card style={{ backgroundColor: C.blue, alignItems: "center" }}>
        <View style={{ flexDirection: "row", gap: 18, alignItems: "flex-end", marginVertical: 8 }}>
          <View style={{ alignItems: "center" }}>
            <Text style={{ color: "#fff", opacity: 0.75, fontSize: 13 }}>{t("pdisc.arrival")}</Text>
            <Text style={{ color: "#fff", fontSize: 30, fontWeight: "900" }}>{clock(arrival)}</Text>
          </View>
          <Text style={{ color: "#fff", opacity: 0.5, fontSize: 30 }}>→</Text>
          <View style={{ alignItems: "center" }}>
            <Text style={{ color: "#fff", opacity: 0.75, fontSize: 13 }}>{t("pdisc.setTo")}</Text>
            <Text style={{ color: C.yellow, fontSize: 30, fontWeight: "900" }}>{clock(r.setTo)}</Text>
          </View>
        </View>
        <Text style={{ color: "#fff", opacity: 0.85, fontSize: 14, textAlign: "center" }}>{t("pdisc.rounded")}</Text>
      </Card>
      <Card style={{ alignItems: "center" }}>
        <Text style={T.mut}>{t("pdisc.leaveBy")}</Text>
        <Text style={T.big}>{clock(r.leaveBy)}</Text>
        <Text style={T.mut}>{t("pdisc.remindAt", { time: clock(r.remindAt) })}</Text>
      </Card>
      <Card>
        <Text style={T.mut}>{t("pdisc.note")}</Text>
      </Card>
      <Btn label={t("pdisc.start")} variant="yellow" onPress={() => ctl.startPDisc(midnight + r.leaveBy * 60_000, midnight + r.remindAt * 60_000)} />
      {lang && null}
    </Screen>
  );
}

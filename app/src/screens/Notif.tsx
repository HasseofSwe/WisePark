import { Text, View } from "react-native";
import { useT, type Key } from "../i18n";
import type { Ctl } from "../ctl";
import { Card, Row, Screen, Segmented, T, Toggle, TopBar } from "../ui/kit";

const ROWS: ["parked" | "soon" | "move" | "departure" | "pdisc" | "seasonal", Key, Key][] = [
  ["parked", "notif.parked", "notif.parkedSub"],
  ["soon", "notif.soon", "notif.soonSub"],
  ["move", "notif.move", "notif.moveSub"],
  ["departure", "notif.departure", "notif.departureSub"],
  ["pdisc", "notif.pdisc", "notif.pdiscSub"],
  ["seasonal", "notif.seasonal", "notif.seasonalSub"],
];

/** Which notifications the user wants. All on by default. */
export function Notif({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  const n = ctl.st.notif;
  return (
    <Screen top={<TopBar title={t("notif.title")} onBack={() => ctl.showTab("home")} />}>
      <Card>
        {ROWS.map(([key, title, sub], i) => (
          <View key={key}>
            <Row first={i === 0}>
              <View style={{ flex: 1 }}>
                <Text style={T.b}>{t(title)}</Text>
                <Text style={T.mut}>{t(sub)}</Text>
              </View>
              <Toggle value={n[key]} onChange={(v) => ctl.update({ notif: { ...n, [key]: v } })} label={t(title)} />
            </Row>
            {key === "soon" && n.soon && (
              <View style={{ paddingBottom: 10, gap: 6 }}>
                <Text style={T.small}>{t("notif.soonBefore")}</Text>
                <Segmented
                  options={[5, 15, 30].map((m) => ({ id: String(m), label: `${m} min` }))}
                  value={String(n.soonMinutes)}
                  onChange={(v) => ctl.update({ notif: { ...n, soonMinutes: Number(v) as 5 | 15 | 30 } })}
                />
              </View>
            )}
          </View>
        ))}
      </Card>
    </Screen>
  );
}

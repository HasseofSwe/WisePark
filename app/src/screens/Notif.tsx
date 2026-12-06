import { Text, View } from "react-native";
import { useT, type Key } from "../i18n";
import type { Ctl } from "../ctl";
import { StudVoiceRows } from "../ui/StudVoice";
import { NotifOffCard } from "../ui/Permission";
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
      <NotifOffCard />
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
      <Card>
        <Text style={T.h3}>{t("notif.places")}</Text>
        <Text style={T.mut}>{t("notif.placesSub")}</Text>
        {(["place24", "place12", "place2"] as const).map((key) => {
          const label = t(key === "place24" ? "notif.h24" : key === "place12" ? "notif.h12" : "notif.h2");
          return (
            <Row key={key}>
              <View style={{ flex: 1 }}><Text style={T.b}>{label}</Text></View>
              <Toggle value={n[key]} onChange={(v) => ctl.update({ notif: { ...n, [key]: v } })} label={label} />
            </Row>
          );
        })}
      </Card>
      {ctl.st.cars.some((c) => c.boende != null) && (
        <Card>
          <Text style={T.h3}>{t("boende.title")}</Text>
          <Text style={T.mut}>{t("boende.remSub")}</Text>
          {(["boende3", "boende1", "boende0"] as const).map((key) => {
            const label = t(key === "boende3" ? "boende.d3" : key === "boende1" ? "boende.d1" : "boende.d0");
            return (
              <Row key={key}>
                <View style={{ flex: 1 }}><Text style={T.b}>{label}</Text></View>
                <Toggle value={n[key]} onChange={(v) => ctl.update({ notif: { ...n, [key]: v } })} label={label} />
              </Row>
            );
          })}
        </Card>
      )}
      {ctl.st.studded && (
        <Card>
          <StudVoiceRows ctl={ctl} first />
        </Card>
      )}
    </Screen>
  );
}

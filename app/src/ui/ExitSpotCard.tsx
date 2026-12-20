/** "Bilen stod här": the spot saved when the "you left the car" notice fired. */
import { Text } from "react-native";
import { openDirections } from "../about";
import type { Ctl } from "../ctl";
import { useT } from "../i18n";
import { recentExit } from "../store";
import { Btn, Card, LinkBtn, T } from "./kit";

export function ExitSpotCard({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  const e = recentExit(ctl.st);
  if (!e) return null;
  const time = new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <Card>
      <Text style={T.h3}>{t("exit.title")}</Text>
      <Text style={T.mut}>{t("exit.body", { time, street: e.street || t("exit.here") })}</Text>
      <Btn label={t("exit.parkHere")} variant="yellow" onPress={() => { ctl.showTab("home"); ctl.setManualPlace(e.lat, e.lng); }} disabled={ctl.busy} />
      <LinkBtn label={t("active.findCar")} onPress={() => openDirections(e.lat, e.lng)} />
      <LinkBtn label={t("exit.forget")} onPress={() => ctl.update({ lastExit: null })} />
    </Card>
  );
}

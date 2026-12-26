/** Notis -> EN skärm: exakt plats (karta + adress), Kopiera adress, Betala i <app>. */
import { Text } from "react-native";
import * as Clipboard from "expo-clipboard";
import { getOperator } from "../../../packages/core/src/index.ts";
import type { Ctl } from "../ctl";
import { useT } from "../i18n";
import { recentExit } from "../store";
import { clearAutoParked } from "../drive-watch";
import { openDirections } from "../about";
import { openOperatorApp } from "../operator-link";
import { Btn, Card, LinkBtn, Screen, T, TopBar } from "./kit";
import { Map } from "./Map";
import { OperatorPicker } from "./PayApp";
import { useState } from "react";

export function ExitScreen({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  const a = ctl.st.active;
  const e = a ? { lat: a.parkedAt.lat, lng: a.parkedAt.lng, street: a.street } : recentExit(ctl.st);
  const op = getOperator(ctl.st.operatorId);
  const [changing, setChanging] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!e) return null;
  return (
    <Screen top={<TopBar title={t("tabs.parking")} />}>
      <Map points={[{ lat: e.lat, lng: e.lng, kind: "car" as const }]} center={{ lat: e.lat, lng: e.lng }} height={260} />
      <Card style={{ marginTop: 12 }}>
        <Text style={T.b}>{a ? t("exit.stands") : t("exit.title")}</Text>
        <Text style={[T.h1, { marginTop: 2 }]}>{e.street || t("exit.here")}</Text>
        <Btn label={t("active.findCar")} variant="primary" onPress={() => openDirections(e.lat, e.lng)} />
        <Btn label={copied ? t("exit.copied") : t("exit.copy")} variant="outline" onPress={async () => { await Clipboard.setStringAsync(e.street || ""); setCopied(true); }} />
        {op && !changing
          ? <Btn label={t("exit.pay", { app: op.name })} variant="yellow" onPress={() => openOperatorApp(op, null)} />
          : <><Text style={T.b}>{t("exit.pickApp")}</Text><OperatorPicker ctl={ctl} onPick={() => setChanging(false)} /></>}
        {op && !changing && <LinkBtn label={t("exit.changeApp")} onPress={() => setChanging(true)} />}
        <LinkBtn label={a ? t("exit.stopped") : t("exit.forget")} onPress={() => { if (a) ctl.stop(); else { clearAutoParked(); ctl.update({ lastExit: null }); } }} />
      </Card>
    </Screen>
  );
}

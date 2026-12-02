import { Text } from "react-native";
import { useT, type Key } from "../i18n";
import type { Ctl } from "../ctl";
import { C, Card, Chip, Screen, T, TopBar } from "../ui/kit";

const ITEMS: [Key, Key][] = [
  ["later.readTitle", "later.readBody"],
  ["later.payTitle", "later.payBody"],
  ["later.btTitle", "later.btBody"],
  ["later.guardTitle", "later.guardBody"],
  ["later.appealTitle", "later.appealBody"],
  ["later.residentTitle", "later.residentBody"],
  ["later.loginTitle", "later.loginBody"],
];

export function Later({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  return (
    <Screen top={<TopBar title={t("later.title")} onBack={() => ctl.go(null)} />}>
      <Text style={[T.mut, { marginBottom: 10 }]}>{t("later.sub")}</Text>
      {ITEMS.map(([title, body], i) => (
        <Card key={title} style={i === 0 ? { backgroundColor: C.navy } : undefined}>
          <Chip label={t("later.title")} tone="yellow" />
          <Text style={[T.h3, { marginTop: 8 }, i === 0 && { color: "#fff" }]}>{t(title)}</Text>
          <Text style={[T.mut, i === 0 && { color: "#fff", opacity: 0.85 }]}>{t(body)}</Text>
        </Card>
      ))}
    </Screen>
  );
}

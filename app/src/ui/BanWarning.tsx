import { Text, View } from "react-native";
import { useT } from "../i18n";
import { C, T } from "./kit";

/** Shown under every "du får stå här" answer: the city data has no prohibition signs, and the user may stand at the wrong sign. */
export function BanWarning({ style }: { style?: object }) {
  const { t } = useT();
  return (
    <View accessibilityRole="alert" style={[{ flexDirection: "row", gap: 10, alignItems: "flex-start", marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: C.yellowSoft }, style]}>
      <Text style={{ fontSize: 18 }}>⚠️</Text>
      <Text style={[T.small, { flex: 1, color: C.navy }]}>
        <Text style={{ fontWeight: "800" }}>{t("warn.banTitle")} </Text>
        {t("warn.banBody")}
      </Text>
    </View>
  );
}

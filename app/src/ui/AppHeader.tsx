import { Pressable, View } from "react-native";
import type { Ctl } from "../ctl";
import { useT } from "../i18n";
import { C, Icon, isDark } from "./kit";
import { Logo } from "./Logo";

/** Logga till vänster och rund profilknapp till höger: överst på de fyra flikarna. */
export function AppHeader({ ctl, style }: { ctl: Ctl; style?: object }) {
  const { t } = useT();
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingTop: 10, paddingBottom: 8, backgroundColor: C.bg }, style]}>
      <Logo height={26} dark={isDark()} />
      <Pressable onPress={() => ctl.showTab("account")} accessibilityRole="button" accessibilityLabel={t("tabs.profile")} testID="profile-btn" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" }}>
        <Icon name="user" color={C.navy} size={22} />
      </Pressable>
    </View>
  );
}

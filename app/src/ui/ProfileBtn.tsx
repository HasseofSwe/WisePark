import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { RoundBtn } from "./kit";

/** The round profile button, top right on every tab. */
export function ProfileBtn({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  return <RoundBtn icon="user" label={t("tabs.profile")} onPress={() => ctl.showTab("account")} />;
}

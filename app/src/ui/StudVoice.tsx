import { Platform, Text, View } from "react-native";
import { inStuddedSeason, stockholmDate, STUDDED_BAN_LINES } from "../../../packages/core/src/index.ts";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { sayStudWarning } from "../stud-voice";
import { LinkBtn, Row, T, Toggle } from "./kit";

/** "Röstvarning när jag kör" row, shown under "Jag har dubbdäck". */
export function StudVoiceRows({ ctl, first }: { ctl: Ctl; first?: boolean }) {
  const { t, lang } = useT();
  if (!ctl.st.studded) return null;
  const season = inStuddedSeason(stockholmDate(new Date()));
  return (
    <>
      <Row first={first}>
        <View style={{ flex: 1 }}>
          <Text style={T.b}>{t("stud.voice")}</Text>
          <Text style={T.mut}>{t("stud.voiceSub")}</Text>
        </View>
        <Toggle value={ctl.st.studVoice} onChange={(v) => ctl.update({ studVoice: v })} label={t("stud.voice")} />
      </Row>
      {ctl.st.studVoice && (
        <View style={{ paddingBottom: 6 }}>
          <Text style={T.small}>{t("stud.streets", { streets: STUDDED_BAN_LINES.map((s) => s.name).join(", ") })}{season ? "" : ` ${t("stud.offSeason")}`}</Text>
          {Platform.OS !== "web" && !ctl.bgRunning && <Text style={[T.small, { marginTop: 4 }]}>{t("stud.bgNote")}</Text>}
          <LinkBtn label={`▶ ${t("stud.test")}`} onPress={() => sayStudWarning(STUDDED_BAN_LINES[0].name, lang)} />
        </View>
      )}
    </>
  );
}

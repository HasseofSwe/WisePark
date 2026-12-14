/** Switch for the "kliver ur bilen / börjar åka" notifications (Android only). */
import { useState } from "react";
import { Text, View } from "react-native";
import { TEST_TOOLS } from "../api";
import { clearDriveLog, disableDriveWatch, driveLog, driveWatchAvailable, enableDriveWatch } from "../drive-watch";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { Card, LinkBtn, T, Toggle } from "./kit";

export function DriveCard({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  const [denied, setDenied] = useState(false);
  const [log, setLog] = useState<string[] | null>(null);
  if (!driveWatchAvailable()) return null;
  const on = ctl.st.detectParking;
  const change = async (v: boolean) => {
    setDenied(false);
    if (v) {
      const ok = await enableDriveWatch();
      if (!ok) return setDenied(true);
      ctl.update({ detectParking: true });
    } else {
      disableDriveWatch();
      ctl.update({ detectParking: false });
    }
  };
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={T.b}>{t("drive.title")}</Text>
          <Text style={T.mut}>{t("drive.sub")}</Text>
        </View>
        <Toggle value={on} onChange={change} label={t("drive.title")} />
      </View>
      {denied && <Text style={[T.small, { marginTop: 8 }]}>{t("drive.denied")}</Text>}
      {TEST_TOOLS && (
        <>
          <LinkBtn label={t("drive.log")} onPress={() => setLog(log ? null : driveLog())} />
          {log && (
            <>
              {log.length === 0 ? <Text style={T.small}>–</Text> : log.slice(-25).reverse().map((l, i) => <Text key={i} style={T.small}>{l}</Text>)}
              <LinkBtn label="Rensa" onPress={() => { clearDriveLog(); setLog([]); }} />
            </>
          )}
        </>
      )}
    </Card>
  );
}

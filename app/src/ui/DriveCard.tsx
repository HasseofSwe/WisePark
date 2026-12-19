/** Switch for the "kliver ur bilen / börjar åka" notifications (Android only). */
import { useState } from "react";
import { Linking, Platform, Text, View } from "react-native";
import * as Notifications from "expo-notifications";
import { clearDriveLog, disableDriveWatch, driveLog, driveWatchAvailable, enableDriveWatch } from "../drive-watch";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { Btn, C, Card, LinkBtn, T, Toggle } from "./kit";

/** Opens Android's battery-optimisation list so the user can set WisePark to "Unrestricted". */
export function openBatterySettings() {
  if (Platform.OS !== "android") return;
  Linking.sendIntent("android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS").catch(() => Linking.openSettings().catch(() => {}));
}

/** Big prompt on the map while the "you left the car" reminder is off: the app's main function. */
export function DriveBanner({ ctl }: { ctl: Ctl }) {
  const { t } = useT();
  const [denied, setDenied] = useState(false);
  if (!driveWatchAvailable() || ctl.st.detectParking) return null;
  return (
    <Card style={{ position: "absolute", top: 64, left: 14, right: 14, zIndex: 20, borderWidth: 2, borderColor: C.yellow }}>
      <Text style={T.h3}>{t("drive.bannerTitle")}</Text>
      <Text style={T.mut}>{t("drive.bannerBody")}</Text>
      <Btn
        label={t("drive.bannerBtn")}
        variant="yellow"
        onPress={async () => {
          setDenied(false);
          if (await enableDriveWatch()) ctl.update({ detectParking: true });
          else setDenied(true);
        }}
      />
      {denied && <Text style={T.small}>{t("drive.denied")}</Text>}
    </Card>
  );
}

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
      {on && <LinkBtn label={t("drive.battery")} onPress={openBatterySettings} />}
      {on && (
        <LinkBtn
          label={t("drive.test")}
          onPress={() => Notifications.scheduleNotificationAsync({ content: { title: t("drive.parkTitle"), body: t("drive.parkBody") }, trigger: null }).catch(() => {})}
        />
      )}
      {(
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

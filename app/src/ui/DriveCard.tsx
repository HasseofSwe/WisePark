/** Switch for the "kliver ur bilen / börjar åka" notifications (Android only). */
import { useState } from "react";
import { Linking, Platform, Text, View } from "react-native";
import * as Notifications from "expo-notifications";
import { ensureBackgroundLocation, hasBackgroundLocation, btCar, btDevices, setBtCar, type BtDevice, clearDriveLog, disableDriveWatch, driveLog, driveWatchAvailable, enableDriveWatch } from "../drive-watch";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { Btn, C, Card, Chip, LinkBtn, T, Toggle } from "./kit";
import { SectionLabel } from "./ProfileKit";

/** Opens Android's battery-optimisation list so the user can set WisePark to "Unrestricted". */
export function openBatterySettings() {
  if (Platform.OS !== "android") return;
  Linking.sendIntent("android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS").catch(() => Linking.openSettings().catch(() => {}));
}

/** Big prompt on the map while the "you left the car" reminder is off: the app's main function. */
export function DriveBanner({ ctl, flow }: { ctl: Ctl; flow?: boolean }) {
  const { t } = useT();
  const [denied, setDenied] = useState(false);
  if (!driveWatchAvailable() || ctl.st.detectParking) return null;
  return (
    <Card style={{ ...(flow ? { marginTop: 6, marginHorizontal: 2 } : { position: "absolute", top: 144, left: 14, right: 14 }), zIndex: 20, borderWidth: 2, borderColor: C.yellow }}>
      <Text style={T.h3}>{t("drive.bannerTitle")}</Text>
      <Text style={T.mut}>{t("drive.bannerBody")}</Text>
      <Btn
        label={t("drive.bannerBtn")}
        variant="yellow"
        onPress={async () => {
          setDenied(false);
          if (await enableDriveWatch()) { ctl.update({ detectParking: true }); await ensureBackgroundLocation(); }
          else setDenied(true);
        }}
      />
      {denied && <Text style={T.small}>{t("drive.denied")}</Text>}
    </Card>
  );
}

export function DriveCard({ ctl, dev = false }: { ctl: Ctl; dev?: boolean }) {
  const { t } = useT();
  const [denied, setDenied] = useState(false);
  const [log, setLog] = useState<string[] | null>(null);
  const [car, setCar] = useState<string | null>(() => btCar());
  const [list, setList] = useState<BtDevice[] | null>(null);
  const [btDenied, setBtDenied] = useState(false);
  const [help, setHelp] = useState(false);
  if (!driveWatchAvailable()) return null;
  const on = ctl.st.detectParking;
  const change = async (v: boolean) => {
    setDenied(false);
    if (v) {
      const ok = await enableDriveWatch();
      if (!ok) return setDenied(true);
      ctl.update({ detectParking: true });
      await ensureBackgroundLocation();
    } else {
      disableDriveWatch();
      ctl.update({ detectParking: false });
    }
  };
  const pickCar = async () => { setBtDenied(false); const d = await btDevices(); if (d === null) setBtDenied(true); setList(d); };
  return (
    <>
      <SectionLabel>{t("notif.secAuto")}</SectionLabel>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={T.b}>{t("notif.autoOn")}</Text>
            <Text style={T.mut}>{t("notif.autoOnSub")}</Text>
          </View>
          <Toggle value={on} onChange={change} label={t("notif.autoOn")} />
        </View>
        <Text style={[T.mut, { marginTop: 10 }]}>{t("notif.whenPark")}</Text>
        <Text style={T.mut}>{t("notif.whenDrive")}</Text>
        {denied && <Text style={[T.small, { marginTop: 8 }]}>{t("drive.denied")}</Text>}
      </Card>
      {on && (
        <>
          <SectionLabel>{t("notif.secDetect")}</SectionLabel>
          <Card>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={T.b}>{t("drive.btTitle").replace(/ \(.*\)$/, "")}</Text>
              <Chip label={t("notif.btRec")} tone="green" />
            </View>
            <Text style={T.mut}>{t("drive.btSub")}</Text>
            <Text style={[T.small, { marginTop: 8 }]}>{t("notif.btWarn")}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", marginTop: 10, gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={T.b}>{t("notif.myCar")}</Text>
                <Text style={T.mut}>{car ?? t("notif.noCar")}</Text>
              </View>
              <LinkBtn label={car ? t("notif.change") : t("notif.pickCar")} onPress={pickCar} />
            </View>
            {btDenied && <Text style={T.small}>{t("drive.btDenied")}</Text>}
            {list && (list.length === 0 ? <Text style={T.small}>{t("drive.btNone")}</Text> : list.map((d) => (
              <LinkBtn key={d.address} label={d.name} onPress={() => { setBtCar(d); setCar(d.name); setList(null); }} />
            )))}
            {car && <LinkBtn label={t("drive.btClear")} onPress={() => { setBtCar(null); setCar(null); }} />}
          </Card>
        </>
      )}
      {on && (
        <>
          <SectionLabel>{t("notif.secWorks")}</SectionLabel>
          <Card>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={T.b}>{t("notif.permLoc")}</Text>
                <Text style={T.mut}>{t("notif.permLocSub")}</Text>
              </View>
              {hasBackgroundLocation() ? <Chip label={t("notif.on")} tone="green" /> : <Chip label={t("notif.missing")} tone="yellow" />}
            </View>
            {!hasBackgroundLocation() && (
              <LinkBtn label={t("drive.bgAllow")} onPress={() => { ensureBackgroundLocation().then((ok) => { if (!ok) Linking.openSettings().catch(() => {}); }); }} />
            )}
            <View style={{ marginTop: 10 }}>
              <Text style={T.b}>{t("notif.permBat")}</Text>
              <Text style={T.mut}>{t("notif.permBatSub")}</Text>
              <LinkBtn label={t("drive.battery")} onPress={openBatterySettings} />
            </View>
            <LinkBtn label={t("notif.howTo")} onPress={() => setHelp(!help)} />
            {help && (
              <View style={{ gap: 6 }}>
                <Text style={T.b}>{t("notif.helpTitle")}</Text>
                <Text style={T.mut}>1. {t("notif.helpLoc")}</Text>
                <Text style={T.mut}>2. {t("notif.helpNotif")}</Text>
                <Text style={T.mut}>3. {t("notif.helpBat")}</Text>
                <LinkBtn label={t("notif.openSettings")} onPress={() => Linking.openSettings().catch(() => {})} />
              </View>
            )}
          </Card>
        </>
      )}
      {(on || dev) && (
        <>
          <SectionLabel>{t("notif.secLog")}</SectionLabel>
          <Card>
            {dev && (
              <LinkBtn
                label={t("drive.test")}
                onPress={() => Notifications.scheduleNotificationAsync({ content: { title: t("drive.parkTitle"), body: t("drive.parkBody") }, trigger: null }).catch(() => {})}
              />
            )}
            <LinkBtn label={t("drive.log")} onPress={() => setLog(log ? null : driveLog())} />
            {log && (
              <>
                {log.length === 0 ? <Text style={T.small}>{t("notif.logEmpty")}</Text> : log.slice(-25).reverse().map((l, i) => <Text key={i} style={T.small}>{l}</Text>)}
                <LinkBtn label="Rensa" onPress={() => { clearDriveLog(); setLog([]); }} />
              </>
            )}
          </Card>
        </>
      )}
    </>
  );
}

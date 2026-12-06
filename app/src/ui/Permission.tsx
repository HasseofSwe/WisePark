/** Shown when notifications are turned off for WisePark in the phone's settings. */
import { useCallback, useEffect, useState } from "react";
import { AppState, Platform, Text } from "react-native";
import * as Notifications from "expo-notifications";
import { openAppSettings } from "../about";
import { ensureNotificationPermission } from "../reminders";
import { useT } from "../i18n";
import { Btn, C, Card, T } from "./kit";

/** "on" | "off" (we may ask) | "blocked" (only the phone's settings can turn it on). Web: always "on". */
export function useNotifPermission(): ["on" | "off" | "blocked" | "unknown", () => Promise<void>] {
  const [state, setState] = useState<"on" | "off" | "blocked" | "unknown">(Platform.OS === "web" ? "on" : "unknown");
  const check = useCallback(async () => {
    if (Platform.OS === "web") return;
    const p = await Notifications.getPermissionsAsync().catch(() => null);
    if (!p) return;
    setState(p.granted ? "on" : p.canAskAgain ? "off" : "blocked");
  }, []);
  useEffect(() => {
    check();
    const sub = AppState.addEventListener("change", (x) => { if (x === "active") check(); });
    return () => sub.remove();
  }, [check]);
  const fix = useCallback(async () => {
    if (state === "blocked") return openAppSettings();
    await ensureNotificationPermission();
    await check();
  }, [state, check]);
  return [state, fix];
}

export function NotifOffCard() {
  const { t } = useT();
  const [state, fix] = useNotifPermission();
  if (state === "on" || state === "unknown") return null;
  return (
    <Card style={{ borderWidth: 2, borderColor: C.red }}>
      <Text style={T.h3}>{t("perm.notifOffTitle")}</Text>
      <Text style={T.mut}>{t("perm.notifOffBody")}</Text>
      <Btn label={state === "blocked" ? t("perm.openSettings") : t("perm.turnOn")} onPress={fix} />
    </Card>
  );
}

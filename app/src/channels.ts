import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { CHANNEL_ONGOING, CHANNEL_REMINDERS, ensureChannelsWith, ensurePermissionWith, type NotifApi } from "../../packages/core/src/notif-channels.ts";

export { CHANNEL_ONGOING, CHANNEL_REMINDERS };

const api: NotifApi = {
  os: Platform.OS,
  setChannel: (id, o) => Notifications.setNotificationChannelAsync(id, {
    name: o.name,
    importance: o.importance === "high" ? Notifications.AndroidImportance.HIGH : Notifications.AndroidImportance.LOW,
    ...(o.vibrate ? { vibrationPattern: [0, 250, 250, 250], enableVibrate: true } : { sound: null, vibrationPattern: null, showBadge: false }),
  }),
  getPermissions: () => Notifications.getPermissionsAsync(),
  requestPermissions: () => Notifications.requestPermissionsAsync(),
};

export const ensureChannels = (lang: "sv" | "en" = "sv") => ensureChannelsWith(api, lang);
export const ensurePermission = () => ensurePermissionWith(api);

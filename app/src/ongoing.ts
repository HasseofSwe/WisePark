/**
 * Android: the parking stays in the notification bar while it lasts
 * ("Parkerad på Kungsholmsgatan · Flytta senast 14:30"). When background
 * location runs, its notification shows this text instead (see background.ts),
 * so this one is only posted when that service is not running.
 */
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { CHANNEL_ONGOING } from "./channels";

const ID = "wp-ongoing";
const CHANNEL = CHANNEL_ONGOING;
let channelReady = false;

export async function showOngoing(title: string, body: string): Promise<void> {
  if (Platform.OS !== "android") return;
  const perm = await Notifications.getPermissionsAsync().catch(() => null);
  if (!perm?.granted) return;
  if (!channelReady) {
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: title.startsWith("Parked") ? "Ongoing parking" : "Pågående parkering", importance: Notifications.AndroidImportance.LOW, sound: null, vibrationPattern: null, showBadge: false }).catch(() => {});
    channelReady = true;
  }
  await Notifications.scheduleNotificationAsync({
    identifier: ID,
    content: { title, body, sticky: true, autoDismiss: false, data: { kind: "ongoing" }, color: "#0a4ea2" },
    trigger: { channelId: CHANNEL },
  }).catch(() => {});
}

export async function hideOngoing(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.dismissNotificationAsync(ID).catch(() => {});
}

import * as Notifications from "expo-notifications";
import { reminderPlan, type Assessment } from "../../packages/core/src/index.ts";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function ensureNotificationPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Native: local notifications, work offline. Returns ids to cancel later. */
export async function scheduleReminders(a: Assessment, street: string, _sessionId: string): Promise<string[]> {
  const ids: string[] = [];
  for (const r of reminderPlan(a, street)) {
    ids.push(
      await Notifications.scheduleNotificationAsync({
        content: { title: r.title, body: r.body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: r.inMinutes * 60 },
      }),
    );
  }
  return ids;
}

export async function cancelReminders(ids: string[], _sessionId: string) {
  await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
}

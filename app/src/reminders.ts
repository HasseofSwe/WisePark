import * as Notifications from "expo-notifications";
import type { Assessment } from "../../packages/core/src/index.ts";
import { formatDuration } from "../../packages/core/src/index.ts";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function ensureNotificationPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  return (await Notifications.requestPermissionsAsync()).granted;
}

const WARN_BEFORE_MIN = 15;

/** Local reminders: works offline and without a push server. Returns scheduled ids. */
export async function scheduleReminders(a: Assessment, street: string): Promise<string[]> {
  const ids: string[] = [];
  if (a.minutesUntilDeadline !== null) {
    const fireIn = Math.max(1, a.minutesUntilDeadline - WARN_BEFORE_MIN);
    ids.push(
      await Notifications.scheduleNotificationAsync({
        content: {
          title: "Flytta bilen snart",
          body: `${a.deadlineReason ?? "Tiden går ut"} om ${formatDuration(Math.min(WARN_BEFORE_MIN, a.minutesUntilDeadline))} på ${street}.`,
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: fireIn * 60 },
      }),
    );
  }
  const paidStarts = a.upcoming.find((u) => u.rule.kind === "paid");
  if (!a.paidNow && paidStarts && paidStarts.minutesUntil > 0) {
    ids.push(
      await Notifications.scheduleNotificationAsync({
        content: { title: "Avgift börjar gälla", body: `Parkeringen på ${street} blir avgiftsbelagd om ${WARN_BEFORE_MIN} min.` },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: Math.max(60, (paidStarts.minutesUntil - WARN_BEFORE_MIN) * 60) },
      }),
    );
  }
  return ids;
}

export async function cancelReminders(ids: string[]) {
  await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
}

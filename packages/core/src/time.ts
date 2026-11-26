import type { LocalTime, Weekday } from "./rules.ts";

const DAY: Record<string, Weekday> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** Wall-clock time in Stockholm for rule evaluation. */
export function stockholmLocalTime(at: Date): LocalTime {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Stockholm",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { weekday: DAY[get("weekday")] ?? 1, minute: Number(get("hour")) * 60 + Number(get("minute")) };
}

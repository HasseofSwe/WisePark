import { describe, expect, it } from "vitest";
import { assess, type Rule } from "../src/rules.ts";
import { reminderPlan } from "../src/reminders.ts";

const rules: Rule[] = [
  { kind: "paid", zoneCode: "Taxa 3", pricePerHourSek: 26, window: { days: [1, 2, 3, 4, 5], start: 420, end: 1140 } },
  { kind: "service_day", window: { days: [3], start: 0, end: 360 } },
];

describe("reminderPlan", () => {
  it("warns 15 min before service day and before paid hours", () => {
    const plan = reminderPlan(assess(rules, { weekday: 2, minute: 22 * 60 }), "Hornsgatan");
    expect(plan.find((p) => p.kind === "service_day")?.inMinutes).toBe(105);
    expect(plan.find((p) => p.kind === "paid_starts")?.inMinutes).toBe(9 * 60 - 15);
  });
});

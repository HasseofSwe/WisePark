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

import { eveningBefore } from "../src/reminders.ts";
import { stockholmEpoch } from "../src/place-rules.ts";

describe("eveningBefore", () => {
  const tue = { y: 2026, m: 12, d: 8 }, wed = { y: 2026, m: 12, d: 9 };
  it("reminds 20:00 the evening before a ban at 00:00", () => {
    const deadline = stockholmEpoch(wed, 0);
    expect(eveningBefore(deadline, stockholmEpoch(tue, 14 * 60))).toBe(stockholmEpoch(tue, 20 * 60));
  });
  it("same evening for a ban at 23:00", () => {
    expect(eveningBefore(stockholmEpoch(tue, 23 * 60), stockholmEpoch(tue, 10 * 60))).toBe(stockholmEpoch(tue, 20 * 60));
  });
  it("nothing for a daytime ban", () => {
    expect(eveningBefore(stockholmEpoch(wed, 9 * 60), stockholmEpoch(tue, 10 * 60))).toBeNull();
  });
  it("nothing when the evening has already passed", () => {
    expect(eveningBefore(stockholmEpoch(wed, 0), stockholmEpoch(tue, 21 * 60))).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { assess, estimateCost, type Rule } from "../src/rules.ts";

const h = (x: number) => x * 60;
const weekdays = [1, 2, 3, 4, 5] as const;

const street: Rule[] = [
  { kind: "paid", zoneCode: "Taxa 3", pricePerHourSek: 26, window: { days: [...weekdays], start: h(7), end: h(19) } },
  { kind: "service_day", window: { days: [3], start: h(0), end: h(6) }, note: "Gatusopning ons 00–06" },
  { kind: "max_duration", minutes: 180, window: { days: [...weekdays], start: h(7), end: h(19) } },
];

describe("assess", () => {
  it("weekday daytime: paid, max 3h", () => {
    const a = assess(street, { weekday: 1, minute: h(10) });
    expect(a.allowedNow).toBe(true);
    expect(a.paidNow).toBe(true);
    expect(a.pricePerHourSek).toBe(26);
    expect(a.minutesUntilDeadline).toBe(180);
  });

  it("max duration capped by window end", () => {
    const a = assess(street, { weekday: 1, minute: h(18) });
    expect(a.minutesUntilDeadline).toBe(60);
  });

  it("tuesday 22:00 warns about Wednesday service day in 2h", () => {
    const a = assess(street, { weekday: 2, minute: h(22) });
    expect(a.allowedNow).toBe(true);
    expect(a.paidNow).toBe(false);
    expect(a.minutesUntilDeadline).toBe(120);
    expect(a.deadlineReason).toBe("Servicedag börjar");
  });

  it("during service day: not allowed", () => {
    const a = assess(street, { weekday: 3, minute: h(2) });
    expect(a.allowedNow).toBe(false);
    expect(a.blockers).toContain("Gatusopning ons 00–06");
  });

  it("overnight windows wrap across midnight and week end", () => {
    const r: Rule[] = [{ kind: "no_parking", window: { days: [7], start: h(22), end: h(2) } }];
    expect(assess(r, { weekday: 1, minute: h(1) }).allowedNow).toBe(false);
    expect(assess(r, { weekday: 1, minute: h(3) }).allowedNow).toBe(true);
  });

  it("estimates cost", () => {
    expect(estimateCost(26, 90)).toBe(39);
  });
});

import { stockholmLocalTime } from "../src/time.ts";
describe("stockholmLocalTime", () => {
  it("handles CET and CEST", () => {
    expect(stockholmLocalTime(new Date("2027-01-04T09:30:00Z"))).toEqual({ weekday: 1, minute: 10 * 60 + 30 });
    expect(stockholmLocalTime(new Date("2027-07-05T09:30:00Z"))).toEqual({ weekday: 1, minute: 11 * 60 + 30 });
  });
});

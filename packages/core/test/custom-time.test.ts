import { describe, expect, it } from "vitest";
import { cleaningReminderTimes, formatClock, formatMinutes, minutesFromFields, minutesUntilClock, parseClock } from "../src/index.ts";

describe("custom time", () => {
  it("fields", () => {
    expect(minutesFromFields("1", "30")).toBe(90);
    expect(minutesFromFields("", "45")).toBe(45);
    expect(minutesFromFields("2", "")).toBe(120);
    expect(minutesFromFields("", "")).toBeNull();
    expect(minutesFromFields("0", "0")).toBeNull();
    expect(minutesFromFields("-1", "5")).toBeNull();
    expect(minutesFromFields("1.5", "0")).toBeNull();
    expect(minutesFromFields("abc", "0")).toBeNull();
    expect(minutesFromFields("9999", "0")).toBeNull();
  });
  it("clock", () => {
    expect(parseClock("16:30")).toBe(990);
    expect(parseClock("1630")).toBe(990);
    expect(parseClock("8")).toBe(480);
    expect(parseClock("24:00")).toBeNull();
    expect(parseClock("12:75")).toBeNull();
    expect(formatClock(1200)).toBe("20:00");
    expect(minutesUntilClock(990, new Date(2026, 11, 22, 15, 0))).toBe(90);
    expect(minutesUntilClock(480, new Date(2026, 11, 22, 15, 0))).toBe(17 * 60);
  });
  it("format", () => {
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(120)).toBe("2 tim");
    expect(formatMinutes(90, "en")).toBe("1 h 30 min");
  });
  it("cleaning options", () => {
    const deadline = Date.parse("2026-12-23T23:00:00Z");
    const now = Date.parse("2026-12-23T08:00:00Z");
    expect(cleaningReminderTimes(deadline, now, { eveningMin: 18 * 60, beforeMin: 120, aheadMin: null }).map((x) => new Date(x.at).toISOString())).toEqual(["2026-12-23T17:00:00.000Z", "2026-12-23T21:00:00.000Z"]);
    expect(cleaningReminderTimes(deadline, now, { eveningMin: null, beforeMin: null, aheadMin: null })).toEqual([]);
    expect(cleaningReminderTimes(deadline, now, { beforeMin: 0, aheadMin: null }).map((x) => x.kind)).toEqual(["evening"]);
  });
});

import { minutesUntilDate } from "../src/custom-time.ts";
import { describe as d2, expect as e2, it as i2 } from "vitest";
d2("minutesUntilDate", () => {
  i2("rounds up and rejects the past", () => {
    e2(minutesUntilDate(1_000_000 + 90_000, 1_000_000)).toBe(2);
    e2(minutesUntilDate(1_000_000 + 3_600_000, 1_000_000)).toBe(60);
    e2(minutesUntilDate(1_000_000, 1_000_000)).toBeNull();
    e2(minutesUntilDate(900_000, 1_000_000)).toBeNull();
  });
});

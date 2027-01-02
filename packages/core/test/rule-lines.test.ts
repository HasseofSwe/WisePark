import { describe, expect, it } from "vitest";
import { daysText, ruleLines, type Assessment } from "../src/index.ts";

const base: Assessment = { allowedNow: true, blockers: [], paidNow: false, pricePerHourSek: null, zoneCode: null, minutesUntilDeadline: null, deadlineReason: null, upcoming: [] };

describe("ruleLines", () => {
  it("writes at most three short lines and never a price", () => {
    const a: Assessment = { ...base, upcoming: [
      { minutesUntil: 30, rule: { kind: "paid", window: { days: [1, 2, 3, 4, 5], start: 7 * 60, end: 19 * 60 }, pricePerHourSek: 26, zoneCode: "Taxa 3" } },
      { minutesUntil: 90, rule: { kind: "service_day", window: { days: [5], start: 0, end: 6 * 60 } } },
      { minutesUntil: 120, rule: { kind: "max_duration", minutes: 120, window: { days: [6], start: 11 * 60, end: 15 * 60 } } },
      { minutesUntil: 200, rule: { kind: "no_parking", window: { days: [7], start: 0, end: 24 * 60 } } },
    ] };
    const lines = ruleLines(a, "sv");
    expect(lines).toEqual(["Avgift mån–fre 07–19", "Städning fre 00–06", "Max 2 tim lör 11–15"]);
    expect(lines.join(" ")).not.toMatch(/kr|26/);
  });
  it("skips duplicates and handles no data", () => {
    const r = { kind: "paid" as const, window: { days: [1], start: 420, end: 1140 }, pricePerHourSek: 10, zoneCode: "x" };
    expect(ruleLines({ ...base, upcoming: [{ minutesUntil: 1, rule: r }, { minutesUntil: 2, rule: r }] }, "sv")).toHaveLength(1);
    expect(ruleLines(null, "sv")).toEqual([]);
  });
  it("forbidden now: the bans are shown, merged over the days", () => {
    const ban = (d: 1 | 2 | 3) => ({ kind: "no_parking" as const, note: "Lastplats", window: { days: [d as 1], start: 420, end: 1140 } });
    const fee = { kind: "paid" as const, window: { days: [1 as const], start: 420, end: 1140 }, pricePerHourSek: 10, zoneCode: "x" };
    expect(ruleLines({ ...base, allowedNow: false, blockers: ["Lastplats"], upcoming: [{ minutesUntil: 1, rule: fee }] }, "sv", 3, [fee, ban(1), ban(2), ban(3)])).toEqual(["Förbud mån–ons 07–19"]);
  });
  it("shortens day lists", () => {
    expect(daysText("sv", [1, 2, 3, 4, 5, 6, 7])).toBe("alla dagar");
    expect(daysText("sv", [1, 3])).toBe("mån, ons");
  });
});

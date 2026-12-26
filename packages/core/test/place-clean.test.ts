import { describe, expect, it } from "vitest";
import { placeCleaningReminders } from "../src/place-clean.ts";
import type { PlaceRule } from "../src/place-rules.ts";

// Städning fredagar 00:00-06:00 (rule start 0 = midnight at the start of Friday)
const FRIDAY: PlaceRule = { days: [5], weeks: "all", start: 0, end: 360 };
// Måndag 2026-12-21 12:00 Stockholm
const MON = Date.UTC(2026, 11, 21, 11, 0);

describe("placeCleaningReminders", () => {
  it("gives evening and one-hour reminders for the next bans", () => {
    const r = placeCleaningReminders([FRIDAY], MON, { aheadMin: null }, 2);
    expect(r.length).toBe(4);
    expect(r.every((x) => x.at > MON)).toBe(true);
    expect(r[0]!.kind).toBe("evening");
    // first evening reminder: Thursday 2026-12-24 20:00 Stockholm = 19:00 UTC
    expect(new Date(r[0]!.at).toISOString()).toBe("2026-12-24T19:00:00.000Z");
    // two different bans
    expect(new Set(r.map((x) => x.banStart)).size).toBe(2);
  });
  it("respects own times and turning one off", () => {
    const only = placeCleaningReminders([FRIDAY], MON, { eveningMin: null, beforeMin: 60, aheadMin: null }, 1);
    expect(only.map((x) => x.kind)).toEqual(["hour"]);
  });
  it("is empty without rules and skips a ban that is already running", () => {
    expect(placeCleaningReminders([], MON)).toEqual([]);
    const during = Date.UTC(2026, 11, 25, 1, 0); // fredag 02:00
    const r = placeCleaningReminders([FRIDAY], during, {}, 1);
    expect(r.every((x) => x.banStart > during)).toBe(true);
  });
  it("adds the 12 h reminder by default", () => {
    const r = placeCleaningReminders([FRIDAY], MON, {}, 1);
    expect(r.map((x) => x.kind)).toContain("ahead");
  });
});

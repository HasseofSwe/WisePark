import { describe, expect, it } from "vitest";
import { cleaningReminderTimes } from "../src/index.ts";

// Stockholm winter time = UTC+1. Cleaning Thursday 2026-12-24 00:00 local = 2026-12-23T23:00Z.
const deadline = Date.parse("2026-12-23T23:00:00Z");

describe("cleaningReminderTimes", () => {
  it("evening 20:00 the day before and one hour before", () => {
    const r = cleaningReminderTimes(deadline, Date.parse("2026-12-23T08:00:00Z"));
    expect(r.map((x) => [x.kind, new Date(x.at).toISOString()])).toEqual([
      ["evening", "2026-12-23T19:00:00.000Z"],
      ["hour", "2026-12-23T22:00:00.000Z"],
    ]);
  });
  it("skips the evening reminder when it has passed", () => {
    const r = cleaningReminderTimes(deadline, Date.parse("2026-12-23T20:00:00Z"));
    expect(r.map((x) => x.kind)).toEqual(["hour"]);
  });
  it("gives nothing when less than an hour is left", () => {
    expect(cleaningReminderTimes(deadline, Date.parse("2026-12-23T22:30:00Z"))).toEqual([]);
  });
  it("morning cleaning: evening before at 20:00", () => {
    const d = Date.parse("2026-12-24T07:00:00Z"); // 08:00 local
    const r = cleaningReminderTimes(d, Date.parse("2026-12-23T10:00:00Z"));
    expect(new Date(r[0].at).toISOString()).toBe("2026-12-23T19:00:00.000Z");
  });
});

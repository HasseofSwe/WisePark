import { describe, expect, it } from "vitest";
import { cleaningReminderTimes } from "../src/index.ts";

// Stockholm winter time = UTC+1. Cleaning Thursday 2026-12-24 00:00 local = 2026-12-23T23:00Z.
const deadline = Date.parse("2026-12-23T23:00:00Z");

describe("cleaningReminderTimes", () => {
  it("evening 20:00 the day before and one hour before", () => {
    const r = cleaningReminderTimes(deadline, Date.parse("2026-12-23T08:00:00Z"), { aheadMin: null });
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
  it("12 h before: extra reminder between evening and hour", () => {
    const d = Date.parse("2026-12-29T08:00:00Z"); // tue 09:00 local
    const r = cleaningReminderTimes(d, Date.parse("2026-12-26T12:00:00Z"));
    expect(r.map((x) => [x.kind, new Date(x.at).toISOString()])).toEqual([
      ["evening", "2026-12-28T19:00:00.000Z"],
      ["ahead", "2026-12-28T20:00:00.000Z"],
      ["hour", "2026-12-29T07:00:00.000Z"],
    ]);
  });
  it("12 h before can be turned off or changed", () => {
    const d = Date.parse("2026-12-29T08:00:00Z");
    const now = Date.parse("2026-12-26T12:00:00Z");
    expect(cleaningReminderTimes(d, now, { aheadMin: null }).some((x) => x.kind === "ahead")).toBe(false);
    expect(cleaningReminderTimes(d, now, { aheadMin: 1440 }).find((x) => x.kind === "ahead")!.at).toBe(d - 24 * 3600_000);
  });
  it("skips 12 h reminder when already passed", () => {
    const d = Date.parse("2026-12-29T08:00:00Z");
    expect(cleaningReminderTimes(d, d - 6 * 3600_000).map((x) => x.kind)).toEqual(["hour"]);
  });
});

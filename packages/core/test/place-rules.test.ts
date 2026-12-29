import { describe, expect, it } from "vitest";
import {
  isoWeek, matchPlace, nextPlaceBan, placeReminderTimes, placeRulesFromService, stockholmEpoch, weeksFromText,
  type PlaceRule,
} from "../src/index.ts";

const at = (iso: string) => Date.parse(iso);

describe("isoWeek", () => {
  it("matches Swedish calendar weeks", () => {
    expect(isoWeek({ y: 2026, m: 12, d: 4 })).toBe(49);
    expect(isoWeek({ y: 2026, m: 12, d: 11 })).toBe(50);
    expect(isoWeek({ y: 2027, m: 1, d: 1 })).toBe(53);
    expect(isoWeek({ y: 2027, m: 1, d: 4 })).toBe(1);
  });
});

describe("stockholmEpoch", () => {
  it("handles winter and summer time", () => {
    expect(stockholmEpoch({ y: 2026, m: 12, d: 11 }, 0)).toBe(at("2026-12-10T23:00:00Z"));
    expect(stockholmEpoch({ y: 2026, m: 7, d: 3 }, 6 * 60)).toBe(at("2026-07-03T04:00:00Z"));
  });
});

describe("nextPlaceBan", () => {
  const friEven: PlaceRule = { days: [5], weeks: "even", start: 0, end: 360 };
  it("finds the next Friday in an even week", () => {
    // Friday 4 Dec 2026 22:31 is week 49 (odd): next is Fri 11 Dec 00:00 (week 50).
    const b = nextPlaceBan([friEven], at("2026-12-04T21:31:00Z"))!;
    expect(b.start).toBe(at("2026-12-10T23:00:00Z"));
    expect(b.end).toBe(at("2026-12-11T05:00:00Z"));
    expect(b.now).toBe(false);
  });
  it("says when it is forbidden right now", () => {
    const b = nextPlaceBan([friEven], at("2026-12-11T01:00:00Z"))!;
    expect(b.now).toBe(true);
  });
  it("picks the earliest of several rules", () => {
    const tueAll: PlaceRule = { days: [2], weeks: "all", start: 8 * 60, end: 16 * 60 };
    const b = nextPlaceBan([friEven, tueAll], at("2026-12-04T21:31:00Z"))!;
    expect(b.rule).toBe(tueAll);
    expect(b.start).toBe(at("2026-12-08T07:00:00Z"));
  });
  it("ends at midnight with end 1440", () => {
    const b = nextPlaceBan([{ days: [1], weeks: "all", start: 1200, end: 1440 }], at("2026-12-04T12:00:00Z"))!;
    expect(b.end).toBe(at("2026-12-07T23:00:00Z"));
  });
  it("returns null without days", () => {
    expect(nextPlaceBan([{ days: [], weeks: "all", start: 0, end: 60 }], Date.now())).toBeNull();
  });
});

describe("placeReminderTimes", () => {
  it("gives 24 h and 12 h before, only in the future", () => {
    const ban = { start: at("2026-12-10T23:00:00Z"), end: 0, rule: { days: [5], weeks: "even", start: 0, end: 360 } as PlaceRule, now: false };
    expect(placeReminderTimes(ban, [24, 12], at("2026-12-04T21:00:00Z")).map((r) => new Date(r.at).toISOString()))
      .toEqual(["2026-12-09T23:00:00.000Z", "2026-12-10T11:00:00.000Z"]);
    expect(placeReminderTimes(ban, [24, 12], at("2026-12-10T00:00:00Z")).map((r) => r.hours)).toEqual([12]);
  });
});

describe("matchPlace", () => {
  const a = { id: "a", lat: 59.34, lng: 18.04 };
  const b = { id: "b", lat: 59.34012, lng: 18.04 }; // ~13 m north
  const far = { id: "f", lat: 59.35, lng: 18.04 };
  it("finds the place within 25 m", () => {
    expect(matchPlace({ lat: 59.34, lng: 18.0401 }, [a, far])).toEqual({ kind: "one", place: a });
  });
  it("asks when two places are about as close", () => {
    const r = matchPlace({ lat: 59.34006, lng: 18.04 }, [a, b, far]);
    expect(r.kind).toBe("ask");
  });
  it("does not ask when one is clearly closer", () => {
    expect(matchPlace({ lat: 59.33995, lng: 18.04 }, [a, b])).toEqual({ kind: "one", place: a });
  });
  it("none when far away", () => {
    expect(matchPlace({ lat: 59.3, lng: 18 }, [a, b]).kind).toBe("none");
  });
});

describe("placeRulesFromService", () => {
  it("reads weekday, time and week parity", () => {
    const rules = placeRulesFromService([
      { geometry: null, properties: { START_WEEKDAY: "fredag", START_TIME: 0, END_TIME: 600, OTHER_INFO: "Servicetid jämna veckor" } },
      { geometry: null, properties: { START_WEEKDAY: "tisdag", START_TIME: 800, END_TIME: 1600 } },
      { geometry: null, properties: { START_WEEKDAY: "fredag", START_TIME: 0, END_TIME: 600, OTHER_INFO: "Servicetid jämna veckor" } },
    ]);
    expect(rules).toEqual([
      { days: [5], weeks: "even", start: 0, end: 360 },
      { days: [2], weeks: "all", start: 480, end: 960 },
    ]);
  });
  it("weeksFromText", () => {
    expect(weeksFromText("udda veckor")).toBe("odd");
    expect(weeksFromText("")).toBe("all");
  });
});

import { nextPlaceBan as nb2, ruleAppliesOn } from "../src/place-rules.ts";
describe("flexible cleaning rules", () => {
  const FRI = 5 as const;
  const day = (y: number, m: number, d: number) => ({ y, m, d });
  it("first / last such weekday of the month", () => {
    const first = { days: [FRI], weeks: "all" as const, start: 0, end: 360, nth: [1] };
    expect(ruleAppliesOn(first, day(2027, 1, 1))).toBe(true); // fri 1 jan 2027
    expect(ruleAppliesOn(first, day(2027, 1, 8))).toBe(false);
    const last = { ...first, nth: [-1] };
    expect(ruleAppliesOn(last, day(2027, 1, 29))).toBe(true);
    expect(ruleAppliesOn(last, day(2027, 1, 22))).toBe(false);
  });
  it("only some months, looks far ahead", () => {
    const r = { days: [FRI], weeks: "all" as const, start: 480, end: 720, months: [4, 5, 6, 7, 8, 9, 10] };
    const ban = nb2([r], Date.UTC(2026, 11, 26, 12));
    expect(new Date(ban!.start).toISOString().slice(0, 7)).toBe("2027-04");
  });
  it("a single date", () => {
    const r = { days: [], weeks: "all" as const, start: 480, end: 960, date: day(2027, 5, 12) };
    const ban = nb2([r], Date.UTC(2026, 11, 26, 12));
    expect(new Date(ban!.start).toISOString().slice(0, 10)).toBe("2027-05-12");
    expect(nb2([r], Date.UTC(2027, 5, 1))).toBeNull();
  });
  it("even weeks still work", () => {
    const r = { days: [FRI], weeks: "even" as const, start: 0, end: 360 };
    expect(ruleAppliesOn(r, day(2027, 1, 15))).toBe(true); expect(ruleAppliesOn(r, day(2027, 1, 8))).toBe(false);
  });
});

describe("nextPlaceBan: overnight (22:00-06:00)", () => {
  const night: PlaceRule = { days: [3], weeks: "all", start: 22 * 60, end: 6 * 60 }; // onsdag natt
  it("starts in the evening and ends the next morning", () => {
    const b = nextPlaceBan([night], at("2026-12-30T11:00:00Z"))!; // onsdag 12:00
    expect(b.now).toBe(false);
    expect(b.start).toBe(at("2026-12-30T21:00:00Z"));
    expect(b.end).toBe(at("2026-12-31T05:00:00Z"));
  });
  it("is active after midnight, on the morning after", () => {
    const b = nextPlaceBan([night], at("2026-12-31T02:00:00Z"))!; // torsdag 03:00
    expect(b.now).toBe(true);
    expect(b.start).toBe(at("2026-12-30T21:00:00Z"));
    expect(b.end).toBe(at("2026-12-31T05:00:00Z"));
  });
  it("moves to next week once the morning is over", () => {
    const b = nextPlaceBan([night], at("2026-12-31T06:00:00Z"))!; // torsdag 07:00
    expect(b.now).toBe(false);
    expect(b.start).toBe(at("2027-01-06T21:00:00Z"));
  });
  it("ignores a rule whose start and end are the same", () => {
    expect(nextPlaceBan([{ ...night, end: night.start }], at("2026-12-30T11:00:00Z"))).toBeNull();
  });
});

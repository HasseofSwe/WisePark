import { describe, expect, it } from "vitest";
import { signClock, combineSignAndCity, signRules, type SignReading } from "../src/sign-read.ts";
import type { Rule } from "../src/rules.ts";

const h = (x: number) => x * 60;
// Tuesday 2026-12-08 (Saturday 12th, Sunday 13th; no holidays that week)
const TUE: { y: number; m: number; d: number } = { y: 2026, m: 12, d: 8 };

const avgift: SignReading = {
  readable: true, problem: null, plates: ["P", "Avgift", "8–18", "(11–17)"], notes: [],
  rules: [
    { kind: "paid", days: ["weekday"], start: "08:00", end: "18:00", price_per_hour: null, max_minutes: null, text: "Avgift 8–18" },
    { kind: "paid", days: ["day_before_red"], start: "11:00", end: "17:00", price_per_hour: null, max_minutes: null, text: "Avgift (11–17)" },
  ],
};
const city: Rule[] = [
  { kind: "paid", zoneCode: "Taxa 3", pricePerHourSek: 26, window: { days: [1, 2, 3, 4, 5], start: h(8), end: h(18) } },
  { kind: "paid", zoneCode: "Taxa 3", pricePerHourSek: 26, window: { days: [6], start: h(11), end: h(17) } },
];

describe("signClock", () => {
  it("reads sign times", () => {
    expect(signClock("8")).toBe(480);
    expect(signClock("08:30")).toBe(510);
    expect(signClock("24:00")).toBe(1440);
    expect(signClock("25")).toBeNull();
  });
});

describe("signRules", () => {
  it("plain time = weekdays, parentheses = Saturday, nothing on Sunday", () => {
    const r = signRules(avgift, TUE);
    const days = r.map((x) => x.window.days).flat().sort();
    expect(days).toEqual([1, 2, 3, 4, 5, 6]);
    const sat = r.find((x) => x.window.days.includes(6))!;
    expect([sat.window.start, sat.window.end]).toEqual([h(11), h(17)]);
  });

  it("a weekday before a holiday gets the parenthesis time", () => {
    // Thursday 2026-12-24 is julafton (red), so Wednesday 23rd is day before red.
    const r = signRules(avgift, { y: 2026, m: 12, d: 21 });
    const wed = r.filter((x) => x.window.days.includes(3));
    expect(wed.map((x) => [x.window.start, x.window.end])).toEqual([[h(11), h(17)]]);
    expect(r.some((x) => x.window.days.includes(4))).toBe(false);
  });

  it("named weekday ban (städning torsdagar 8–16)", () => {
    const r = signRules({ readable: true, problem: null, plates: [], notes: [], rules: [{ kind: "service", days: ["thu"], start: "8", end: "16", price_per_hour: null, max_minutes: null, text: "Torsd 8–16" }] }, TUE);
    expect(r).toEqual([{ kind: "service_day", note: "Torsd 8–16", window: { days: [4], start: h(8), end: h(16) } }]);
  });

  it("unreadable gives no rules", () => {
    expect(signRules({ readable: false, problem: "Suddig", plates: [], rules: [], notes: [] }, TUE)).toEqual([]);
  });
});

describe("combineSignAndCity", () => {
  it("agree: same fee times, city price used", () => {
    const c = combineSignAndCity(signRules(avgift, TUE), city, { weekday: 2, minute: h(14) + 20 });
    expect(c.verdict).toBe("agree");
    expect(c.assessment.paidNow).toBe(true);
    expect(c.assessment.pricePerHourSek).toBe(26);
    expect(c.assessment.paidUntil).toBe(h(3) + 40);
    expect(c.assessment.nextPaidStart).toBe(h(17) + 40); // wednesday 08:00
  });

  it("saturday evening: free until monday 08:00", () => {
    const c = combineSignAndCity(signRules(avgift, TUE), city, { weekday: 6, minute: h(17) + 40 });
    expect(c.verdict).toBe("agree");
    expect(c.assessment.paidNow).toBe(false);
    expect(c.assessment.nextPaidStart).toBe(h(6) + 20 + h(24) + h(8));
  });

  it("differ: sign has a cleaning night the city lacks, strictest wins", () => {
    const withClean: SignReading = { ...avgift, rules: [...avgift.rules, { kind: "service", days: ["tue"], start: "0", end: "6", price_per_hour: null, max_minutes: null, text: "Tis 0–6" }] };
    const c = combineSignAndCity(signRules(withClean, TUE), city, { weekday: 1, minute: h(21) + 5 });
    expect(c.verdict).toBe("differ");
    expect(c.assessment.minutesUntilDeadline).toBe(h(2) + 55);
  });

  it("no city data: sign only", () => {
    const c = combineSignAndCity(signRules(avgift, TUE), null, { weekday: 2, minute: h(10) });
    expect(c.verdict).toBe("sign_only");
    expect(c.assessment.paidNow).toBe(true);
  });

  it("ban now: blocked until it ends", () => {
    const ban: SignReading = { readable: true, problem: null, plates: [], notes: [], rules: [{ kind: "no_parking", days: ["thu"], start: "8", end: "16", price_per_hour: null, max_minutes: null, text: "Torsd 8–16" }] };
    const c = combineSignAndCity(signRules(ban, TUE), null, { weekday: 4, minute: h(9) + 12 });
    expect(c.assessment.allowedNow).toBe(false);
    expect(c.assessment.blockedUntil).toBe(h(6) + 48);
  });
});

import { SIGN_READING_SCHEMA } from "../src/sign-read.ts";
import { SIGN_READING_SCHEMA as FN_SCHEMA } from "../../../supabase/functions/_shared/sign-schema.ts";
describe("read-sign schema", () => {
  it("Edge Function copy matches core", () => expect(FN_SCHEMA).toEqual(SIGN_READING_SCHEMA));
});

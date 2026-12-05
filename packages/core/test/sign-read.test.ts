import { describe, expect, it } from "vitest";
import { signClock, cleanNotes, combineSignAndCity, rulesForUser, signRules, type SignReading } from "../src/sign-read.ts";
import type { Rule } from "../src/rules.ts";

const h = (x: number) => x * 60;
// Tuesday 2026-12-08 (Saturday 12th, Sunday 13th; no holidays that week)
const TUE: { y: number; m: number; d: number } = { y: 2026, m: 12, d: 8 };

const avgift: SignReading = {
  readable: true, problem: null, plates: ["P", "Avgift", "8–18", "(11–17)"], notes: [],
  rules: [
    { kind: "paid", days: ["weekday"], start: "08:00", end: "18:00", price_per_hour: null, max_minutes: null, only_for: [], text: "Avgift 8–18" },
    { kind: "paid", days: ["day_before_red"], start: "11:00", end: "17:00", price_per_hour: null, max_minutes: null, only_for: [], text: "Avgift (11–17)" },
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
    const r = signRules({ readable: true, problem: null, plates: [], notes: [], rules: [{ kind: "service", days: ["thu"], start: "8", end: "16", price_per_hour: null, max_minutes: null, only_for: [], text: "Torsd 8–16" }] }, TUE);
    expect(r).toEqual([{ kind: "service_day", note: "Städning torsdag 08–16", window: { days: [4], start: h(8), end: h(16) } }]);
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
    const withClean: SignReading = { ...avgift, rules: [...avgift.rules, { kind: "service", days: ["tue"], start: "0", end: "6", price_per_hour: null, max_minutes: null, only_for: [], text: "Tis 0–6" }] };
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
    const ban: SignReading = { readable: true, problem: null, plates: [], notes: [], rules: [{ kind: "no_parking", days: ["thu"], start: "8", end: "16", price_per_hour: null, max_minutes: null, only_for: [], text: "Torsd 8–16" }] };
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

// Hassan's first real test, 2026-12-05: P + lorry symbol "30 min Avgift 7–19 (11–17) Taxa 3",
// yellow "Fred 0–6" ban, "Betala P" payment plate (ignored).
const lorrySign: SignReading = {
  readable: true, problem: null, notes: [],
  plates: ["P", "Lastbil 30 min Avgift 7–19 (11–17) Taxa 3", "Parkering förbjuden Fred 0–6"],
  rules: [
    { kind: "reserved", days: ["all"], start: "00:00", end: "24:00", price_per_hour: null, max_minutes: null, only_for: ["lastbil"], text: "Lastbil" },
    { kind: "max_duration", days: ["all"], start: "00:00", end: "24:00", price_per_hour: null, max_minutes: 30, only_for: ["lastbil"], text: "30 min" },
    { kind: "paid", days: ["weekday"], start: "07:00", end: "19:00", price_per_hour: null, max_minutes: null, only_for: ["lastbil"], text: "Avgift 7–19" },
    { kind: "paid", days: ["day_before_red"], start: "11:00", end: "17:00", price_per_hour: null, max_minutes: null, only_for: ["lastbil"], text: "Avgift (11–17)" },
    { kind: "no_parking", days: ["fri"], start: "00:00", end: "06:00", price_per_hour: null, max_minutes: null, only_for: [], text: "Fred 0–6" },
  ],
};

describe("vehicle restrictions (lorry-only P sign)", () => {
  const sat1200 = { weekday: 6 as const, minute: h(12) };
  it("ordinary car may not park, ever: 'Bara för lastbilar'", () => {
    const rules = signRules(lorrySign, { y: 2026, m: 12, d: 5 });
    const c = combineSignAndCity(rules, city, sat1200);
    expect(c.assessment.allowedNow).toBe(false);
    expect(c.assessment.blockers[0]).toBe("Bara för lastbilar");
    expect(c.assessment.blockedUntil).toBeNull();
    expect(c.signBlocks).toBe(true);
  });

  it("no city data: still not allowed", () => {
    const c = combineSignAndCity(signRules(lorrySign, { y: 2026, m: 12, d: 5 }), null, sat1200);
    expect(c.assessment.allowedNow).toBe(false);
  });

  it("a lorry may park: 30 min, fee", () => {
    const r = signRules(lorrySign, { y: 2026, m: 12, d: 5 }, 26, { vehicle: "lastbil" });
    const a = combineSignAndCity(r, null, sat1200).assessment;
    expect(a.allowedNow).toBe(true);
    expect(a.paidNow).toBe(true);
    expect(a.minutesUntilDeadline).toBe(30);
  });

  it("the list shows the reservation and the ban, not the lorry fee", () => {
    expect(rulesForUser(lorrySign).map((r) => r.kind)).toEqual(["reserved", "no_parking"]);
  });

  it("disability permit holder may use a PRH spot", () => {
    const prh: SignReading = { ...lorrySign, rules: [{ ...lorrySign.rules[0]!, only_for: ["rorelsehindrad"] }] };
    expect(signRules(prh, { y: 2026, m: 12, d: 5 })).toHaveLength(1);
    expect(signRules(prh, { y: 2026, m: 12, d: 5 }, null, { vehicle: "personbil", permits: ["rorelsehindrad"] })).toHaveLength(0);
  });
});

describe("guards from the first real test", () => {
  const sat1200 = { weekday: 6 as const, minute: h(12) };
  it("AI dropped every rule but says the spot is for lorries: still red", () => {
    const r: SignReading = { readable: true, problem: null, plates: [], rules: [], notes: [], spot_for: ["lastbil"], car_allowed: "no" };
    const c = combineSignAndCity(signRules(r, { y: 2026, m: 12, d: 5 }), null, sat1200);
    expect(c.assessment.allowedNow).toBe(false);
    expect(c.assessment.blockers).toEqual(["Bara för lastbilar"]);
  });
  it("car_allowed no without vehicle: red", () => {
    const r: SignReading = { readable: true, problem: null, plates: [], rules: [], notes: [], spot_for: [], car_allowed: "no" };
    expect(combineSignAndCity(signRules(r, { y: 2026, m: 12, d: 5 }), null, sat1200).assessment.allowedNow).toBe(false);
  });
  it("spot_for and reserved rule together give one reason, not two", () => {
    const r = signRules({ ...lorrySign, spot_for: ["lastbil"], car_allowed: "no" }, { y: 2026, m: 12, d: 5 });
    expect(combineSignAndCity(r, null, sat1200).assessment.blockers).toEqual(["Bara för lastbilar"]);
  });
  it("notes: payment plates and long explanations are dropped", () => {
    expect(cleanNotes([
      "Betala via Betala P eller i p-automat, tel 0770 991 991, stockholm.se/betalap.",
      "Den blå tavlan med lastbilssymbol gäller bara lastbilar och är därför inte med som regel.",
      "Boende Södermalm", "Datumparkering", "Tredje",
    ])).toEqual(["Boende Södermalm", "Datumparkering"]);
  });
});

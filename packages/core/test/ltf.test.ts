import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { assess, generalRules, ltfRules, nearestServiceStreet, parseRate, pickLtfSegment, type LtfCollection } from "../src/index.ts";

const sample = JSON.parse(readFileSync(new URL("./fixtures/ltf-ptillaten-sodermalm.json", import.meta.url), "utf8")) as LtfCollection;
// Wed 2 Dec 2026
const today = { y: 2026, m: 12, d: 2 };

describe("parseRate", () => {
  it("reads Stockholm taxa text", () => {
    const r = parseRate("taxa 3: 20 kr/tim vardagar 7-19, 15 kr/tim dag före helgdag 11-17, Boende: 1100 kr/månad eller 75 kr/dygn");
    expect(r.zoneCode).toBe("Taxa 3");
    expect(r.understood).toBe(true);
    expect(r.parts).toEqual([
      { pricePerHourSek: 20, days: ["weekday"], start: 420, end: 1140 },
      { pricePerHourSek: 15, days: ["day_before_red"], start: 660, end: 1020 },
    ]);
  });
  it("free", () => {
    const r = parseRate("avgiftsfri");
    expect(r.free).toBe(true);
    expect(r.parts).toEqual([]);
  });
});

describe("pickLtfSegment + rules on a real Södermalm sample", () => {
  it("Torkel Knutssonsgatan: ignores the bike spot, service Friday 00-06, taxa 3", () => {
    const p = pickLtfSegment(sample, 59.31783, 18.05722, 8);
    expect(p.match.confidence).toBe("high");
    expect(p.segment?.street).toBe("Torkel Knutssonsgatan");
    const rules = ltfRules(p.segment!, today);
    // Wed 12:00: paid 20 kr/h, next deadline Fri 00:00 (36 h away)
    const a = assess(rules, { weekday: 3, minute: 720 }, 7 * 24 * 60);
    expect(a.allowedNow).toBe(true);
    expect(a.paidNow).toBe(true);
    expect(a.pricePerHourSek).toBe(20);
    expect(a.zoneCode).toBe("Taxa 3");
    expect(a.minutesUntilDeadline).toBe(36 * 60);
    expect(a.deadlineReason).toBe("Servicedag börjar");
    // Fri 03:00: service time, not allowed
    expect(assess(rules, { weekday: 5, minute: 180 }).allowedNow).toBe(false);
  });
  it("Saturday is a day before red day: 15 kr/h 11-17", () => {
    const p = pickLtfSegment(sample, 59.31783, 18.05722, 8);
    const rules = ltfRules(p.segment!, today);
    const sat = assess(rules, { weekday: 6, minute: 12 * 60 });
    expect(sat.paidNow).toBe(true);
    expect(sat.pricePerHourSek).toBe(15);
    expect(assess(rules, { weekday: 7, minute: 12 * 60 }).paidNow).toBe(false);
  });
  it("too far from any street: no match", () => {
    expect(pickLtfSegment(sample, 59.319, 18.06, 8).match.confidence).toBe("none");
  });
});

describe("Krukmakargatan: DAY_TYPE window is not a ban (reported 2026-12-11)", () => {
  const pick = () => pickLtfSegment(sample, 59.3174, 18.05645, 8, 30, undefined, { y: 2026, m: 12, d: 11 });
  it("taxa 3 street is allowed outside the 06-19 window and on Saturday, but flagged unclear", () => {
    const p = pick();
    expect(p.segment?.street).toBe("Krukmakargatan");
    const rules = ltfRules(p.segment!, { y: 2026, m: 12, d: 11 });
    for (const [weekday, minute] of [[5, 20 * 60], [6, 12 * 60], [7, 12 * 60], [3, 21 * 60], [3, 12 * 60]] as const) {
      const a = assess(rules, { weekday, minute });
      expect(a.allowedNow, `${weekday} ${minute}`).toBe(true);
    }
    // Only the servicetid (Wed 00-06) forbids.
    expect(assess(rules, { weekday: 3, minute: 180 }).allowedNow).toBe(false);
    expect(p.segment?.unclear).toBe(true);
    expect(p.segment?.unclearWhat).toBe("vardag utom vardag före sön- och helgdag 06–19");
  });
});

describe("general rules fallback", () => {
  const svc = {
    features: [
      { geometry: { type: "LineString", coordinates: [[18.0, 59.3], [18.001, 59.3]] }, properties: { STREET_NAME: "Testgatan", START_WEEKDAY: "onsdag", START_TIME: 0, END_TIME: 600, OTHER_INFO: "Servicetid" } },
      { geometry: { type: "LineString", coordinates: [[18.0, 59.31], [18.001, 59.31]] }, properties: { STREET_NAME: "Långtbortgatan", START_WEEKDAY: "torsdag", START_TIME: 0, END_TIME: 600 } },
    ],
  };
  it("finds the nearest street with service days", () => {
    const n = nearestServiceStreet(svc, 59.30005, 18.0005);
    expect(n?.street).toBe("Testgatan");
    expect(n!.distanceM).toBeLessThan(10);
    expect(nearestServiceStreet(svc, 59.305, 18.0005)).toBeNull();
  });
  it("gives 24 h max plus the service day", () => {
    const r = generalRules(nearestServiceStreet(svc, 59.30005, 18.0005)!.features);
    expect(r[0]).toMatchObject({ kind: "max_duration", minutes: 1440 });
    expect(r[1]).toMatchObject({ kind: "service_day", window: { days: [3], start: 0, end: 360 } });
  });
});

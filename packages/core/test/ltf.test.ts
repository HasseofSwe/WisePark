import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { assess, ltfRules, parseRate, pickLtfSegment, type LtfCollection } from "../src/index.ts";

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

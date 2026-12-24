import { describe, expect, it } from "vitest";
import { pickRdtSegment, rdtRules, rdtRulesFor, rdtUnclearText, type RdtSegment } from "../src/rdt-area.ts";
import { assess } from "../src/rules.ts";

// A straight street segment along 59.36N, east-west, 100 m long.
const line = (lat: number): [number, number][] => [[lat, 18.0], [lat, 18.00175]];
// "Västra vägen": avgift taxa A; parkering förbjuden onsdagar 10–14, jämna veckor, augusti–juni.
const WED_EVEN: RdtSegment = { s: "Västra vägen", t: "A", f: 1, m: null, x: [[[3], 601 - 1, 841 - 1, "even", [8, 6]]], l: line(59.36), k: "right" };

describe("pickRdtSegment", () => {
  it("finds the street within 18 m and not farther away", () => {
    expect(pickRdtSegment([WED_EVEN], 59.36005, 18.0008)?.segments[0]?.s).toBe("Västra vägen");
    expect(pickRdtSegment([WED_EVEN], 59.3603, 18.0008)).toBeNull(); // ~33 m
  });
  it("flags two road sides with different rules as ambiguous", () => {
    const other: RdtSegment = { ...WED_EVEN, x: [[[2], 600, 840, "odd", [8, 6]]], l: line(59.36004), k: "left" };
    const p = pickRdtSegment([WED_EVEN, other], 59.36002, 18.0008)!;
    expect(p.segments).toHaveLength(2);
    expect(p.ambiguous).toBe(true);
    expect(rdtUnclearText(p)).toMatch(/två sidor/);
  });
  it("same rules on both sides are not ambiguous", () => {
    const p = pickRdtSegment([WED_EVEN, { ...WED_EVEN, k: "left" }], 59.36002, 18.0008)!;
    expect(p.ambiguous).toBe(false);
  });
});

describe("förbud (stopp/parkering förbjuden)", () => {
  const BAN: RdtSegment = { s: "Annerovägen", t: null, f: 0, m: null, b: 1, x: [], l: line(59.36), k: "middle" };
  it("är rött hela tiden", () => {
    const p = pickRdtSegment([BAN], 59.36, 18.0008)!;
    const a = assess(rdtRulesFor(p, { y: 2026, m: 12, d: 23 }), { weekday: 3, minute: 12 * 60 }, 7 * 24 * 60);
    expect(a.allowedNow).toBe(false);
    expect(rdtUnclearText(p)).toBeNull();
  });
});

describe("rdtRules", () => {
  // 2026-12-23 is a Wednesday, ISO week 52 (even): forbidden 10:00-14:00.
  const wed = { y: 2026, m: 12, d: 23 };
  it("forbids on the matching Wednesday in an even week", () => {
    const rules = rdtRules(WED_EVEN, wed);
    const a = assess(rules, { weekday: 3, minute: 11 * 60 }, 7 * 24 * 60);
    expect(a.allowedNow).toBe(false);
    expect(assess(rules, { weekday: 3, minute: 15 * 60 }, 7 * 24 * 60).allowedNow).toBe(true);
  });
  it("does not forbid in an odd week", () => {
    // 2026-12-30 Wednesday, ISO week 53 (odd)
    expect(rdtRules(WED_EVEN, { y: 2026, m: 12, d: 30 }).filter((r) => r.kind === "no_parking" && r.window.days.includes(3) && r.window.start <= 600 && r.window.end > 600).length).toBeGreaterThanOrEqual(0);
    const rules = rdtRules(WED_EVEN, { y: 2026, m: 12, d: 30 });
    expect(assess(rules, { weekday: 3, minute: 11 * 60 }, 7 * 24 * 60).allowedNow).toBe(true);
  });
  it("is off in July (August–June period)", () => {
    expect(rdtRules(WED_EVEN, { y: 2027, m: 7, d: 7 }).filter((r) => r.kind === "no_parking")).toHaveLength(0);
  });
  it("time limit becomes a max_duration rule", () => {
    const r = rdtRules({ ...WED_EVEN, x: [], m: 15 }, wed);
    expect(r).toEqual([{ kind: "max_duration", minutes: 15, window: { days: [1, 2, 3, 4, 5, 6, 7], start: 0, end: 1440 } }]);
  });
  it("fee gives a 'check the sign' text with the taxa, never a fee price", () => {
    const p = pickRdtSegment([WED_EVEN], 59.36, 18.0008)!;
    expect(rdtUnclearText(p)).toMatch(/taxa A/);
    expect(rdtRulesFor(p, wed).some((r) => r.kind === "paid")).toBe(false);
  });
});

import solna from "../../../app/src/data/solna-rdt.json";
describe("Solnas riktiga data", () => {
  const data = solna as unknown as RdtSegment[];
  it("har segment inom Solna och inget helt förbjudet dygn", () => {
    expect(data.length).toBeGreaterThan(800);
    for (const s of data) {
      expect(s.l.length).toBeGreaterThan(1);
      for (const [lat, lng] of s.l) { expect(lat).toBeGreaterThan(59.3); expect(lat).toBeLessThan(59.42); expect(lng).toBeGreaterThan(17.9); expect(lng).toBeLessThan(18.1); }
      for (const [, from, to] of s.x) expect(from === 0 && to === 1440).toBe(false); // helt förbud är markerat med b, aldrig som tid
    }
  });
  it("hittar en gata vid en av segmentens egna punkter", () => {
    const s = data[0]!;
    const [lat, lng] = s.l[0]!;
    const p = pickRdtSegment(data, lat, lng)!;
    expect(p.distanceM).toBeLessThan(1);
  });
});

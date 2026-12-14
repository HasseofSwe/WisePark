import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { assess, foreskriftRules, parseXml, readRdtDelivery, sweref99tmToWgs84, wgs84ToSweref99tm, parseClock } from "../src/index.ts";

const xml = readFileSync(new URL("./fixtures/rdt-syntetisk.xml", import.meta.url), "utf8");
const wed = { y: 2026, m: 12, d: 2 }; // Wednesday, a plain weekday

describe("xml", () => {
  it("handles prefixes, entities, CDATA, self-closing tags", () => {
    const n = parseXml('<a:x k="1&amp;2"><y/><z><![CDATA[<b>]]></z>t&lt;</a:x>');
    expect(n.name).toBe("x"); expect(n.attrs.k).toBe("1&2"); expect(n.children.map((c) => c.name)).toEqual(["y", "z"]); expect(n.children[1]!.text).toBe("<b>"); expect(n.text).toBe("t<");
  });
  it("rejects broken XML", () => {
    expect(() => parseXml("<a><b></a>")).toThrow();
    expect(() => parseXml("<a>")).toThrow();
    expect(() => parseXml("")).toThrow();
    expect(() => readRdtDelivery("<Annat/>")).toThrow(/CR_ChangeTransaction/);
  });
});

describe("SWEREF 99 TM", () => {
  it("lat 60 lng 15 on the central meridian = easting 500000", () => {
    const [e, n] = wgs84ToSweref99tm(15, 60);
    expect(e).toBeCloseTo(500000, 3);
    expect(n).toBeGreaterThan(6_650_000); expect(n).toBeLessThan(6_653_000);
  });
  it("round trip in central Stockholm and Malmö is exact to a millimetre", () => {
    for (const [lng, lat] of [[18.0686, 59.3293], [13.0007, 55.605], [11.9746, 57.7089]] as const) {
      const [e, n] = wgs84ToSweref99tm(lng, lat);
      const [lg, lt] = sweref99tmToWgs84(e, n);
      expect(Math.abs(lg - lng)).toBeLessThan(1e-8); expect(Math.abs(lt - lat)).toBeLessThan(1e-8);
    }
  });
  it("matches PROJ (pyproj, EPSG:4326 -> 3006) to a millimetre", () => {
    const ref: [number, number, number, number][] = [[18.0686, 59.3293, 674571.8664491447, 6580743.008330945], [13.0007, 55.605, 374048.49392791657, 6163932.173705571], [11.9746, 57.7089, 319758.0200819912, 6400326.036178236]];
    for (const [lng, lat, e, n] of ref) {
      const [ee, nn] = wgs84ToSweref99tm(lng, lat);
      expect(Math.abs(ee - e)).toBeLessThan(0.001); expect(Math.abs(nn - n)).toBeLessThan(0.001);
      const [lg, lt] = sweref99tmToWgs84(e, n);
      expect(Math.abs(lg - lng)).toBeLessThan(1e-8); expect(Math.abs(lt - lat)).toBeLessThan(1e-8);
    }
  });
  it("the test coordinates land in Stockholm", () => {
    const [lng, lat] = sweref99tmToWgs84(674000, 6580000);
    expect(lat).toBeGreaterThan(59.3); expect(lat).toBeLessThan(59.4); expect(lng).toBeGreaterThan(18.0); expect(lng).toBeLessThan(18.1);
  });
});

describe("delivery", () => {
  const d = readRdtDelivery(xml);
  it("reads adds, modifies and deletes", () => {
    expect(d.added.map((f) => f.uuid)).toEqual(["AAAA0001", "AAAA0002"]);
    expect(d.modified.map((f) => f.uuid)).toEqual(["AAAA0003", "AAAA0004"]);
    expect(d.deleted).toEqual(["AAAA0009"]);
    expect(d.added[0]!.beteckning).toBe("0180 2026:1");
    expect(d.added[0]!.line).toHaveLength(2);
    expect(d.added[1]!.line).toHaveLength(1);
  });
  it("parses clock times", () => {
    expect(parseClock("07:00")).toBe(420); expect(parseClock("0930")).toBe(570); expect(parseClock("7.30")).toBe(450); expect(parseClock("25:00")).toBeNull(); expect(parseClock("abc")).toBeNull();
  });
  it("förbud + tillåtelse give a ban window and a time limit", () => {
    const r = foreskriftRules(d.added[0]!, wed);
    expect(r.unclear).toBe(false);
    expect(r.rules.filter((x) => x.kind === "no_parking" && x.window.days[0] === 3)).toEqual([{ kind: "no_parking", note: "Stoppförbud", window: { days: [3], start: 420, end: 540 } }]);
    expect(r.rules.filter((x) => x.kind === "max_duration").length).toBeGreaterThan(0);
    // Wednesday 08:00 is banned, 10:00 is allowed with a 2 h limit.
    expect(assess(r.rules, { weekday: 3, minute: 480 }).allowedNow).toBe(false);
    expect(assess(r.rules, { weekday: 3, minute: 600 }).allowedNow).toBe(true);
  });
  it("a ban for lorries is ignored for a car, paid rule is read", () => {
    const r = foreskriftRules(d.added[1]!, wed);
    expect(r.unclear).toBe(false);
    expect(r.rules.some((x) => x.kind === "no_parking")).toBe(false);
    expect(r.rules.filter((x) => x.kind === "paid")[0]).toMatchObject({ pricePerHourSek: 10, window: { start: 420, end: 1140 } });
  });
  it("unknown rule type and unknown vehicle make the street yellow and create no rule", () => {
    const a = foreskriftRules(d.modified[0]!, wed);
    expect(a.unclear).toBe(true); expect(a.rules).toEqual([]); expect(a.unclearWhat).toContain("okänd regeltyp");
    const b = foreskriftRules(d.modified[1]!, wed);
    expect(b.unclear).toBe(true); expect(b.rules).toEqual([]); expect(b.unclearWhat).toContain("traktor");
  });
  it("a feature with no readable rules is yellow, never green", () => {
    const r = foreskriftRules({ uuid: "x", beteckning: null, giltigFran: null, giltigTill: null, line: [], regler: [] }, wed);
    expect(r.unclear).toBe(true);
  });
});

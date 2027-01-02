/**
 * Hela stadens ptillaten-data (20 195 poster, hämtad 2026-12-11) genom appens tolkning.
 * Om testet faller: en post tolkas annorlunda än förut, eller en ny fältkombination/taxatext finns.
 * Läs docs/DATAGRANSKNING.md innan du ändrar siffrorna.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { interpret } from "../src/ltf-interpret.ts";
import { assess, auditLtf, auditProblems, ltfRules, pickLtfSegment, type LtfCollection, type LtfFeature } from "../src/index.ts";

const fc = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/ptillaten-all-2026-12-11.json.gz", import.meta.url))).toString("utf8")) as LtfCollection;

describe("hela datamängden", () => {
  const audit = auditLtf(fc);
  it("alla poster är förklarade eller flaggade, alla 11 taxatexter är kända", () => {
    expect(audit.records).toBe(20195);
    expect(auditProblems(audit)).toEqual([]);
    expect(audit.unknownRateTexts).toEqual({});
  });
  it("tolkningen är oförändrad (ögonblicksbild)", () => {
    expect(audit.kinds).toEqual({ service: 9101, ban: 2, purpose: 1558, decision: 1913, window: 1182, plain: 6352, unknown: 87 });
    expect(audit.unknownShare).toBeLessThan(0.01);
  });
});

describe("slumpade gatupunkter över hela staden", () => {
  const feats = fc.features.filter((f) => f.geometry && f.properties.STREET_NAME);
  const mid = (f: LtfFeature) => { const g = f.geometry as { type: string; coordinates: any }; const l = g.type === "MultiLineString" ? g.coordinates[0] : g.coordinates; const p = l[Math.floor(l.length / 2)]; return { lng: p[0] as number, lat: p[1] as number }; };
  let seed = 4242; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const sample = Array.from({ length: 400 }, () => feats[Math.floor(rnd() * feats.length)]!);
  const dates = [{ y: 2026, m: 12, d: 11 }, { y: 2026, m: 6, d: 10 }];

  it("inget förbud utan förklaring: förbjuden tid är aldrig över 30 % av veckan utom där stadens beslut säger det (lastplats, vinterförbud)", () => {
    let matched = 0, worst = 0, bays = 0;
    for (const today of dates) for (const f of sample) {
      const { lat, lng } = mid(f);
      const near = { features: feats.filter((x) => Math.abs(mid(x).lat - lat) < 0.0012 && Math.abs(mid(x).lng - lng) < 0.002) };
      const p = pickLtfSegment(near, lat, lng, 8, 30, undefined, today);
      if (!p.segment) continue;
      matched++;
      const rules = ltfRules(p.segment, today);
      expect(rules.every((r) => r.kind === "service_day" || r.kind === "no_parking" || r.kind === "max_duration" || r.kind === "paid")).toBe(true);
      let bad = 0, n = 0;
      for (let wd = 1; wd <= 7; wd++) for (let m = 0; m < 1440; m += 30) { n++; if (!assess(rules, { weekday: wd as 1, minute: m }).allowedNow) bad++; }
      // The city's decision says so (lastplats, winter ban, "förbjuden klockan 08–16"): checked against the decisions in ltf-decision.test.ts.
      const byDecision = p.segment.features.some((x) => ["purpose", "decision"].includes(interpret(x.properties).kind));
      expect(byDecision || rules.every((r) => r.kind !== "no_parking")).toBe(true);
      if (byDecision) bays++;
      else worst = Math.max(worst, bad / n);
    }
    expect(matched).toBeGreaterThan(500);
    expect(worst).toBeLessThan(0.3);
    expect(bays).toBeGreaterThan(5);
  }, 60_000); // tungt test: gick över 5 s på långsam CI-maskin
});

describe("servicetid mot stadens egen text", () => {
  it("förbjuden tid enligt tolkningen == tiden i OTHER_INFO för alla servicetidsposter", () => {
    const re = /servicetid\s+(måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag)\s+(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/i;
    const m = (v: number) => Math.floor(v / 100) * 60 + (v % 100);
    let checked = 0;
    for (const f of fc.features) {
      const p = f.properties, t = re.exec(String(p.OTHER_INFO ?? ""));
      if (!t || !p.START_WEEKDAY || typeof p.START_TIME !== "number" || typeof p.END_TIME !== "number" || m(p.END_TIME as number) >= m(p.START_TIME as number)) continue;
      // Without the citation: the data's own times, not the decision's.
      // "… utom under tiden" etc. have their own test (serviceTextBan).
      const rules = ltfRules({ street: "x", zoneCode: null, rateText: "avgiftsfri", features: [{ ...f, properties: { ...p, CITATION: "" } }], unclear: false }, { y: 2026, m: 7, d: 1 });
      if (!rules.length) continue; // out of season/parity on the checked weeks
      checked++;
      const r = rules.find((x) => x.kind === "service_day");
      expect(r?.window.start, String(p.OTHER_INFO)).toBe(Number(t[2]) * 60 + Number(t[3]));
      expect(r?.window.end, String(p.OTHER_INFO)).toBe(Number(t[4]) * 60 + Number(t[5]));
    }
    expect(checked).toBeGreaterThan(1000);
  });
});

/**
 * Lastplatser och andra ändamålsplatser, och beslut där stadens data utelämnar något.
 * Bakgrund: Hassan stod på Repslagargatan 2027-01-02, skylten förbjöd 7–19 (11–17) men appen sa ja.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { addDays, assess, decisionFor, ltfRules, NEAR_PURPOSE, parseDecision, pickLtfSegment, placeRulesFromService, PURPOSE_CODES, purposeName, serviceTextBan, UNREADABLE, weekdayOf, type CalDate, type LtfCollection, type LtfFeature } from "../src/index.ts";
import { DECISIONS } from "../src/ltf-decisions.ts";

const all = (JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/ptillaten-all-2026-12-11.json.gz", import.meta.url))).toString("utf8")) as LtfCollection).features;
const reps: LtfCollection = { features: all.filter((f) => f.properties.STREET_NAME === "Repslagargatan") };
const MON = { y: 2027, m: 1, d: 11 }; // vanlig vecka: mån–fre vardag, lör dag före helgdag
const at = (p: ReturnType<typeof pickLtfSegment>, weekday: number, hour: number) => assess(ltfRules(p.segment!, MON), { weekday: weekday as 1, minute: hour * 60 }, 7 * 1440);
/** Same record with a decision number we have not read. */
const unread = (fc: LtfCollection): LtfCollection => ({ features: fc.features.map((f) => ({ ...f, properties: { ...f.properties, CITATION: "0180 2099-00001" } })) });

describe("Repslagargatan: lastplatsen mellan Sankt Paulsgatan och Högbergsgatan", () => {
  const spot = (fc: LtfCollection, accuracy = 8) => pickLtfSegment(fc, 59.318241, 18.069957, accuracy, 30, undefined, MON);
  it("förbjudet vardag 7–19, dag före helgdag 11–17 och fredag 00–06, annars tillåtet", () => {
    const p = spot(reps);
    expect(p.segment?.unclear).toBe(false);
    for (const [wd, h, ok] of [[1, 6, true], [1, 7, false], [1, 10, false], [4, 18, false], [1, 19, true], [6, 10, true], [6, 11, false], [6, 16, false], [6, 17, true], [7, 12, true], [5, 3, false], [5, 6, true]] as const)
      expect(at(p, wd, h).allowedNow, `dag ${wd} kl ${h}`).toBe(ok);
    expect(at(p, 1, 10).blockers).toEqual(["Lastplats"]);
  });
  it("utan läst beslut: rött under tiden i datan, annars kontrollera skylten (aldrig grönt)", () => {
    const p = spot(unread(reps));
    expect(at(p, 1, 10).allowedNow).toBe(false);
    expect(at(p, 1, 20).allowedNow).toBe(true);
    expect(p.segment).toMatchObject({ unclear: true, checkSign: true, unclearWhat: "Lastplats" });
  });
  it("osäker GPS intill lastplatsen: inget svar för fel plats", () => {
    const p = spot(reps, 20);
    expect(p.segment).toBeNull();
    expect(p.match).toMatchObject({ confidence: "low", reason: NEAR_PURPOSE });
  });
  it("vanliga platsen 60 m bort påverkas inte", () => {
    const p = pickLtfSegment(reps, 59.3176, 18.07028, 8, 30, undefined, MON);
    expect(at(p, 1, 10).allowedNow).toBe(true);
    expect(at(p, 5, 3).allowedNow).toBe(false);
  });
});

describe("alla ändamålsplatser i staden", () => {
  const bays = all.filter((f) => String(f.properties.VF_PLATS_TYP) in PURPOSE_CODES);
  // A Monday in the record's season (the month after it starts), otherwise January.
  const inSeason = (p: Record<string, unknown>): CalDate => {
    if (typeof p.START_MONTH !== "number") return MON;
    let d: CalDate = { y: 2027, m: (p.START_MONTH % 12) + 1, d: 15 };
    while (weekdayOf(d) !== 1) d = addDays(d, 1);
    return d;
  };
  it("är aldrig säkert gröna under tiden i datan, med eller utan läst beslut", () => {
    expect(bays.length).toBe(1549);
    let checked = 0;
    for (const f0 of bays) for (const f of [f0, unread({ features: [f0] }).features[0]!]) {
      const p = f.properties, s = p.START_TIME as number, e = p.END_TIME as number;
      expect(purposeName(p), String(p.CITATION)).not.toBeNull();
      if (typeof s !== "number" || e <= s) continue;
      const days = { måndag: 1, tisdag: 2, onsdag: 3, torsdag: 4, fredag: 5, lördag: 6, söndag: 7 } as Record<string, number>;
      const wd = p.START_WEEKDAY ? days[String(p.START_WEEKDAY)]! : p.DAY_TYPE === "sön- och helgdag" ? 7 : p.DAY_TYPE === "vardag före sön- och helgdag" ? 6 : 1;
      if (p.VALID_TO && Date.parse(String(p.VALID_TO)) < Date.UTC(2027, 0, 18)) continue;
      const rules = ltfRules({ street: "x", zoneCode: null, rateText: "avgiftsfri", features: [f], unclear: false }, inSeason(p));
      const a = assess(rules, { weekday: wd as 1, minute: Math.floor(s / 100) * 60 + (s % 100) + 30 });
      expect(a.allowedNow, `${String(f0.properties.CITATION)} ${String(p.STREET_NAME)}`).toBe(false);
      checked++;
    }
    expect(checked).toBeGreaterThan(2500);
  });
});

describe("beslutstabellen", () => {
  it("alla rader går att läsa", () => {
    for (const [id, s] of Object.entries(DECISIONS)) {
      if (s === UNREADABLE) continue;
      const d = parseDecision(s);
      for (const t of [...d.purpose, ...d.banned, ...d.maxTimes]) expect(t.start >= 0 && t.end > t.start && t.end <= 1440 && t.days.length > 0, id).toBe(true);
    }
  });
  it("trasig rad stoppas", () => {
    expect(() => parseDecision("l|w420-1140||")).toThrow();
    expect(() => parseDecision("?|||")).toThrow();
  });
  it("Ekebergabacken: bara tillåtet vardag 7–9 och 15–18, högst 30 min", () => {
    const f = all.filter((x) => x.properties.CITATION === "0180 2022-04120");
    expect(decisionFor(f[0]!.properties)?.bay).toBe(false);
    const rules = ltfRules({ street: "x", zoneCode: null, rateText: "avgiftsfri", features: f, unclear: false }, MON);
    for (const [wd, h, ok] of [[1, 8, true], [1, 12, false], [1, 16, true], [1, 20, false], [7, 12, false]] as const)
      expect(assess(rules, { weekday: wd, minute: h * 60 }).allowedNow, `dag ${wd} kl ${h}`).toBe(ok);
    expect(assess(rules, { weekday: 1, minute: 480 }).deadlineReason).toBe("Max 30 min");
  });
});

describe("servicetid som bara står i text", () => {
  const days = (info: string, from: { y: number; m: number; d: number }, weeks = 4) => Array.from({ length: weeks * 7 }, (_, i) => addDays(from, i)).filter((d) => serviceTextBan(info, d)).map((d) => `${d.m}-${d.d}`);
  it("veckodag och säsong", () => {
    expect(days("Servicetid tisdag 00:00–06:00", MON, 2)).toEqual(["1-12", "1-19"]);
    expect(days("Servicetid onsdag 08:00–16:00 1 november–15 maj", MON, 1)).toEqual(["1-13"]);
    expect(days("Servicetid onsdag 08:00–16:00 1 november–15 maj", { y: 2027, m: 6, d: 7 })).toEqual([]);
  });
  it("utom udda veckor på sommaren: varannan vecka då, varje vecka på vintern", () => {
    const t = "Servicetid måndag 09:00 - 14:00 utom under tiden udda veckor  1 maj - 31 oktober";
    expect(days(t, MON, 2)).toHaveLength(2);
    expect(days(t, { y: 2027, m: 6, d: 7 }, 4)).toHaveLength(2);
  });
  it("Mina platser påminner varje vecka när texten säger utom vissa veckor", () => {
    const f = { geometry: null, properties: { START_WEEKDAY: "måndag", START_TIME: 900, END_TIME: 1400, OTHER_INFO: "Servicetid måndag 09:00 - 14:00 utom under tiden udda veckor  1 maj - 31 oktober" } } as LtfFeature;
    expect(placeRulesFromService([f])[0]?.weeks).toBe("all");
  });
  it("gäller även när posten bara har avgiftstiden", () => {
    const f = { geometry: null, properties: { STREET_NAME: "x", VEHICLE: "fordon", VF_PLATS_TYP: "P-avgift endast besök", DAY_TYPE: "vardag utom vardag före sön- och helgdag", START_TIME: 700, END_TIME: 1900, OTHER_INFO: "Servicetid tisdag 00:00–06:00" } } as LtfFeature;
    const r = ltfRules({ street: "x", zoneCode: null, rateText: "avgiftsfri", features: [f], unclear: false }, MON);
    expect(assess(r, { weekday: 2, minute: 120 }).allowedNow).toBe(false);
    expect(weekdayOf(MON)).toBe(1);
  });
});

describe("vinterförbud i beslutet (gatan finns bara som sommarpost i datan)", () => {
  // 0180 2018-00907: "Parkering är dock förbjuden under tiden 1 november - 15 maj". Datan har bara posten maj–oktober.
  const f = all.filter((x) => x.properties.CITATION === "0180 2018-00907");
  const g = f[0]!.geometry as { type: string; coordinates: number[][] & number[][][] };
  const line = (g.type === "MultiLineString" ? g.coordinates[0]! : g.coordinates) as number[][];
  const [lng, lat] = line[Math.floor(line.length / 2)]!;
  const svar = (d: CalDate) => { const p = pickLtfSegment({ features: f }, lat!, lng!, 5, 30, undefined, d); return p.segment && assess(ltfRules(p.segment, d), { weekday: 1, minute: 720 }).allowedNow; };
  it("nej i januari, ja i juli", () => {
    expect(svar(MON)).toBe(false);
    expect(svar({ y: 2027, m: 7, d: 12 })).toBe(true);
  });
});

describe("tabellen täcker alla jämförda beslut", () => {
  it("1 399 ändamålsplatser, 735 vanliga beslut där datan inte räcker, 12 som inte går att läsa", () => {
    const n = { bay: 0, ordinary: 0, unread: 0 };
    for (const s of Object.values(DECISIONS)) n[s === UNREADABLE ? "unread" : parseDecision(s).bay ? "bay" : "ordinary"]++;
    expect(n).toEqual({ bay: 1399, ordinary: 735, unread: 12 });
  });
});

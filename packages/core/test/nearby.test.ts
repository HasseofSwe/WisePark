/**
 * "Hitta närmaste parkering": sökning inom 500 m på stadens riktiga data (hela Stockholm, 2026-12-11),
 * Solnas RDT-data och garagesvar. Inget får bli grönt utan data, inget förbjudet får erbjudas.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { searchNearby, parseGarages, distanceToFeatureM, NEARBY_RADIUS_M, NEARBY_WIDE_RADIUS_M, type LtfCollection, type NearbyGarage, type RdtSegment, type LocalTime } from "../src/index.ts";

const all = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/ptillaten-all-2026-12-11.json.gz", import.meta.url))).toString("utf8")) as LtfCollection;
const solna = JSON.parse(readFileSync(new URL("../../../app/src/data/solna-rdt.json", import.meta.url), "utf8")) as RdtSegment[];

const today = { y: 2026, m: 12, d: 16 }; // onsdag
const noon: LocalTime = { weekday: 3, minute: 12 * 60 };
const MEDBORGARPLATSEN = { lat: 59.3144, lng: 18.0734 };
const SOLNA = { lat: 59.3690, lng: 18.0000 };

/** What the phone gets from `within`: the records near the point (a little more than the radius). */
function within(c: { lat: number; lng: number }, radius: number): LtfCollection {
  return { features: all.features.filter((f) => f.geometry && distanceToFeatureM(c.lat, c.lng, f) <= radius + 30) };
}
const run = (c: { lat: number; lng: number }, extra: Partial<Parameters<typeof searchNearby>[0]> = {}) =>
  searchNearby({ ...c, radiusM: NEARBY_RADIUS_M, ptillaten: within(c, NEARBY_RADIUS_M), service: null, profile: { vehicle: "personbil" }, today, now: noon, ...extra });

describe("sökradie", () => {
  it("är 500 m, och 1 km erbjuds när inget hittas", () => {
    expect(NEARBY_RADIUS_M).toBe(500);
    expect(NEARBY_WIDE_RADIUS_M).toBe(1000);
  });
});

describe("Stockholm (Södermalm, riktig data)", () => {
  const r = run(MEDBORGARPLATSEN);
  it("hittar platser, närmast först, högst 6 tillåtna och 2 förbjudna", () => {
    expect(r.items.length).toBeGreaterThan(0);
    const ok = r.items.filter((i) => i.tone !== "no");
    const no = r.items.filter((i) => i.tone === "no");
    expect(ok.length).toBeLessThanOrEqual(6);
    expect(no.length).toBeLessThanOrEqual(2);
    expect(ok.map((i) => i.distanceM)).toEqual([...ok.map((i) => i.distanceM)].sort((a, b) => a - b));
    // alla tillåtna kommer före alla förbjudna
    expect(r.items.map((i) => i.tone === "no")).toEqual([...r.items.map((i) => i.tone === "no")].sort());
  });
  it("allt ligger inom radien och har en gata, en punkt och en bedömning", () => {
    for (const i of r.items) {
      expect(i.distanceM).toBeLessThanOrEqual(500);
      expect(i.name).not.toBe("");
      expect(Number.isFinite(i.lat) && Number.isFinite(i.lng)).toBe(true);
      expect(i.assessment).not.toBeNull();
    }
  });
  it("grönt och gult betyder tillåtet nu, rött betyder inte tillåtet nu (aldrig tvärtom)", () => {
    for (const i of r.items) expect(i.tone === "no").toBe(!i.assessment!.allowedNow);
  });
  it("grönt är aldrig oklart", () => {
    for (const i of r.items.filter((x) => x.tone === "ok")) expect(i.unclear).toBe(false);
  });
  it("en gata förekommer inte flera gånger på samma plats", () => {
    const seen = new Set<string>();
    for (const i of r.items) { const k = `${i.name}:${i.tone}:${i.lat.toFixed(3)},${i.lng.toFixed(3)}`; expect(seen.has(k)).toBe(false); seen.add(k); }
  });
  it("antalet träffar växer inte när radien minskar", () => {
    const small = searchNearby({ ...MEDBORGARPLATSEN, radiusM: 150, ptillaten: within(MEDBORGARPLATSEN, 150), service: null, profile: { vehicle: "personbil" }, today, now: noon, maxOk: 1000, maxNo: 1000 });
    const big = searchNearby({ ...MEDBORGARPLATSEN, radiusM: 500, ptillaten: within(MEDBORGARPLATSEN, 500), service: null, profile: { vehicle: "personbil" }, today, now: noon, maxOk: 1000, maxNo: 1000 });
    expect(big.items.length).toBeGreaterThanOrEqual(small.items.length);
  });
  it("är snabb (hela 500 m-sökningen på data från hela staden)", () => {
    const t0 = Date.now();
    searchNearby({ ...MEDBORGARPLATSEN, radiusM: 1000, ptillaten: within(MEDBORGARPLATSEN, 1000), service: null, profile: { vehicle: "personbil" }, today, now: noon, maxOk: 1000, maxNo: 1000 });
    expect(Date.now() - t0).toBeLessThan(2500);
  });
});

describe("städdata saknas", () => {
  it("inga gröna gator när städdata inte gick att hämta: gult med texten Kolla städskyltar", () => {
    const ok = run(MEDBORGARPLATSEN, { maxOk: 99 });
    expect(ok.items.some((i) => i.tone === "ok")).toBe(true);
    const r = run(MEDBORGARPLATSEN, { serviceMissing: true, maxOk: 99 });
    expect(r.items.some((i) => i.tone === "ok")).toBe(false);
    for (const i of r.items.filter((x) => x.tone === "warn")) { expect(i.unclear).toBe(true); expect(i.unclearWhat).toBeTruthy(); }
  });
});

describe("bilen avgör", () => {
  it("en lastbilsplats erbjuds lastbilen men inte personbilen", () => {
    const base = within(MEDBORGARPLATSEN, 300).features.find((f) => !String(f.properties.VF_PLATS_TYP ?? "").match(/reserverad|laddplats|taxi/i) && f.properties.STREET_NAME)!;
    const truckSpot = { ...base, properties: { ...base.properties, STREET_NAME: "Lastgatan", VF_PLATS_TYP: "Reserverad p-plats lastbil", VEHICLE: "fordon" } };
    const ptillaten = { features: [truckSpot] };
    const car = searchNearby({ ...MEDBORGARPLATSEN, radiusM: 500, ptillaten, service: null, profile: { vehicle: "personbil" }, today, now: noon, maxOk: 99, maxNo: 99 });
    const truck = searchNearby({ ...MEDBORGARPLATSEN, radiusM: 500, ptillaten, service: null, profile: { vehicle: "lastbil" }, today, now: noon, maxOk: 99, maxNo: 99 });
    expect(car.items.some((i) => i.name === "Lastgatan")).toBe(false);
    expect(truck.items.some((i) => i.name === "Lastgatan")).toBe(true);
  });
  it("garage visas bara för personbil", () => {
    const g: NearbyGarage = { name: "Testgaraget", lat: MEDBORGARPLATSEN.lat + 0.001, lng: MEDBORGARPLATSEN.lng, tariff: "30 kr/tim" };
    expect(run(MEDBORGARPLATSEN, { garages: [g] }).items.some((i) => i.kind === "garage")).toBe(true);
    expect(run(MEDBORGARPLATSEN, { garages: [g], profile: { vehicle: "lastbil" } }).items.some((i) => i.kind === "garage")).toBe(false);
    expect(run(MEDBORGARPLATSEN, { garages: [{ ...g, lat: g.lat + 0.01 }] }).items.some((i) => i.kind === "garage")).toBe(false);
  });
});

describe("Solna (RDT)", () => {
  const r = searchNearby({ ...SOLNA, radiusM: 500, ptillaten: { features: [] }, service: null, rdt: solna, profile: { vehicle: "personbil" }, today, now: noon, maxOk: 1000, maxNo: 1000 });
  it("hittar platser och ingen blir grön där avgiftstiderna saknas", () => {
    expect(r.items.length).toBeGreaterThan(0);
    for (const i of r.items) {
      expect(i.source).toBe("rdt");
      if (i.tone === "ok") expect(i.unclear).toBe(false);
    }
    // avgift utan tider => gult med förklaring
    const fee = r.items.filter((i) => i.unclearWhat && /Avgift gäller/.test(i.unclearWhat));
    for (const i of fee) expect(i.tone).not.toBe("ok");
  });
  it("förbud hela tiden visas rött", () => {
    const banned = r.items.filter((i) => i.rules.some((x) => x.kind === "no_parking" && x.window.start === 0 && x.window.end === 1440 && x.window.days.length === 7));
    for (const i of banned) expect(i.tone).toBe("no");
  });
  it("ingen träff utanför täckning: tomt, aldrig grönt", () => {
    const tapby = { lat: 59.4439, lng: 18.0687 };
    const x = searchNearby({ ...tapby, radiusM: 500, ptillaten: { features: [] }, service: null, rdt: solna, profile: {}, today, now: noon });
    expect(x.items).toEqual([]);
    expect(x.found).toEqual({ ok: 0, warn: 0, no: 0 });
  });
});

describe("garagesvar från Stockholm Parkering", () => {
  it("läser en lista och tål okända nycklar och kommatecken som decimaltecken", () => {
    const g = parseGarages([
      { Namn: "Garage A", Adress: "Storgatan 1", AdressLatitud: 59.33, AdressLongitud: 18.06, AntalBesokPlatser: 120, Besokstaxa: "20 kr/tim", Zonkod: "1234", Typ: "Garage" },
      { Namn: "Garage B", Adress: "Lillgatan 2", AdressLatitud: "59,34", AdressLongitud: "18,07" },
    ]);
    expect(g).toHaveLength(2);
    expect(g[0]).toMatchObject({ name: "Garage A", address: "Storgatan 1", lat: 59.33, lng: 18.06, visitorSpaces: 120, tariff: "20 kr/tim", zoneCode: "1234", type: "Garage" });
    expect(g[1]).toMatchObject({ lat: 59.34, lng: 18.07 });
    expect(g[1]!.tariff).toBeUndefined();
  });
  it("släpper poster utan position och packar upp ett omslag", () => {
    expect(parseGarages([{ Namn: "X" }, { Namn: "Y", AdressLatitud: 0, AdressLongitud: 0 }])).toEqual([]);
    expect(parseGarages({ GetAllAnlaggningParkeringsInfoResult: [{ Namn: "Z", AdressLatitud: 59.3, AdressLongitud: 18.0 }] })).toHaveLength(1);
    expect(parseGarages("not json")).toEqual([]);
    expect(parseGarages(null)).toEqual([]);
  });
});

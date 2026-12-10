import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { assess, boendeApplies, ltfRules, pickLtfSegment, signRules, signUserFor, spotKinds, withBoende, type LtfCollection, type LtfFeature, type SignReading } from "../src/index.ts";

const sample = JSON.parse(readFileSync(new URL("./fixtures/ltf-ptillaten-sodermalm.json", import.meta.url), "utf8")) as LtfCollection;
const today = { y: 2026, m: 12, d: 2 }; // Wed
const line = (lng: number, props: Record<string, unknown>): LtfFeature => ({
  geometry: { type: "LineString", coordinates: [[lng, 59.33], [lng, 59.3302]] },
  properties: { STREET_NAME: "Testgatan", PARKING_RATE: "avgiftsfri", ...props },
});
const lorry = line(18.05, { VEHICLE: "fordon", VF_PLATS_TYP: "Reserverad p-plats lastbil" });
const prh = line(18.05, { VEHICLE: "fordon", VF_PLATS_TYP: "Reserverad p-plats rörelsehindrad" });

describe("signUserFor", () => {
  it("maps profiles to sign users", () => {
    expect(signUserFor(null)).toEqual({ vehicle: "personbil", permits: [] });
    expect(signUserFor({ vehicle: "elbil", prh: true })).toEqual({ vehicle: "personbil", permits: ["laddande_elbil", "rorelsehindrad"] });
    expect(signUserFor({ vehicle: "lastbil" })).toEqual({ vehicle: "lastbil", permits: [] });
  });
});

describe("spotKinds", () => {
  it("reads VF_PLATS_TYP", () => {
    expect(spotKinds(lorry)).toEqual(["lastbil"]);
    expect(spotKinds(prh)).toEqual(["rorelsehindrad"]);
    expect(spotKinds(line(18, { VEHICLE: "fordon", VF_PLATS_TYP: "P Avgift, boende" }))).toBeNull();
    expect(spotKinds(line(18, { VEHICLE: "cykel", VF_PLATS_TYP: "Reserverad p-plats cykel" }))).toEqual([]);
  });
});

describe("city data with the user's vehicle", () => {
  it("lorry spot: red for a car, allowed for a lorry", () => {
    const car = pickLtfSegment({ features: [lorry] }, 59.3301, 18.05, 8, 30, signUserFor({ vehicle: "personbil" }));
    expect(car.segment).toBeNull();
    expect(car.reservedOnly).toEqual(["lastbil"]);
    const truck = pickLtfSegment({ features: [lorry] }, 59.3301, 18.05, 8, 30, signUserFor({ vehicle: "lastbil" }));
    expect(truck.segment?.street).toBe("Testgatan");
    expect(truck.reservedOnly).toBeUndefined();
  });
  it("PRH spot: allowed with permit only", () => {
    expect(pickLtfSegment({ features: [prh] }, 59.3301, 18.05, 8, 30, signUserFor({ prh: true })).segment?.spotFor).toEqual(["rorelsehindrad"]);
    expect(pickLtfSegment({ features: [prh] }, 59.3301, 18.05, 8, 30, signUserFor({})).reservedOnly).toEqual(["rorelsehindrad"]);
  });
  it("without a user it works as before", () => {
    const p = pickLtfSegment({ features: [lorry] }, 59.3301, 18.05, 8);
    expect(p.segment).toBeNull();
    expect(p.reservedOnly).toBeUndefined();
  });
});

describe("boende", () => {
  it("own area on a boende street: no hourly fee", () => {
    const p = pickLtfSegment(sample, 59.31783, 18.05722, 8);
    const seg = p.segment!;
    expect(boendeApplies(seg.features, seg.rateText, { boende: "Södermalm" })).toBe(true);
    expect(boendeApplies(seg.features, seg.rateText, { boende: "Kungsholmen" })).toBe(false);
    expect(boendeApplies(seg.features, seg.rateText, {})).toBe(false);
    const rules = withBoende(ltfRules(seg, today));
    expect(rules.some((r) => r.kind === "paid")).toBe(false);
    expect(rules.some((r) => r.kind === "service_day")).toBe(true);
    // Wed 10:00: fee for others, free with boende
    expect(assess(ltfRules(seg, today), { weekday: 3, minute: 600 }).paidNow).toBe(true);
    expect(assess(rules, { weekday: 3, minute: 600 }).paidNow).toBe(false);
  });
});

describe("sign with the user's vehicle", () => {
  const sign: SignReading = { readable: true, problem: null, plates: [], notes: [], spot_for: ["rorelsehindrad"], car_allowed: "no", rules: [] };
  it("PRH sign: red without permit, ok with permit", () => {
    expect(assess(signRules(sign, today, null, signUserFor({})), { weekday: 3, minute: 600 }).allowedNow).toBe(false);
    expect(assess(signRules(sign, today, null, signUserFor({ prh: true })), { weekday: 3, minute: 600 }).allowedNow).toBe(true);
  });
  it("charging spot: ok for an elbil, red for a petrol car", () => {
    const ch: SignReading = { ...sign, spot_for: ["laddande_elbil"] };
    expect(assess(signRules(ch, today, null, signUserFor({ vehicle: "elbil" })), { weekday: 3, minute: 600 }).allowedNow).toBe(true);
    expect(assess(signRules(ch, today, null, signUserFor({ vehicle: "personbil" })), { weekday: 3, minute: 600 }).allowedNow).toBe(false);
  });
  it("elbil still red where the sign says no for cars", () => {
    const no: SignReading = { ...sign, spot_for: [] };
    expect(assess(signRules(no, today, null, signUserFor({ vehicle: "elbil" })), { weekday: 3, minute: 600 }).allowedNow).toBe(false);
  });
});

import { boendeCityOf, BOENDE_CITIES } from "../src/vehicle.ts";
describe("boende cities", () => {
  it("maps saved values to a picker city", () => {
    expect(boendeCityOf("Södermalm")).toBe("stockholm");
    expect(boendeCityOf("Solna")).toBe("solna");
    expect(boendeCityOf("Solna Hagalund")).toBe("solna");
    expect(boendeCityOf("Uppsala")).toBe("other");
    expect(boendeCityOf("")).toBeNull();
    expect(BOENDE_CITIES.filter((c) => c.hasData).map((c) => c.id)).toEqual(["stockholm"]);
  });
});

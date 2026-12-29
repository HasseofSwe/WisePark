import { describe, expect, it } from "vitest";
import { distanceToFeatureM, otherSide, serviceSides, sideSignature, type LtfFeature } from "../src/ltf.ts";

// Two parallel lines 20 m apart (north and south side of an east-west street).
const line = (lat: number, props: Record<string, unknown>): LtfFeature => ({
  type: "Feature",
  properties: { STREET_NAME: "Testgatan", ...props },
  geometry: { type: "LineString", coordinates: [[18.05, lat], [18.06, lat]] },
} as unknown as LtfFeature);
const N = line(59.3002, { START_WEEKDAY: "tisdag", START_TIME: 800, END_TIME: 1000 });
const S = line(59.2999, { START_WEEKDAY: "torsdag", START_TIME: 800, END_TIME: 1000 });
const me = { lat: 59.30012, lng: 18.055 };

describe("street sides", () => {
  const near = [N, S].map((f) => ({ f, d: distanceToFeatureM(me.lat, me.lng, f) })).sort((a, b) => a.d - b.d);
  it("finds the other side", () => {
    expect(near[0].f).toBe(N);
    expect(otherSide(near, near[0])?.f).toBe(S);
  });
  it("sees that the sides differ", () => {
    expect(sideSignature([N])).not.toBe(sideSignature([S]));
    expect(sideSignature([N])).toBe(sideSignature([line(59.3003, { START_WEEKDAY: "tisdag", START_TIME: 800, END_TIME: 1000 })]));
  });
  it("splits service features by side", () => {
    const sides = serviceSides({ type: "FeatureCollection", features: [N, S] } as never, me.lat, me.lng, "Testgatan");
    expect(sides?.[0]).toEqual([N]);
    expect(sides?.[1]).toEqual([S]);
  });
  it("no other side when only one line", () => {
    expect(otherSide([near[0]], near[0])).toBeNull();
    expect(serviceSides({ type: "FeatureCollection", features: [N] } as never, me.lat, me.lng, "Testgatan")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { halfWidthM, measured, nearbyHazards, overpassQuery, spacingVerdict, SPACING_RULES, type OsmData } from "../src/index.ts";

const osm = JSON.parse(readFileSync(new URL("./fixtures/osm-kungsholmsgatan.json", import.meta.url), "utf8")) as OsmData;

describe("spacing rules", () => {
  it("match Trafikförordningen 3 kap. 53-55 §§", () => {
    expect(SPACING_RULES.crossing.limitM).toBe(10);
    expect(SPACING_RULES.junction.limitM).toBe(10);
    expect(SPACING_RULES.bus_stop).toMatchObject({ limitM: 20, afterM: 5 });
    expect(SPACING_RULES.level_crossing.limitM).toBe(30);
  });
});

describe("nearbyHazards", () => {
  it("car ~8 m from a zebra and ~9 m from the crossing road's edge: warn", () => {
    const h = nearbyHazards(osm, 59.33257, 18.03478);
    const crossing = h.find((x) => x.kind === "crossing")!;
    const junction = h.find((x) => x.kind === "junction")!;
    expect(crossing.distanceM).toBe(8);
    expect(junction.name).toBe("Scheelegatan");
    expect(junction.distanceM).toBe(9);
    const v = spacingVerdict(h);
    expect(v.tone).toBe("warn");
    expect(v.worst?.kind).toBe("crossing");
    expect(v.within).toHaveLength(2);
  });

  it("ignores unmarked crossings and service roads, finds the bus stop", () => {
    const h = nearbyHazards(osm, 59.33257, 18.0331);
    expect(h.some((x) => x.kind === "crossing")).toBe(false);
    expect(h.some((x) => x.kind === "junction")).toBe(false);
    const bus = h.find((x) => x.kind === "bus_stop")!;
    expect(bus.distanceM).toBeLessThan(20);
    expect(spacingVerdict(h).worst?.kind).toBe("bus_stop");
  });

  it("far from everything: blue info, never green", () => {
    const h = nearbyHazards(osm, 59.33257, 18.0380);
    const v = spacingVerdict(h);
    expect(v.tone).toBe("info");
    expect(v.worst).toBeNull();
  });

  it("empty data: blue info 'nothing found', never green", () => {
    const v = spacingVerdict(nearbyHazards({ elements: [] }, 59.3, 18.0));
    expect(v.tone).toBe("info");
    expect(v.status).toBe("nothing_found");
  });

  it("just over the limit is yellow 'near limit'", () => {
    const hz = (distanceM: number) => ({ kind: "crossing" as const, distanceM, limitM: 10, lat: 0, lng: 0 });
    expect(spacingVerdict([hz(12)])).toMatchObject({ tone: "warn", status: "near_limit" });
    expect(spacingVerdict([hz(9)])).toMatchObject({ tone: "warn", status: "too_close" });
    expect(spacingVerdict([hz(16)])).toMatchObject({ tone: "info", status: "nothing_near" });
  });
});

describe("helpers", () => {
  it("half road width", () => {
    expect(halfWidthM({ width: "9" })).toBe(4.5);
    expect(halfWidthM({ lanes: "2" })).toBe(3.25);
    expect(halfWidthM({})).toBe(3.5);
  });
  it("AR distance and what is missing", () => {
    expect(measured([0, 0, 0], [3.6, 0, -4.8], 10)).toEqual({ distanceM: 6, missingM: 4 });
    expect(measured([0, 0, 0], [0, 0, -10.4], 10)).toEqual({ distanceM: 10.4, missingM: 0 });
  });
  it("overpass query asks for crossings, bus stops and roads", () => {
    const q = overpassQuery(59.33, 18.03);
    expect(q).toContain("highway=crossing");
    expect(q).toContain("highway=bus_stop");
    expect(q).toContain("out body geom");
  });
});

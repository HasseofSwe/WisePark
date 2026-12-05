import { describe, expect, it } from "vitest";
import { parsePhoton, photonUrl, shouldSuggest } from "../src/address-suggest.ts";

// Shaped like a real Photon answer (photon.komoot.io/api, GeoJSON FeatureCollection).
const sample = {
  type: "FeatureCollection",
  features: [
    { geometry: { type: "Point", coordinates: [18.0632, 59.3175] }, properties: { countrycode: "SE", type: "house", street: "Hornsgatan", housenumber: "12", district: "Södermalm", city: "Stockholm", postcode: "118 20" } },
    { geometry: { type: "Point", coordinates: [18.0632, 59.31751] }, properties: { countrycode: "SE", type: "house", street: "Hornsgatan", housenumber: "12", district: "Södermalm", city: "Stockholm" } },
    { geometry: { type: "Point", coordinates: [18.05, 59.316] }, properties: { countrycode: "SE", type: "street", name: "Hornsgatan", district: "Södermalm", city: "Stockholm" } },
    { geometry: { type: "Point", coordinates: [12.5, 55.6] }, properties: { countrycode: "DK", type: "street", name: "Hornsgade", city: "København" } },
    { geometry: { type: "Point", coordinates: [18.07, 59.33] }, properties: { countrycode: "SE", type: "house", name: "Café Horn", street: "Hornsgatan", housenumber: "40", city: "Stockholm" } },
    { properties: { countrycode: "SE", name: "Utan koordinater" } },
  ],
};

describe("address suggestions", () => {
  it("waits for 3 letters", () => {
    expect(shouldSuggest("Ho")).toBe(false);
    expect(shouldSuggest("  Hor ")).toBe(true);
  });

  it("builds a Stockholm-biased Photon URL", () => {
    const u = new URL(photonUrl(" Hornsg ", { lat: 59.31, lng: 18.06 }));
    expect(u.host).toBe("photon.komoot.io");
    expect(u.searchParams.get("q")).toBe("Hornsg");
    expect(u.searchParams.get("lat")).toBe("59.31000");
    expect(u.searchParams.get("bbox")).toBe("17.2,58.7,19.4,60.3");
  });

  it("parses, dedupes and drops other countries", () => {
    const r = parsePhoton(sample);
    expect(r.map((x) => x.title)).toEqual(["Hornsgatan 12", "Hornsgatan", "Hornsgatan 40"]);
    expect(r[0]).toMatchObject({ sub: "Södermalm, Stockholm", lat: 59.3175, lng: 18.0632 });
    expect(r[2]?.sub).toBe("Café Horn, Stockholm");
  });

  it("caps the list and survives junk", () => {
    expect(parsePhoton(sample, 1)).toHaveLength(1);
    expect(parsePhoton(null)).toEqual([]);
    expect(parsePhoton({ features: "x" as unknown })).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { exactAddress, numberMissing, parsePhoton, photonUrl, rankForQuery, shouldSuggest, splitHouseNumber } from "../src/address-suggest.ts";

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

describe("house numbers", () => {
  const hit = (title: string, street: string, housenumber?: string, lat = 59.3175, sub = "Södermalm, Stockholm") =>
    ({ title, sub, lat, lng: 18.06, street, ...(housenumber ? { housenumber } : {}) });
  const list = [
    hit("Hornsgatan", "Hornsgatan"),
    hit("Hornsgatan 2", "Hornsgatan", "2"),
    hit("Hornsgatan 20A", "Hornsgatan", "20A"),
    hit("Hornsgatan 20", "Hornsgatan", "20"),
    hit("Hornstullsstrand 20", "Hornstullsstrand", "20"),
  ];

  it("splits street and number", () => {
    expect(splitHouseNumber("Hornsgatan 20")).toEqual({ street: "Hornsgatan", number: "20" });
    expect(splitHouseNumber(" Hornsgatan 20 b ")).toEqual({ street: "Hornsgatan", number: "20B" });
    expect(splitHouseNumber("Sankt Eriksgatan 117, Stockholm")).toEqual({ street: "Sankt Eriksgatan", number: "117" });
    expect(splitHouseNumber("Hornsgatan")).toBeNull();
    expect(splitHouseNumber("E4 20")).toBeNull();
  });

  it("puts the typed number first", () => {
    expect(rankForQuery(list, "Hornsgatan 20").map((x) => x.title)).toEqual([
      "Hornsgatan 20", "Hornsgatan 20A", "Hornsgatan", "Hornsgatan 2", "Hornstullsstrand 20",
    ]);
    expect(rankForQuery(list, "hornsgatan 20a")[0]?.title).toBe("Hornsgatan 20A");
    expect(rankForQuery(list, "Hornsgatan", 2).map((x) => x.title)).toEqual(["Hornsgatan", "Hornsgatan 2"]);
  });

  it("picks the exact address by itself, only when it is unambiguous", () => {
    expect(exactAddress(list, "Hornsgatan 20")?.title).toBe("Hornsgatan 20");
    expect(exactAddress(list, "hornsgatan 20")?.title).toBe("Hornsgatan 20");
    expect(exactAddress(list, "Hornsgatan")).toBeNull();
    expect(exactAddress(list, "Hornsgatan 7")).toBeNull();
    // Same street name in two towns: let the user choose.
    const two = [hit("Storgatan 5", "Storgatan", "5", 59.33, "Östermalm, Stockholm"), hit("Storgatan 5", "Storgatan", "5", 59.37, "Solna")];
    expect(exactAddress(two, "Storgatan 5")).toBeNull();
    // Same address twice a few metres apart counts as one.
    expect(exactAddress([hit("Storgatan 5", "Storgatan", "5"), hit("Storgatan 5", "Storgatan", "5", 59.31755)], "Storgatan 5")).not.toBeNull();
  });

  it("says when the number is missing", () => {
    expect(numberMissing(list, "Hornsgatan 7")).toBe(true);
    expect(numberMissing(list, "Hornsgatan 20")).toBe(false);
    expect(numberMissing(list, "Hornsgatan")).toBe(false);
  });

  it("keeps street + number from Photon, and asks for more hits with a number", () => {
    const r = parsePhoton(sample);
    expect(r[0]).toMatchObject({ street: "Hornsgatan", housenumber: "12" });
    expect(r[1]).toMatchObject({ street: "Hornsgatan" });
    expect(r[1]?.housenumber).toBeUndefined();
    expect(new URL(photonUrl("Hornsgatan 20")).searchParams.get("limit")).toBe("20");
    expect(new URL(photonUrl("Hornsg")).searchParams.get("limit")).toBe("10");
  });
});

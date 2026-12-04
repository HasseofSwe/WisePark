import { describe, expect, it } from "vitest";
import { outsideStockholm } from "../src/area.ts";

describe("outsideStockholm", () => {
  it("names other municipalities", () => {
    expect(outsideStockholm("Solna", "Stockholms län")).toBe("Solna");
    expect(outsideStockholm("Saltsjö-Boo", null)).toBe("Nacka");
    expect(outsideStockholm(null, "Sundbybergs kommun")).toBe("Sundbyberg");
  });
  it("is null inside Stockholm or when unknown", () => {
    expect(outsideStockholm("Stockholm", "Solna kommun")).toBeNull();
    expect(outsideStockholm("Bromma", null)).toBeNull();
    expect(outsideStockholm(undefined, undefined)).toBeNull();
  });
});

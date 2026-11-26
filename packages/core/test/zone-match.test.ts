import { describe, expect, it } from "vitest";
import { decideMatch } from "../src/zone-match.ts";

describe("decideMatch", () => {
  it("clear nearest segment → high", () => {
    const r = decideMatch([
      { segmentId: "a", zoneCode: "3", distanceM: 3 },
      { segmentId: "b", zoneCode: "4", distanceM: 20 },
    ]);
    expect(r.confidence).toBe("high");
  });
  it("two close segments with different rules → low", () => {
    const r = decideMatch([
      { segmentId: "a", zoneCode: "3", distanceM: 4 },
      { segmentId: "b", zoneCode: "4", distanceM: 7 },
    ]);
    expect(r.confidence).toBe("low");
  });
  it("bad GPS → low", () => {
    expect(decideMatch([{ segmentId: "a", zoneCode: "3", distanceM: 2 }], { gpsAccuracyM: 60 }).confidence).toBe("low");
  });
  it("nothing nearby → none", () => {
    expect(decideMatch([{ segmentId: "a", zoneCode: "3", distanceM: 80 }]).confidence).toBe("none");
  });
});

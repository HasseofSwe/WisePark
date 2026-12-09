import { describe, expect, it } from "vitest";
import { AR_MAX_REACH_M, arLimit, arMarginM, arVerdict, measuredGround, pickArAim, type ArHit } from "../src/index.ts";

const cam: [number, number, number] = [0, 1.4, 0];
const hit = (type: string, x: number, y: number, z: number): ArHit => ({ type, position: [x, y, z] });

describe("AR aim picking", () => {
  it("takes a detected ground plane in front of the phone", () => {
    const r = pickArAim([hit("ExistingPlaneUsingExtent", 0, 0, -2)], cam);
    expect(r.ok && r.point).toEqual([0, 0, -2]);
  });

  it("never uses feature points (the 70 m bug)", () => {
    expect(pickArAim([hit("FeaturePoint", 0, 0, -1), hit("FeaturePoint", 0, 3, -70)], cam)).toEqual({ ok: false, why: "noGround" });
  });

  it("indoors, before any plane is found: uses the phone's ground estimate when close, marked rough", () => {
    const r = pickArAim([hit("EstimatedHorizontalPlane", 0, 0, -2), hit("DepthPoint", 0, 0, -1)], cam);
    expect(r.ok && r.rough).toBe(true);
    expect(pickArAim([hit("DepthPoint", 0, 0, -6)], cam)).toEqual({ ok: false, why: "tooFar" });
  });

  it("a detected plane beats a closer estimate", () => {
    const r = pickArAim([hit("DepthPoint", 0, 0, -1), hit("ExistingPlane", 0, 0, -3)], cam);
    expect(r.ok && r.point).toEqual([0, 0, -3]);
    expect(r.ok && r.rough).toBe(false);
  });

  it("skips a far feature point listed first and uses the plane behind it", () => {
    const r = pickArAim([hit("FeaturePoint", 0, 2, -70), hit("ExistingPlane", 0.5, 0, -3)], cam);
    expect(r.ok && r.point).toEqual([0.5, 0, -3]);
  });

  it("rejects ground further away than the reach limit and says so", () => {
    expect(pickArAim([hit("ExistingPlane", 0, 0, -(AR_MAX_REACH_M + 1))], cam)).toEqual({ ok: false, why: "tooFar" });
    // Ray grazing the ground near the horizon: 70 m away.
    expect(pickArAim([hit("ExistingPlane", 0, 0, -70)], cam)).toEqual({ ok: false, why: "tooFar" });
  });

  it("rejects planes level with or above the phone", () => {
    expect(pickArAim([hit("ExistingPlaneUsingExtent", 0, 1.3, -1)], cam).ok).toBe(false);
    expect(pickArAim([hit("ExistingPlaneUsingExtent", 0, 2.5, -1)], cam).ok).toBe(false);
  });

  it("prefers a hit inside the plane's area, then the nearest", () => {
    const r = pickArAim([hit("ExistingPlane", 0, 0, -1), hit("ExistingPlaneUsingExtent", 0, 0, -2.5), hit("ExistingPlaneUsingExtent", 0, 0, -2)], cam);
    expect(r.ok && r.point).toEqual([0, 0, -2]);
  });

  it("handles empty or broken input", () => {
    expect(pickArAim(undefined, cam).ok).toBe(false);
    expect(pickArAim([hit("ExistingPlane", NaN, 0, -1)], cam).ok).toBe(false);
  });
});

describe("AR ground distance", () => {
  it("measures along the ground, ignoring height", () => {
    expect(measuredGround([0, 0, 0], [3, 0, 0], 10)).toEqual({ distanceM: 3, missingM: 7, plausible: true });
    expect(measuredGround([0, 0, 0], [3, 0.4, 0], 10).distanceM).toBe(3);
    expect(measuredGround([0, 0, 0], [3.6, 0, -4.8], 10)).toEqual({ distanceM: 6, missingM: 4, plausible: true });
    expect(measuredGround([0, 0, 0], [0, 0, -10.4], 10)).toEqual({ distanceM: 10.4, missingM: 0, plausible: true });
  });
  it("flags impossible results", () => {
    expect(measuredGround([0, 0, 0], [70, 0, 0], 10).plausible).toBe(false);
  });
});

describe("AR limit per object and side (TrF 3:53, 3:54)", () => {
  it("crossing only counts in front of the car", () => {
    expect(arLimit("crossing", "ahead")).toBe(10);
    expect(arLimit("crossing", "behind")).toBeNull();
  });
  it("junction 10 m both ways", () => {
    expect(arLimit("junction", "ahead")).toBe(10);
    expect(arLimit("junction", "behind")).toBe(10);
  });
  it("bus stop sign: 20 m before, 5 m after", () => {
    expect(arLimit("bus_stop", "ahead")).toBe(20);
    expect(arLimit("bus_stop", "behind")).toBe(5);
  });
  it("margin is 1 m + 5 % of the limit", () => {
    expect(arMarginM(10)).toBe(1.5);
    expect(arMarginM(20)).toBe(2);
    expect(arMarginM(5)).toBe(1.3);
  });
  it("verdicts: too close, near limit, clear (never a green yes)", () => {
    expect(arVerdict(8, 10)).toEqual({ verdict: "too_close", marginM: 1.5, missingM: 2 });
    expect(arVerdict(9, 10).verdict).toBe("near_limit");
    expect(arVerdict(10.4, 10).verdict).toBe("near_limit");
    expect(arVerdict(11.6, 10).verdict).toBe("clear");
    expect(arVerdict(3, 5).verdict).toBe("too_close");
    expect(arVerdict(19, 20).verdict).toBe("near_limit");
  });
});
import { crossCheck, measureTarget } from "../src/index.ts";
describe("AR is tied to a map object", () => {
  const hz = [
    { kind: "crossing", distanceM: 9, name: undefined },
    { kind: "crossing", distanceM: 4, name: undefined },
    { kind: "bus_stop", distanceM: 12, name: "Torget" },
  ];
  it("picks the nearest object of the chosen kind", () => {
    expect(measureTarget(hz, "crossing")?.distanceM).toBe(4);
    expect(measureTarget(hz, "bus_stop")?.name).toBe("Torget");
    expect(measureTarget(hz, "junction")).toBeNull();
    expect(measureTarget(null, "crossing")).toBeNull();
  });
  it("camera and map agree: use the camera", () => {
    expect(crossCheck(6.2, 7)).toEqual({ distanceM: 6.2, agree: true });
  });
  it("they disagree: warn and take the shorter, never the 70 m", () => {
    expect(crossCheck(30, 7)).toEqual({ distanceM: 7, agree: false });
    expect(crossCheck(1, 12)).toEqual({ distanceM: 1, agree: false });
  });
  it("no map object: camera only", () => {
    expect(crossCheck(5, null)).toEqual({ distanceM: 5, agree: true });
  });
});

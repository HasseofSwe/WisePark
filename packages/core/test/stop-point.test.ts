import { describe, expect, it } from "vitest";
import { pickStopPoint, type TrailPoint } from "../src/stop-point.ts";

const T0 = 1_700_000_000_000;
const pt = (sec: number, lat: number, speed: number | null, accuracy = 8): TrailPoint => ({ lat, lng: 18.05, speed, accuracy, t: T0 + sec * 1000 });

describe("pickStopPoint", () => {
  it("picks where the speed fell to zero, not where you stand later", () => {
    const trail = [pt(0, 59.3, 12), pt(5, 59.301, 11), pt(10, 59.302, 4), pt(12, 59.3025, 0.4), pt(60, 59.3025, 0), pt(120, 59.3026, 1)];
    const s = pickStopPoint(trail, T0 + 130_000);
    expect(s?.lat).toBe(59.3025);
    expect(s?.t).toBe(T0 + 12_000);
  });

  it("uses the walking-away tail only as stopped points, never as the stop", () => {
    const trail = [pt(0, 59.3, 10), pt(5, 59.301, 0.2), pt(30, 59.3011, 1.2), pt(90, 59.3015, 1.3)];
    expect(pickStopPoint(trail, T0 + 100_000)?.lat).toBe(59.301);
  });

  it("returns null while the car is still moving", () => {
    expect(pickStopPoint([pt(0, 59.3, 10), pt(5, 59.301, 9)], T0 + 6_000)).toBeNull();
  });

  it("returns null for an empty or old trail", () => {
    expect(pickStopPoint([], T0)).toBeNull();
    expect(pickStopPoint([pt(0, 59.3, 0)], T0 + 30 * 60_000)).toBeNull();
  });

  it("derives speed from positions when the phone gives none", () => {
    // ~111 m north in 5 s = 22 m/s, then standing still.
    const trail = [pt(0, 59.3, null), pt(5, 59.301, null), pt(10, 59.301, null), pt(15, 59.301, null)];
    expect(pickStopPoint(trail, T0 + 20_000)?.t).toBe(T0 + 10_000);
  });

  it("falls back to the last point when the trail never shows driving", () => {
    expect(pickStopPoint([pt(0, 59.3, 0.2), pt(10, 59.3001, 0.5)], T0 + 15_000)?.t).toBe(T0 + 10_000);
  });

  it("ignores points after the Bluetooth disconnect", () => {
    const trail = [pt(0, 59.3, 10), pt(5, 59.301, 0.3), pt(40, 59.305, 8), pt(45, 59.306, 9)];
    expect(pickStopPoint(trail, T0 + 60_000, T0 + 20_000)?.lat).toBe(59.301);
  });
});

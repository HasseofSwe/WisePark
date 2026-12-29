import { describe, expect, it } from "vitest";
import { addParkPoint, repeatCount, shouldAskRepeat } from "../src/repeat-spot.ts";

const D = 86_400_000;
const here = { lat: 59.3178, lng: 18.0572 };
const now = Date.UTC(2026, 11, 29, 12);
const at = (daysAgo: number, dLat = 0) => ({ lat: here.lat + dLat, lng: here.lng, at: now - daysAgo * D });

describe("repeat spot", () => {
  it("needs 5 parkings within 30 days", () => {
    expect(repeatCount([at(1), at(2), at(3), at(4)], here, now)).toBe(0);
    expect(repeatCount([at(1), at(2), at(3), at(4), at(5)], here, now)).toBe(5);
  });
  it("ignores old and far parkings", () => {
    expect(repeatCount([at(1), at(2), at(3), at(4), at(31)], here, now)).toBe(0);
    expect(repeatCount([at(1), at(2), at(3), at(4), at(5, 0.001)], here, now)).toBe(0); // ~110 m away
    expect(repeatCount([at(1), at(2), at(3), at(4), at(5, 0.0002)], here, now)).toBe(5); // ~22 m away
  });
  it("does not ask when the spot is saved", () => {
    const log = [at(1), at(2), at(3), at(4), at(5)];
    expect(shouldAskRepeat(log, here, now, [])).toBe(5);
    expect(shouldAskRepeat(log, here, now, [{ lat: here.lat + 0.0001, lng: here.lng }])).toBe(0);
  });
  it("prunes the log", () => {
    const log = addParkPoint([at(40), at(1)], at(0));
    expect(log.length).toBe(2);
  });
});

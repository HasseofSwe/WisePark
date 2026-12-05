import { describe, expect, it } from "vitest";
import { minutesUntilClock, parseClock } from "../src/clock-input.ts";

describe("parseClock", () => {
  it("reads the ways people type a time", () => {
    expect(parseClock("8")).toBe(480);
    expect(parseClock("08")).toBe(480);
    expect(parseClock("830")).toBe(510);
    expect(parseClock("0830")).toBe(510);
    expect(parseClock("8:30")).toBe(510);
    expect(parseClock("8.30")).toBe(510);
    expect(parseClock(" 18 45 ")).toBe(1125);
    expect(parseClock("8:3")).toBe(510);
    expect(parseClock("0")).toBe(0);
    expect(parseClock("24")).toBe(1440);
    expect(parseClock("24:00")).toBe(1440);
  });
  it("refuses nonsense", () => {
    for (const x of ["", "25", "8:60", "abc", "12345", "24:30", "-1"]) expect(parseClock(x)).toBeNull();
  });
});

describe("minutesUntilClock", () => {
  it("counts forward, over midnight too", () => {
    expect(minutesUntilClock(13 * 60, 15 * 60 + 30)).toBe(150);
    expect(minutesUntilClock(22 * 60, 7 * 60)).toBe(540);
    expect(minutesUntilClock(600, 600)).toBe(1440);
  });
});

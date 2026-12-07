import { describe, expect, it } from "vitest";
import { FixWait, weakFix } from "../src/fix-wait.ts";

const T0 = 1_000_000;
const fix = (accuracy: number, ageMs = 0, lat = 59.3) => ({ lat, lng: 18.05, accuracy, timestamp: T0 + ageMs });

describe("FixWait", () => {
  it("stops at once on a fresh accurate fix", () => {
    const w = new FixWait(T0);
    expect(w.offer(fix(80, 200), T0 + 300)).toBe(false);
    expect(w.offer(fix(9, 1200), T0 + 1300)).toBe(true);
    expect(w.best()?.accuracy).toBe(9);
  });

  it("ignores an old cached position even if it claims to be accurate", () => {
    const w = new FixWait(T0);
    expect(w.offer(fix(5, -60_000, 59.4), T0 + 100)).toBe(false);
    expect(w.offer(fix(40, 500), T0 + 600)).toBe(false);
    expect(w.best()?.lat).toBe(59.3);
  });

  it("accepts a fair fix after a few seconds", () => {
    const w = new FixWait(T0);
    expect(w.offer(fix(22, 1000), T0 + 1000)).toBe(false);
    expect(w.done(T0 + 5000)).toBe(true);
  });

  it("gives up after maxMs with the best fix so far (indoors)", () => {
    const w = new FixWait(T0);
    w.offer(fix(90, 1000), T0 + 1000);
    w.offer(fix(55, 4000), T0 + 4000);
    w.offer(fix(70, 8000), T0 + 8000);
    expect(w.done(T0 + 14_000)).toBe(false);
    expect(w.done(T0 + 15_000)).toBe(true);
    expect(w.best()?.accuracy).toBe(55);
  });

  it("falls back to a stale fix only when nothing fresh came", () => {
    const w = new FixWait(T0);
    w.offer(fix(12, -120_000), T0 + 50);
    expect(w.done(T0 + 15_000)).toBe(true);
    expect(w.best()?.accuracy).toBe(12);
  });

  it("weakFix: beyond 30 m the street can't be told", () => {
    expect(weakFix(12)).toBe(false);
    expect(weakFix(30)).toBe(false);
    expect(weakFix(31)).toBe(true);
    expect(weakFix(NaN)).toBe(true);
  });
});

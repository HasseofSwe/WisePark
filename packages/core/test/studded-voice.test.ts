import { describe, expect, it } from "vitest";
import { initialStudWatch, updateStudWatch, type StudSample } from "../src/index.ts";

/** Driving north on Ringvägen-ish towards Hornsgatan at Zinkensdamm, 12 m/s. */
const towards: StudSample[] = [
  { lat: 59.3120, lng: 18.0500, timestamp: 0, speed: 12 },
  { lat: 59.3130, lng: 18.0500, timestamp: 10_000, speed: 12 },
  { lat: 59.3140, lng: 18.0500, timestamp: 20_000, speed: 12 },
  { lat: 59.3150, lng: 18.0500, timestamp: 30_000, speed: 12 },
  { lat: 59.3160, lng: 18.0500, timestamp: 40_000, speed: 12 },
];

function run(samples: StudSample[], s = initialStudWatch()) {
  const said: string[] = [];
  for (const x of samples) {
    const r = updateStudWatch(s, x);
    s = r.state;
    if (r.announce) said.push(r.announce);
  }
  return { said, s };
}

describe("updateStudWatch", () => {
  it("warns once about 200 m before the street", () => {
    const { said } = run(towards);
    expect(said).toEqual(["Hornsgatan"]);
  });
  it("does not warn when driving parallel at the same distance", () => {
    const parallel = [0, 1, 2, 3].map((i) => ({ lat: 59.3150, lng: 18.045 + i * 0.002, timestamp: i * 10_000, speed: 12 }));
    expect(run(parallel).said).toEqual([]);
  });
  it("does not warn when standing still", () => {
    expect(run([{ lat: 59.3164, lng: 18.05, timestamp: 0, speed: 0 }]).said).toEqual([]);
  });
  it("warns at once when already on the street", () => {
    expect(run([{ lat: 59.3164, lng: 18.05, timestamp: 0, speed: 10 }]).said).toEqual(["Hornsgatan"]);
  });
  it("warns again on the next trip, after standing still", () => {
    const first = run(towards);
    const later = towards.map((x) => ({ ...x, timestamp: x.timestamp + 3_600_000 }));
    expect(run(later, { ...first.s, lastDist: {} }).said).toEqual(["Hornsgatan"]);
  });
});

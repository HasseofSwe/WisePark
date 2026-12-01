import { describe, expect, it } from "vitest";
import {
  departureNotice,
  distanceMeters,
  initialDepartureState,
  updateDeparture,
  type DepartureState,
  type LocationSample,
} from "../src/departure.ts";
import { getOperator } from "../src/operators.ts";

// Hornsgatan, Stockholm. 0.001° latitude ≈ 111 m.
const SPOT = { lat: 59.3171, lng: 18.0494 };
const T0 = Date.UTC(2026, 11, 1, 10, 0);
const MIN = 60_000;

function at(minutes: number, metresNorth: number, speed: number | null, accuracy: number | null = 10): LocationSample {
  return { lat: SPOT.lat + metresNorth / 111_195, lng: SPOT.lng, timestamp: T0 + minutes * MIN, accuracy, speed };
}

function feed(samples: LocationSample[], start: DepartureState = initialDepartureState(SPOT, T0)) {
  return samples.reduce((st, sample) => updateDeparture(st, { type: "location", sample }), start);
}

describe("distanceMeters", () => {
  it("measures roughly right", () => {
    expect(distanceMeters(SPOT, { lat: SPOT.lat + 0.001, lng: SPOT.lng })).toBeCloseTo(111, 0);
  });
});

describe("updateDeparture", () => {
  it("does not trigger when the user walks away from the car", () => {
    // Walks 1.4 m/s for 20 minutes, ~1.7 km.
    const walk = Array.from({ length: 20 }, (_, i) => at(i + 3, (i + 3) * 60 * 1.4, 1.4));
    expect(feed(walk).departed).toBe(false);
  });

  it("does not trigger on a single fast fix (bus passing, GPS glitch)", () => {
    const st = feed([at(10, 200, 12)]);
    expect(st.departed).toBe(false);
    expect(st.pendingDriving).not.toBeNull();
  });

  it("triggers after two driving-speed fixes away from the spot", () => {
    const st = feed([at(30, 0, 0), at(31, 200, 9), at(31.5, 450, 11)]);
    expect(st.departed).toBe(true);
    expect(st.reason).toBe("driving_speed");
    expect(st.departedAt).toBe(T0 + 31.5 * MIN);
  });

  it("resets the pending fix if the next fix is slow", () => {
    expect(feed([at(10, 200, 12), at(10.5, 220, 1), at(11, 260, 12)]).departed).toBe(false);
  });

  it("ignores speed while still near the spot (manoeuvring)", () => {
    expect(feed([at(10, 20, 6), at(10.5, 40, 6)]).departed).toBe(false);
  });

  it("ignores inaccurate fixes", () => {
    expect(feed([at(10, 300, 12, 200), at(10.5, 500, 12, 200)]).departed).toBe(false);
  });

  it("triggers when too far away to have walked (e.g. app was asleep)", () => {
    const st = feed([at(5, 3000, null)]);
    expect(st.departed).toBe(true);
    expect(st.reason).toBe("far_away");
  });

  it("does not use 'far away' when the distance is walkable in the time", () => {
    // 1 km after 2 hours is a walk.
    expect(feed([at(120, 1000, null)]).departed).toBe(false);
  });

  it("ignores everything during the grace period after parking", () => {
    expect(feed([at(0.5, 3000, 15), at(1, 3500, 15)]).departed).toBe(false);
    const bt = updateDeparture(initialDepartureState(SPOT, T0), { type: "bluetooth_car_connected", timestamp: T0 + 30_000 });
    expect(bt.departed).toBe(false);
  });

  it("triggers when the phone reconnects to the car's Bluetooth", () => {
    const st = updateDeparture(initialDepartureState(SPOT, T0), { type: "bluetooth_car_connected", timestamp: T0 + 40 * MIN });
    expect(st).toMatchObject({ departed: true, reason: "bluetooth" });
  });

  it("simulated departure (demo) triggers immediately", () => {
    const st = updateDeparture(initialDepartureState(SPOT, T0), { type: "simulated", timestamp: T0 + 1000 });
    expect(st).toMatchObject({ departed: true, reason: "simulated" });
  });

  it("is final once departed", () => {
    const st = feed([at(5, 3000, null)]);
    expect(feed([at(60, 0, 0)], st)).toBe(st);
  });
});

describe("departureNotice", () => {
  it("names the user's parking app", () => {
    const n = departureNotice("Hornsgatan", getOperator("easypark"));
    expect(n.title).toBe("Du har åkt. Glöm inte att stoppa parkeringen!");
    expect(n.body).toContain("EasyPark");
    expect(n.actionLabel).toBe("Stoppa i EasyPark");
  });

  it("falls back to a generic text without a chosen app", () => {
    expect(departureNotice("Hornsgatan", null).actionLabel).toBe("Öppna parkeringsappen");
  });
});

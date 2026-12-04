import { describe, expect, it } from "vitest";
import { fromRows, mergeAccount, toRows, type AccountData } from "../src/account-sync.ts";

const settings = { lang: "sv", operatorId: "easypark", selectedPlate: "ABC123", studded: false, detectParking: true, notif: { soon: true, soonMinutes: 15 } };
const phone: AccountData = {
  cars: [{ plate: "ABC123" }, { plate: "XYZ99A", note: "Jobbet" }],
  places: [{ id: "p1", name: "Hemma", lat: 59.33, lng: 18.05, auto: true }],
  history: [{ street: "Kungsholmsgatan 10", zone: "Taxa 3", start: 1_700_000_000_000, end: 1_700_000_360_000, costSek: 26, lat: 59.33, lng: 18.03 }],
  settings,
};

describe("account sync rows", () => {
  it("round-trips phone data through table rows", () => {
    const rows = toRows("u1", phone);
    expect(rows.vehicles).toEqual([
      { user_id: "u1", license_plate: "ABC123", nickname: null },
      { user_id: "u1", license_plate: "XYZ99A", nickname: "Jobbet" },
    ]);
    expect(rows.history[0]?.started_at).toBe(new Date(1_700_000_000_000).toISOString());
    expect(fromRows(rows)).toEqual(phone);
  });

  it("keeps at most 50 history items", () => {
    const many = Array.from({ length: 70 }, (_, i) => ({ street: "X", zone: null, start: i * 1000, end: i * 1000 + 1 }));
    expect(toRows("u", { ...phone, history: many }).history).toHaveLength(50);
  });

  it("handles an account without settings", () => {
    expect(fromRows({ profile: null, vehicles: [], places: [], history: [] })).toEqual({ settings: null, cars: [], places: [], history: [] });
  });
});

describe("mergeAccount (signing in on a phone that has data)", () => {
  it("keeps cars, places and history from both; account settings win", () => {
    const remote: AccountData = {
      cars: [{ plate: "DEF456" }, { plate: "ABC123" }],
      places: [{ id: "p2", name: "Jobbet", lat: 59.34, lng: 18.06, auto: false }],
      history: [{ street: "Hornsgatan 1", zone: "Taxa 2", start: 1_600_000_000_000, end: 1_600_000_100_000 }],
      settings: { ...settings, operatorId: "parkster", selectedPlate: "DEF456", notif: { soon: false } },
    };
    const m = mergeAccount(phone, remote);
    expect(m.cars.map((c) => c.plate)).toEqual(["DEF456", "ABC123", "XYZ99A"]);
    expect(m.places.map((p) => p.id)).toEqual(["p2", "p1"]);
    expect(m.history.map((h) => h.street)).toEqual(["Kungsholmsgatan 10", "Hornsgatan 1"]);
    expect(m.settings?.operatorId).toBe("parkster");
    expect(m.settings?.selectedPlate).toBe("DEF456");
    expect(m.settings?.notif).toEqual({ soon: false, soonMinutes: 15 });
  });

  it("uses the phone's settings when the account has none", () => {
    const m = mergeAccount(phone, { cars: [], places: [], history: [], settings: null });
    expect(m).toEqual(phone);
  });

  it("picks a car that exists when the selected one is gone", () => {
    const m = mergeAccount({ ...phone, cars: [], settings: { ...settings, selectedPlate: "GONE1" } },
      { cars: [{ plate: "NEW1" }], places: [], history: [], settings: { ...settings, selectedPlate: "GONE2" } });
    expect(m.settings?.selectedPlate).toBe("NEW1");
  });
});

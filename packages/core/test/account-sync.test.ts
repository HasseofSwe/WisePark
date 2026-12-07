import { describe, expect, it } from "vitest";
import { HISTORY_MAX, fromRows, mergeAccount, toRows, type AccountData } from "../src/account-sync.ts";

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

  it("keeps at most HISTORY_MAX history items", () => {
    const many = Array.from({ length: HISTORY_MAX + 20 }, (_, i) => ({ street: "X", zone: null, start: i * 1000, end: i * 1000 + 1 }));
    expect(toRows("u", { ...phone, history: many }).history).toHaveLength(HISTORY_MAX);
  });

  it("round-trips history details (car, payment app, answer, proof id)", () => {
    const details = { plate: "ABC123", operatorId: "parkster", paid: true, costEstimated: true, accuracy: 6, proofId: "WP-AAAA-BBBB", answer: { tone: "ok" as const, label: "Du får stå här", big: "till mån 23:59", sub: "Städning tis 00–06." } };
    const d = { ...phone, history: [{ ...phone.history[0]!, details }] };
    const rows = toRows("u1", d);
    expect(rows.history[0]?.details).toEqual(details);
    expect(fromRows(rows).history[0]?.details).toEqual(details);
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

  it("keeps parkings removed on the phone out of the merge", () => {
    const remote: AccountData = { cars: [], places: [], history: [{ street: "Hornsgatan 1", zone: null, start: 1_600_000_000_000, end: 1_600_000_100_000 }], settings: null };
    const m = mergeAccount(phone, remote, [1_600_000_000_000]);
    expect(m.history.map((h) => h.street)).toEqual(["Kungsholmsgatan 10"]);
  });

  it("uses the phone's settings when the account has none", () => {
    const m = mergeAccount(phone, { cars: [], places: [], history: [], settings: null });
    expect(m).toEqual(phone);
  });

  it("phone's unsaved change wins when the phone is passed as the newer side", () => {
    // The account still has the place with "Fråga om bevakning" off; the phone switched it on but closed before saving.
    const remote: AccountData = { ...phone, places: [{ ...phone.places[0]!, auto: false }, { id: "p2", name: "Jobbet", lat: 59.34, lng: 18.06, auto: true }] };
    const mine: AccountData = { ...phone, places: [{ ...phone.places[0]!, auto: true }] };
    expect(mergeAccount(mine, remote).places.find((p) => p.id === "p1")?.auto).toBe(false);
    const m = mergeAccount(remote, mine);
    expect(m.places.find((p) => p.id === "p1")?.auto).toBe(true);
    expect(m.places.map((p) => p.id).sort()).toEqual(["p1", "p2"]);
  });

  it("picks a car that exists when the selected one is gone", () => {
    const m = mergeAccount({ ...phone, cars: [], settings: { ...settings, selectedPlate: "GONE1" } },
      { cars: [{ plate: "NEW1" }], places: [], history: [], settings: { ...settings, selectedPlate: "GONE2" } });
    expect(m.settings?.selectedPlate).toBe("NEW1");
  });
});

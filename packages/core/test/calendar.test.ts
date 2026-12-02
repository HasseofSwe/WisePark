import { describe, expect, it } from "vitest";
import { easterSunday, holidayOn, isDayBeforeRedDay, isRedDay, signDayType, swedishHolidays, upcomingHolidays } from "../src/calendar.ts";
import { clock, pDisc } from "../src/pdisc.ts";
import { inStuddedSeason, seasonalWarnings } from "../src/seasonal.ts";
import { initialParkDetect, nearestPlace, updateParkDetect } from "../src/park-detect.ts";

describe("calendar", () => {
  it("computes Easter", () => {
    expect(easterSunday(2026)).toEqual({ y: 2026, m: 4, d: 5 });
    expect(easterSunday(2027)).toEqual({ y: 2027, m: 3, d: 28 });
  });
  it("finds movable holidays", () => {
    expect(holidayOn({ y: 2026, m: 6, d: 20 })?.sv).toBe("Midsommardagen");
    expect(holidayOn({ y: 2026, m: 6, d: 19 })?.sv).toBe("Midsommarafton");
    expect(holidayOn({ y: 2026, m: 10, d: 31 })?.sv).toBe("Alla helgons dag");
    expect(holidayOn({ y: 2026, m: 5, d: 14 })?.sv).toBe("Kristi himmelsfärds dag");
    expect(swedishHolidays(2026)).toHaveLength(16);
  });
  it("classifies sign days", () => {
    expect(isRedDay({ y: 2026, m: 12, d: 6 })).toBe(true); // Sunday
    expect(signDayType({ y: 2026, m: 12, d: 5 })).toBe("day_before_red"); // Saturday
    expect(signDayType({ y: 2026, m: 12, d: 23 })).toBe("day_before_red"); // before julafton
    expect(signDayType({ y: 2026, m: 12, d: 2 })).toBe("weekday");
    expect(isDayBeforeRedDay({ y: 2026, m: 12, d: 24 })).toBe(false); // itself red
  });
  it("lists upcoming holidays across new year", () => {
    expect(upcomingHolidays({ y: 2026, m: 12, d: 28 }, 10).map((h) => h.sv)).toEqual(["Nyårsafton", "Nyårsdagen", "Trettondedag jul"]);
  });
});

describe("p-skiva", () => {
  it("rounds up to the next half hour", () => {
    const r = pDisc(14 * 60 + 10, 120);
    expect(clock(r.setTo)).toBe("14:30");
    expect(clock(r.leaveBy)).toBe("16:30");
    expect(clock(r.remindAt)).toBe("16:15");
  });
  it("keeps an exact half hour", () => {
    expect(clock(pDisc(9 * 60 + 30, 60).setTo)).toBe("09:30");
  });
  it("wraps past midnight", () => {
    expect(clock(pDisc(23 * 60 + 50, 60).leaveBy)).toBe("01:00");
  });
});

describe("seasonal", () => {
  it("knows the studded tyre season", () => {
    expect(inStuddedSeason({ y: 2026, m: 12, d: 2 })).toBe(true);
    expect(inStuddedSeason({ y: 2026, m: 4, d: 16 })).toBe(false);
  });
  it("warns only drivers with studded tyres", () => {
    const today = { y: 2026, m: 12, d: 2 };
    expect(seasonalWarnings(today, { studdedTyres: true }).some((w) => w.kind === "studded_ban")).toBe(true);
    expect(seasonalWarnings(today, { studdedTyres: false }).some((w) => w.kind === "studded_ban")).toBe(false);
  });
  it("date parking uses tomorrow's date", () => {
    const w = seasonalWarnings({ y: 2026, m: 12, d: 2 }, { studdedTyres: false }).find((x) => x.kind === "date_parking");
    expect(w).toEqual({ kind: "date_parking", tonightOddDate: true });
  });
});

describe("park detection", () => {
  const t0 = 1_000_000;
  it("fires after driving then standing still for 2 minutes", () => {
    let s = initialParkDetect();
    s = updateParkDetect(s, { lat: 59.33, lng: 18.06, timestamp: t0, speed: 12 }).state;
    s = updateParkDetect(s, { lat: 59.331, lng: 18.06, timestamp: t0 + 30_000, speed: 0 }).state;
    const mid = updateParkDetect(s, { lat: 59.331, lng: 18.06, timestamp: t0 + 90_000, speed: 0 });
    expect(mid.parkedAt).toBeNull();
    const done = updateParkDetect(mid.state, { lat: 59.331, lng: 18.0601, timestamp: t0 + 160_000, speed: 0 });
    expect(done.parkedAt).toEqual({ lat: 59.331, lng: 18.06 });
    expect(updateParkDetect(done.state, { lat: 59.331, lng: 18.06, timestamp: t0 + 400_000, speed: 0 }).parkedAt).toBeNull();
  });
  it("never fires without driving first", () => {
    let s = initialParkDetect();
    for (let i = 0; i < 10; i++) {
      const r = updateParkDetect(s, { lat: 59.33, lng: 18.06, timestamp: t0 + i * 60_000, speed: 0 });
      expect(r.parkedAt).toBeNull();
      s = r.state;
    }
  });
  it("matches saved places", () => {
    const places = [{ id: "a", lat: 59.3326, lng: 18.0649 }, { id: "b", lat: 59.34, lng: 18.05 }];
    expect(nearestPlace({ lat: 59.3327, lng: 18.065 }, places)?.id).toBe("a");
    expect(nearestPlace({ lat: 59.36, lng: 18.0 }, places)).toBeNull();
  });
});

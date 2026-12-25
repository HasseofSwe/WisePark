import { describe, expect, it } from "vitest";
import { easterSunday, holidayOn, isDayBeforeRedDay, isRedDay, signDayType, swedishHolidays, upcomingHolidays } from "../src/calendar.ts";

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



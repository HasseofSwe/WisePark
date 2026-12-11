/**
 * Swedish calendar rules that matter for parking signs.
 *
 * On Swedish signs, red times apply on Sundays and public holidays
 * ("helgdag"), and times in parentheses apply on the day before ("dag före
 * söndag och helgdag"). Vägmärkesförordningen also counts midsommarafton,
 * julafton and nyårsafton as helgdag.
 *
 * Dates are plain calendar dates (Stockholm local), no time zone maths.
 */

export interface CalDate {
  y: number;
  /** 1-12 */
  m: number;
  /** 1-31 */
  d: number;
}

export interface Holiday {
  date: CalDate;
  sv: string;
  en: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const dateKey = (c: CalDate) => `${c.y}-${pad(c.m)}-${pad(c.d)}`;

function toUtc(c: CalDate): Date {
  return new Date(Date.UTC(c.y, c.m - 1, c.d));
}
function fromUtc(d: Date): CalDate {
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}
export function addDays(c: CalDate, n: number): CalDate {
  const d = toUtc(c);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUtc(d);
}
/** ISO weekday, 1 = Monday ... 7 = Sunday. */
export function weekdayOf(c: CalDate): number {
  const w = toUtc(c).getUTCDay();
  return w === 0 ? 7 : w;
}

/** Easter Sunday (Gregorian, anonymous algorithm). */
export function easterSunday(y: number): CalDate {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { y, m: month, d: day };
}

/** First date from `from` (inclusive) that falls on ISO weekday `wd`. */
function firstWeekdayFrom(from: CalDate, wd: number): CalDate {
  let c = from;
  while (weekdayOf(c) !== wd) c = addDays(c, 1);
  return c;
}

/** Public holidays plus the three "aftnar" that signs treat as holidays. */
export function swedishHolidays(y: number): Holiday[] {
  const easter = easterSunday(y);
  const midsommardagen = firstWeekdayFrom({ y, m: 6, d: 20 }, 6);
  const list: Holiday[] = [
    { date: { y, m: 1, d: 1 }, sv: "Nyårsdagen", en: "New Year's Day" },
    { date: { y, m: 1, d: 6 }, sv: "Trettondedag jul", en: "Epiphany" },
    { date: addDays(easter, -2), sv: "Långfredagen", en: "Good Friday" },
    { date: easter, sv: "Påskdagen", en: "Easter Sunday" },
    { date: addDays(easter, 1), sv: "Annandag påsk", en: "Easter Monday" },
    { date: { y, m: 5, d: 1 }, sv: "Första maj", en: "May Day" },
    { date: addDays(easter, 39), sv: "Kristi himmelsfärds dag", en: "Ascension Day" },
    { date: addDays(easter, 49), sv: "Pingstdagen", en: "Whit Sunday" },
    { date: { y, m: 6, d: 6 }, sv: "Sveriges nationaldag", en: "National Day" },
    { date: addDays(midsommardagen, -1), sv: "Midsommarafton", en: "Midsummer Eve" },
    { date: midsommardagen, sv: "Midsommardagen", en: "Midsummer Day" },
    { date: firstWeekdayFrom({ y, m: 10, d: 31 }, 6), sv: "Alla helgons dag", en: "All Saints' Day" },
    { date: { y, m: 12, d: 24 }, sv: "Julafton", en: "Christmas Eve" },
    { date: { y, m: 12, d: 25 }, sv: "Juldagen", en: "Christmas Day" },
    { date: { y, m: 12, d: 26 }, sv: "Annandag jul", en: "Boxing Day" },
    { date: { y, m: 12, d: 31 }, sv: "Nyårsafton", en: "New Year's Eve" },
  ];
  return list.sort((a, b) => dateKey(a.date).localeCompare(dateKey(b.date)));
}

export function holidayOn(c: CalDate): Holiday | null {
  const k = dateKey(c);
  return swedishHolidays(c.y).find((h) => dateKey(h.date) === k) ?? null;
}

/** Red day on a sign: Sunday or holiday. */
export function isRedDay(c: CalDate): boolean {
  return weekdayOf(c) === 7 || holidayOn(c) !== null;
}

/** "Dag före söndag och helgdag": the parenthesis times on signs. */
export function isDayBeforeRedDay(c: CalDate): boolean {
  return !isRedDay(c) && isRedDay(addDays(c, 1));
}

/** Which kind of day the sign treats `c` as. */
export type SignDay = "weekday" | "day_before_red" | "red";
export function signDayType(c: CalDate): SignDay {
  if (isRedDay(c)) return "red";
  if (isDayBeforeRedDay(c)) return "day_before_red";
  return "weekday";
}

/** Holidays (not plain Sundays) from `from` within `days` days. */
export function upcomingHolidays(from: CalDate, days: number): Holiday[] {
  const end = dateKey(addDays(from, days));
  const start = dateKey(from);
  return [...swedishHolidays(from.y), ...swedishHolidays(from.y + 1)].filter((h) => {
    const k = dateKey(h.date);
    return k >= start && k <= end;
  });
}

/** Stockholm calendar date for an instant. */
export function stockholmDate(at: Date): CalDate {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get("year"), m: get("month"), d: get("day") };
}

/** ISO-8601 week number (weeks start on Monday, week 1 holds the first Thursday). */
export function isoWeekNumber(c: CalDate): number {
  const d = toUtc(c);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

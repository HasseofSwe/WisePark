/** Texts for Mina platser: "fre 11 dec 00:00", "Fre 00–06, jämna veckor". */
import { isoWeek, stockholmDate, type PlaceRule } from "../../packages/core/src/index.ts";
import { translate, type Lang } from "./i18n";

const DAYS: Record<Lang, string[]> = {
  sv: ["", "Mån", "Tis", "Ons", "Tor", "Fre", "Lör", "Sön"],
  en: ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
};
const DAYS_LONG: Record<Lang, string[]> = {
  sv: ["", "måndag", "tisdag", "onsdag", "torsdag", "fredag", "lördag", "söndag"],
  en: ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
};
const MONTHS: Record<Lang, string[]> = {
  sv: ["", "jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"],
  en: ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

export const dayShort = (lang: Lang, d: number) => DAYS[lang][d];
const pad = (n: number) => String(n).padStart(2, "0");
export const hourText = (min: number) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
const hh = (min: number) => (min % 60 === 0 ? pad(Math.floor(min / 60) % 24) : hourText(min));

/** "Fre 00–06, jämna veckor" */
export function ruleText(lang: Lang, r: PlaceRule): string {
  const days = [...r.days].sort().map((d) => DAYS[lang][d]).join(", ");
  const weeks = translate(lang, r.weeks === "even" ? "pl.weekEven" : r.weeks === "odd" ? "pl.weekOdd" : "pl.weekAll");
  return `${days} ${hh(r.start)}–${hh(r.end === 1440 ? 0 : r.end)}, ${weeks}`;
}

function stockholmHm(at: number): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at));
}
function weekdayIso(at: number): number {
  const c = stockholmDate(new Date(at));
  const w = new Date(Date.UTC(c.y, c.m - 1, c.d)).getUTCDay();
  return w === 0 ? 7 : w;
}

/** "fredag 00:00" within 6 days, otherwise "fre 11 dec 00:00". */
export function banTimeText(lang: Lang, at: number, now = Date.now()): string {
  const c = stockholmDate(new Date(at));
  const wd = weekdayIso(at);
  if (at - now < 6 * 86_400_000) return `${DAYS_LONG[lang][wd]} ${stockholmHm(at)}`;
  const day = DAYS[lang][wd].toLowerCase();
  return lang === "sv" ? `${day} ${c.d} ${MONTHS.sv[c.m]} ${stockholmHm(at)}` : `${DAYS[lang][wd]} ${c.d} ${MONTHS.en[c.m]} ${stockholmHm(at)}`;
}

export const banWeek = (at: number) => isoWeek(stockholmDate(new Date(at)));

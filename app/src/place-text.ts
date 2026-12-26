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

/** "Fre 00–06, jämna veckor" / "Första fre i månaden, apr–okt" / "12 maj 2027 08–16" */
export function ruleText(lang: Lang, r: PlaceRule): string {
  const time = `${hh(r.start)}–${hh(r.end === 1440 ? 0 : r.end)}`;
  if (r.date) return lang === "sv" ? `${r.date.d} ${MONTHS.sv[r.date.m]} ${r.date.y} ${time}` : `${r.date.d} ${MONTHS.en[r.date.m]} ${r.date.y} ${time}`;
  const days = [...r.days].sort().map((d) => DAYS[lang][d]).join(", ");
  const parts: string[] = [];
  if (r.nth?.length) parts.push(translate(lang, r.nth.includes(-1) ? "pl.nthLast" : "pl.nthFirst"));
  else parts.push(translate(lang, r.weeks === "even" ? "pl.weekEven" : r.weeks === "odd" ? "pl.weekOdd" : "pl.weekAll"));
  if (r.months?.length) {
    const m = [...r.months].sort((x, y) => x - y);
    const run = m.every((v, i) => i === 0 || v === m[i - 1] + 1);
    parts.push(run && m.length > 2 ? `${MONTHS[lang][m[0]]}–${MONTHS[lang][m[m.length - 1]]}` : m.map((v) => MONTHS[lang][v]).join(", "));
  }
  return `${days} ${time}, ${parts.join(", ")}`;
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

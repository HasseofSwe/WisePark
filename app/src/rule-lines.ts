/** "Regler här": at most three short lines about the rules at the place where the car stands. No prices. */
import type { Assessment, Rule, TimeWindow } from "../../packages/core/src/index.ts";
import type { Lang } from "./i18n";

const DAY: Record<Lang, string[]> = {
  sv: ["", "mån", "tis", "ons", "tors", "fre", "lör", "sön"],
  en: ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
};
const hh = (m: number) => String(Math.floor((m % 1440) / 60)).padStart(2, "0");

/** "mån–fre", "lör" or "mån, ons". */
export function daysText(lang: Lang, days: number[]): string {
  const d = [...new Set(days)].sort((a, b) => a - b);
  if (!d.length) return "";
  if (d.length === 7) return lang === "sv" ? "alla dagar" : "every day";
  const run = d.length > 2 && d.every((v, i) => i === 0 || v === d[i - 1] + 1);
  return run ? `${DAY[lang][d[0]]}–${DAY[lang][d[d.length - 1]]}` : d.map((v) => DAY[lang][v]).join(", ");
}

const win = (lang: Lang, w: TimeWindow) => `${daysText(lang, w.days)} ${hh(w.start)}–${hh(w.end)}`.trim();

function lineFor(lang: Lang, r: Rule): string {
  const sv = lang === "sv";
  if (r.kind === "paid") return `${sv ? "Avgift" : "Fee"} ${win(lang, r.window)}`;
  if (r.kind === "service_day") return `${sv ? "Städning" : "Street cleaning"} ${win(lang, r.window)}`;
  if (r.kind === "max_duration") return `${sv ? "Max" : "Max"} ${Math.round(r.minutes / 60 * 10) / 10} ${sv ? "tim" : "h"} ${win(lang, r.window)}`;
  return `${sv ? "Förbud" : "No parking"} ${win(lang, r.window)}`;
}

export function ruleLines(a: Assessment | null | undefined, lang: Lang, max = 3): string[] {
  if (!a) return [];
  const out: string[] = [];
  for (const u of [...a.upcoming].sort((x, y) => x.minutesUntil - y.minutesUntil)) {
    const text = lineFor(lang, u.rule);
    if (!out.includes(text)) out.push(text);
    if (out.length >= max) break;
  }
  return out;
}

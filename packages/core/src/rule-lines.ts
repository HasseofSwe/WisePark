/** "Regler här": at most three short lines about the rules at the place where the car stands. No prices. */
import type { Assessment, Rule, TimeWindow } from "./rules.ts";

type Lang = "sv" | "en";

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

/** [rules]: all rules at the place. Only used when parking is forbidden right now: the bans come first (upcoming does not list what already applies). */
export function ruleLines(a: Assessment | null | undefined, lang: Lang, max = 3, rules: Rule[] = []): string[] {
  if (!a) return [];
  const out: string[] = [];
  if (!a.allowedNow) {
    const bans = new Map<string, Rule>();
    for (const r of rules) {
      if (r.kind !== "no_parking" && r.kind !== "service_day") continue;
      const k = `${r.kind}:${r.window.start}-${r.window.end}`, have = bans.get(k);
      bans.set(k, { ...r, window: { ...r.window, days: [...(have?.window.days ?? []), ...r.window.days] } });
    }
    for (const r of bans.values()) if (out.length < max) out.push(lineFor(lang, r));
    if (out.length) return out;
  }
  for (const u of [...a.upcoming].sort((x, y) => x.minutesUntil - y.minutesUntil)) {
    const text = lineFor(lang, u.rule);
    if (!out.includes(text)) out.push(text);
    if (out.length >= max) break;
  }
  return out;
}

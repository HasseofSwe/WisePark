/**
 * Turns a rule assessment into the one answer the user cares about:
 * "Du får stå här till mån 23:59", plus a short line and a map label.
 */
import type { Assessment } from "../../packages/core/src/index.ts";
import { reasonText, type Key, type Lang } from "./i18n";

type TFn = (k: Key, v?: Record<string, string | number>) => string;
export type Tone = "ok" | "warn" | "no";

export interface Answer {
  tone: Tone;
  label: string;
  big: string;
  sub: string;
  map: { tone: "free" | "paid" | "no"; label: string };
}

/** "16:00 i dag", "imorgon 07:00" or "mån 23:59". */
export function whenText(lang: Lang, t: TFn, ms: number, now = Date.now()): string {
  const loc = lang === "sv" ? "sv-SE" : "en-GB";
  const d = new Date(ms);
  const hm = d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" });
  const day = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const n = new Date(now);
  const tm = new Date(now + 86_400_000);
  if (day(d) === day(n)) return `${hm} ${t("ans.today")}`;
  if (day(d) === day(tm)) return `${t("ans.tomorrow")} ${hm}`;
  return `${d.toLocaleDateString(loc, { weekday: "short" }).replace(".", "")} ${hm}`;
}

export function answerFor(a: Assessment | null, lang: Lang, t: TFn, now = Date.now(), opts: { unclear?: boolean | { what?: string; general?: boolean }; reason?: string } = {}): Answer {
  if (!a)
    return { tone: "warn", label: t("ans.unsure"), big: t("ans.unsureBig"), sub: opts.reason ? `${opts.reason}.` : t("ans.unsureSub"), map: { tone: "no", label: "?" } };
  if (!a.allowedNow)
    return {
      tone: "no",
      label: t("ans.not"),
      big: t("ans.notBig"),
      sub: a.blockers.map((b) => reasonText(lang, b)).join(". ") + ".",
      map: { tone: "no", label: t("map.no") },
    };
  const at = (min: number) => whenText(lang, t, now + min * 60_000, now);
  const paid = a.upcoming.find((u) => u.rule.kind === "paid");
  const cleaning = a.upcoming.find((u) => u.rule.kind === "service_day");
  let price = a.paidNow && a.pricePerHourSek !== null ? t("ans.paidNow", { price: a.pricePerHourSek }) : t("ans.free");
  if (!a.paidNow && paid) price += `, ${t("ans.paidFrom", { time: at(paid.minutesUntil) })}`;
  const u = opts.unclear;
  const caveat = !u ? ""
    : typeof u === "object" && u.general ? ` ${t("ans.general")}`
    : typeof u === "object" && u.what ? ` ${t("ans.unclearWhat", { what: u.what })}`
    : ` ${t("ans.unclear")}`;
  const sub = `${price}.` + (cleaning ? ` ${t("ans.cleaning", { time: at(cleaning.minutesUntil) })}` : "") + caveat;
  const soon = a.minutesUntilDeadline !== null && a.minutesUntilDeadline < 60;
  return {
    tone: soon || (u && !(typeof u === "object" && u.general)) ? "warn" : "ok",
    label: t("ans.may"),
    big: a.minutesUntilDeadline !== null ? t("ans.until", { time: at(a.minutesUntilDeadline) }) : t("ans.noLimit"),
    sub,
    map: a.paidNow && a.pricePerHourSek !== null
      ? { tone: "paid", label: t("map.price", { price: a.pricePerHourSek }) }
      : { tone: "free", label: t("ans.free") },
  };
}

/** Price line for the confirmation sheet. */
export function priceText(a: Assessment, lang: Lang, t: TFn, now = Date.now()): string {
  if (a.paidNow && a.pricePerHourSek !== null) return t("map.price", { price: a.pricePerHourSek });
  const paid = a.upcoming.find((u) => u.rule.kind === "paid");
  if (paid && paid.rule.kind === "paid")
    return t("conf.priceLater", { price: paid.rule.pricePerHourSek, time: whenText(lang, t, now + paid.minutesUntil * 60_000, now) });
  return t("conf.priceFree");
}

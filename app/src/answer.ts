/**
 * Turns a rule assessment into the one answer the user cares about:
 * "Du får stå här till mån 23:59", plus a short line and a map label.
 */
import type { Assessment } from "../../packages/core/src/index.ts";
import { reasonText, type Key, type Lang } from "./i18n";

type TFn = (k: Key, v?: Record<string, string | number>) => string;
export type Tone = "ok" | "warn" | "no" | "info";

export interface Answer {
  tone: Tone;
  label: string;
  big: string;
  sub: string;
  map: { tone: "free" | "paid" | "no"; label: string };
}

/** "16:00 i dag", "imorgon 07:00" or "måndag 08:00". */
export function whenText(lang: Lang, t: TFn, ms: number, now = Date.now()): string {
  const loc = lang === "sv" ? "sv-SE" : "en-GB";
  const d = new Date(ms);
  const hm = d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" });
  const day = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const n = new Date(now);
  const tm = new Date(now + 86_400_000);
  if (day(d) === day(n)) return `${hm} ${t("ans.today")}`;
  if (day(d) === day(tm)) return `${t("ans.tomorrow")} ${hm}`;
  return `${d.toLocaleDateString(loc, { weekday: "long" })} ${hm}`;
}

/** "Avgift 26 kr/tim", or just "Avgift" when the amount is unknown (read from a sign). */
function feeText(t: TFn, price: number | null): string {
  return price && price > 0 ? t("ans.feeAmount", { price }) : t("ans.fee");
}

export function answerFor(a: Assessment | null, lang: Lang, t: TFn, now = Date.now(), opts: { unclear?: boolean | { what?: string; general?: boolean }; reason?: string; extra?: string | null; noPermission?: boolean } = {}): Answer {
  if (!a && opts.noPermission)
    return { tone: "no", label: t("ans.noPermLabel"), big: t("ans.noPermBig"), sub: t("ans.noPermSub"), map: { tone: "no", label: t("map.no") } };
  if (!a)
    return { tone: "warn", label: opts.reason ?? t("ans.unsure"), big: t("ans.unsureBig"), sub: t("ans.unsureSub"), map: { tone: "no", label: "?" } };
  const at = (min: number) => whenText(lang, t, now + min * 60_000, now);
  if (!a.allowedNow)
    return {
      tone: "no",
      label: t("ans.not"),
      big: t("ans.notBig"),
      sub: a.blockers.map((b) => reasonText(lang, b)).join(". ") + "." + (a.blockedUntil != null ? ` ${t("ans.againFrom", { time: at(a.blockedUntil) })}` : ""),
      map: { tone: "no", label: t("map.no") },
    };
  const paidRule = a.upcoming.find((u) => u.rule.kind === "paid");
  const cleaning = a.upcoming.find((u) => u.rule.kind === "service_day");
  // Older results (server) lack the new fields: fall back to the upcoming list.
  const nextPaid = a.nextPaidStart !== undefined ? a.nextPaidStart : a.paidNow ? null : paidRule?.minutesUntil ?? null;
  const paidUntil = a.paidUntil ?? null;
  const upcomingPrice = paidRule?.rule.kind === "paid" ? paidRule.rule.pricePerHourSek : null;
  let price: string;
  if (a.paidNow) {
    const fee = feeText(t, a.pricePerHourSek);
    price = paidUntil != null ? t("ans.paidUntil", { fee, time: at(paidUntil) }) : t("ans.paidAlways", { fee });
    if (paidUntil != null) price += " " + (nextPaid != null ? t("ans.thenFreeUntil", { time: at(nextPaid) }) : t("ans.thenFree"));
  } else {
    price = nextPaid != null ? t("ans.freeThenFee", { fee: feeText(t, upcomingPrice ?? a.pricePerHourSek), time: at(nextPaid) }) : t("ans.freeNoFee");
  }
  const u = opts.unclear;
  const caveat = !u ? ""
    : typeof u === "object" && u.general ? ` ${t("ans.general")}`
    : typeof u === "object" && u.what ? ` ${t("ans.unclearWhat", { what: u.what })}`
    : ` ${t("ans.unclear")}`;
  const showCleaning = !!cleaning;
  const sub = (opts.extra ? `${opts.extra} ` : "") + price + (showCleaning ? ` ${t("ans.cleaning", { time: at(cleaning.minutesUntil) })}` : "") + caveat;
  const soon = a.minutesUntilDeadline !== null && a.minutesUntilDeadline < 60;
  const big = a.minutesUntilDeadline !== null ? t("ans.until", { time: at(a.minutesUntilDeadline) })
    : a.paidNow ? (paidUntil != null ? t("ans.feeUntilBig", { time: at(paidUntil) }) : t("ans.noLimit"))
    : nextPaid != null ? t("ans.freeUntilBig", { time: at(nextPaid) })
    : t("ans.freeNoLimit");
  // General rules (no local rules in the city's data) are yellow: the data has no bans, so a sign may still forbid parking.
  const general = !!u && typeof u === "object" && !!u.general;
  return {
    tone: soon || u ? "warn" : "ok",
    label: general ? t("ans.checkSign") : t("ans.may"),
    big,
    sub,
    map: a.paidNow
      ? { tone: "paid", label: a.pricePerHourSek ? t("map.price", { price: a.pricePerHourSek }) : t("ans.fee") }
      : { tone: "free", label: t("ans.free") },
  };
}

/** "Boendeparkering Södermalm: ingen timavgift för dig." etc., from the user's car and permits. */
export function permitNote(chk: { boende?: boolean; boendeExpired?: boolean; boendeNoPeriod?: boolean; spotFor?: string[] } | null | undefined, boendeArea: string | null | undefined, t: TFn): string | null {
  if (!chk) return null;
  if (chk.boendeExpired) return t("boende.expiredNote");
  if (chk.boendeNoPeriod) return t("boende.noPeriodNote");
  if (chk.spotFor?.includes("rorelsehindrad")) return t("veh.prhNote");
  if (chk.spotFor?.includes("laddande_elbil")) return t("veh.chargeNote");
  if (chk.boende) return t("veh.boendeNote", { area: boendeArea ?? "" });
  return null;
}

/** Price line for the confirmation sheet. */
export function priceText(a: Assessment, lang: Lang, t: TFn, now = Date.now()): string {
  if (a.paidNow && a.pricePerHourSek) return t("map.price", { price: a.pricePerHourSek });
  if (a.paidNow) return t("ans.fee");
  const paid = a.upcoming.find((u) => u.rule.kind === "paid");
  if (paid && paid.rule.kind === "paid")
    return t("conf.priceLater", { price: paid.rule.pricePerHourSek, time: whenText(lang, t, now + paid.minutesUntil * 60_000, now) });
  return t("conf.priceFree");
}

/**
 * Parking history: months, totals, estimated fee and a proof id.
 * Pure functions so they can be tested without the app.
 */
import type { Rule, Weekday } from "./rules.ts";
import { stockholmLocalTime } from "./time.ts";

/** How long history is kept (phone and account). */
export const HISTORY_KEEP_DAYS = 730;
/** Safety cap on the number of parkings kept. */
export const HISTORY_CAP = 1000;

export interface HistoryLike { start: number; end: number; costSek?: number }

/** Drop parkings older than two years and keep at most HISTORY_CAP, newest first. */
export function pruneHistory<T extends HistoryLike>(items: T[], now: number): T[] {
  const cutoff = now - HISTORY_KEEP_DAYS * 86_400_000;
  return items.filter((h) => h.start >= cutoff).sort((a, b) => b.start - a.start).slice(0, HISTORY_CAP);
}

/** "2026-12" in Stockholm time. */
export function monthKey(ms: number): string {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit" }).formatToParts(new Date(ms));
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}`;
}

export interface MonthGroup<T> { key: string; items: T[]; count: number; minutes: number; costSek: number; hasCost: boolean }

/** Groups parkings by month (newest month first) with totals. */
export function groupByMonth<T extends HistoryLike>(items: T[]): MonthGroup<T>[] {
  const map = new Map<string, T[]>();
  for (const h of [...items].sort((a, b) => b.start - a.start)) {
    const k = monthKey(h.start);
    const list = map.get(k);
    if (list) list.push(h);
    else map.set(k, [h]);
  }
  return [...map.entries()].map(([key, list]) => {
    const withCost = list.filter((h) => h.costSek !== undefined);
    return {
      key,
      items: list,
      count: list.length,
      minutes: list.reduce((s, h) => s + parkedMinutes(h), 0),
      costSek: Math.round(withCost.reduce((s, h) => s + (h.costSek ?? 0), 0) * 100) / 100,
      hasCost: withCost.length > 0,
    };
  });
}

export function parkedMinutes(h: HistoryLike): number {
  return Math.max(0, Math.round((h.end - h.start) / 60_000));
}

/**
 * Estimated fee in SEK for parking from start to end under these rules:
 * every minute inside a paid window costs that window's price (the highest
 * if several overlap). Red days and the user's own paid time are not known
 * here, so this is an estimate ("ca"). Null if no paid rule is known.
 */
export function estimateFee(rules: Rule[] | undefined, start: number, end: number): number | null {
  const paid = (rules ?? []).filter((r): r is Extract<Rule, { kind: "paid" }> => r.kind === "paid");
  if (!paid.length) return null;
  const total = Math.min(Math.max(0, Math.round((end - start) / 60_000)), 31 * 24 * 60);
  const t0 = stockholmLocalTime(new Date(start));
  let week = (t0.weekday - 1) * 1440 + t0.minute;
  let sek = 0;
  for (let i = 0; i < total; i++, week = (week + 1) % (7 * 1440)) {
    const day = (Math.floor(week / 1440) + 1) as Weekday;
    const min = week % 1440;
    let price = 0;
    for (const r of paid) {
      const w = r.window;
      const inside = w.end > w.start
        ? w.days.includes(day) && min >= w.start && min < w.end
        // overnight window: evening part on the listed day, morning part the day after
        : (w.days.includes(day) && min >= w.start) || (w.days.includes((((day + 5) % 7) + 1) as Weekday) && min < w.end);
      if (inside && r.pricePerHourSek > price) price = r.pricePerHourSek;
    }
    sek += price / 60;
  }
  return Math.round(sek * 100) / 100;
}

/**
 * Short id printed on the proof, e.g. "WP-7F3K-29NQ". Computed from what was
 * saved when parking, so a changed time or place gives another id.
 */
export function proofId(h: { start: number; end: number; lat?: number; lng?: number; plate?: string; photoAt?: number[] }): string {
  const s = [h.start, h.end, h.lat?.toFixed(5) ?? "", h.lng?.toFixed(5) ?? "", h.plate ?? "", ...(h.photoAt ?? [])].join("|");
  // FNV-1a, two rounds for 40 bits.
  const fnv = (x: string, seed: number) => {
    let v = seed >>> 0;
    for (let i = 0; i < x.length; i++) {
      v ^= x.charCodeAt(i);
      v = Math.imul(v, 0x01000193) >>> 0;
    }
    return v;
  };
  const a = fnv(s, 0x811c9dc5).toString(36).toUpperCase().padStart(7, "0");
  const b = fnv(s, 0x01000193).toString(36).toUpperCase().padStart(7, "0");
  return `WP-${a.slice(-4)}-${b.slice(-4)}`;
}

/** Sign photos that belong to a parking: taken during it, or up to 30 min before and within 60 m. */
export function photosForParking<P extends { at: number; lat?: number; lng?: number; sessionId?: string }>(
  photos: P[], p: { sessionId: string; start: number; end: number; lat: number; lng: number },
): P[] {
  const near = (x: P) => x.lat !== undefined && x.lng !== undefined && metres(x.lat, x.lng, p.lat, p.lng) <= 60;
  return photos.filter((x) => x.sessionId === p.sessionId || (x.at >= p.start - 30 * 60_000 && x.at <= p.end && near(x)));
}

function metres(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

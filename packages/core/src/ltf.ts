/**
 * Stockholm's open traffic regulations (LTF-Tolken, openparking.stockholm.se).
 * Turns the GeoJSON the API returns into our Rule list for the street the
 * user stands on. Pure functions so they can be tested with real samples.
 *
 * Field meanings (from real responses, 2026-12):
 *  - START_TIME / END_TIME: hhmm as integers (600 = 06:00, 0 = 00:00).
 *  - START_WEEKDAY: Swedish weekday. Together with the times it says when
 *    parking is ALLOWED, e.g. fredag 06:00 until fredag 00:00 a week later,
 *    which means forbidden fredag 00:00–06:00 (OTHER_INFO "Servicetid …").
 *  - DAY_TYPE: "vardag utom vardag före sön- och helgdag" etc. Parking is
 *    allowed only in START_TIME–END_TIME on those days.
 *  - PARKING_RATE: free text, "taxa 3: 20 kr/tim vardagar 7-19, 15 kr/tim
 *    dag före helgdag 11-17, Boende: …" or "avgiftsfri".
 */
import { addDays, signDayType, weekdayOf, type CalDate, type SignDay } from "./calendar.ts";
import type { Rule, Weekday } from "./rules.ts";
import { decideMatch, type MatchResult } from "./zone-match.ts";

export interface LtfFeature {
  id?: string;
  geometry: { type: string; coordinates: unknown } | null;
  properties: Record<string, unknown>;
}
export interface LtfCollection {
  features: LtfFeature[];
}

const WEEKDAYS: Record<string, Weekday> = { måndag: 1, tisdag: 2, onsdag: 3, torsdag: 4, fredag: 5, lördag: 6, söndag: 7 };
/** Spots that are not for ordinary cars. */
const NOT_FOR_CARS = /reserverad|lastplats|lastzon|taxi|buss|rörelsehindrad|motorcykel|cykel|laddplats|husbil|lastbil/i;

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** 600 -> 360 minutes, 1930 -> 1170. */
export const hhmm = (v: number) => Math.floor(v / 100) * 60 + (v % 100);

// ---- geometry ----
function lines(g: LtfFeature["geometry"]): [number, number][][] {
  if (!g) return [];
  if (g.type === "LineString") return [g.coordinates as [number, number][]];
  if (g.type === "MultiLineString") return g.coordinates as [number, number][][];
  if (g.type === "Point") return [[g.coordinates as [number, number]]];
  return [];
}

/** Metres from (lat,lng) to the feature's line, flat-earth (fine at street scale). */
export function distanceToFeatureM(lat: number, lng: number, f: LtfFeature): number {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180);
  const ky = 110_540;
  let best = Infinity;
  for (const line of lines(f.geometry)) {
    const pts = line.map(([x, y]) => [(x - lng) * kx, (y - lat) * ky] as const);
    if (pts.length === 1) best = Math.min(best, Math.hypot(pts[0][0], pts[0][1]));
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const dx = bx - ax, dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }
  return best;
}

// ---- PARKING_RATE text ----
export interface RatePart {
  pricePerHourSek: number;
  days: SignDay[];
  start: number;
  end: number;
}
export interface ParsedRate {
  zoneCode: string | null;
  free: boolean;
  parts: RatePart[];
  /** false if some price text could not be read. */
  understood: boolean;
}

function dayClasses(phrase: string): SignDay[] | null {
  const p = phrase.toLowerCase().trim();
  if (p === "" || /alla dagar|samtliga dagar/.test(p)) return ["weekday", "day_before_red", "red"];
  if (/före/.test(p)) return ["day_before_red"];
  if (/^vardag/.test(p)) return ["weekday"];
  if (/sön|helgdag/.test(p)) return ["red"];
  return null;
}

export function parseRate(text: string): ParsedRate {
  const t = text.replace(/&lt;|&gt;/g, "").trim();
  const zone = /taxa\s*(\d+)/i.exec(t);
  const out: ParsedRate = { zoneCode: zone ? `Taxa ${zone[1]}` : null, free: /avgiftsfri/i.test(t), parts: [], understood: true };
  const body = t.replace(/^[^:]*taxa\s*\d+\s*:/i, "").split(/boende/i)[0];
  for (const seg of body.split(/,|;/)) {
    if (!/kr\s*\/\s*tim/i.test(seg)) continue;
    const m = /(\d+(?:[.,]\d+)?)\s*kr\s*\/\s*tim\s*(.*?)\s*(\d{1,2})(?:[:.](\d{2}))?\s*[-–]\s*(\d{1,2})(?:[:.](\d{2}))?\s*$/i.exec(seg.trim());
    const price = /(\d+(?:[.,]\d+)?)\s*kr/i.exec(seg);
    if (m) {
      const days = dayClasses(m[2]);
      if (!days) { out.understood = false; continue; }
      out.parts.push({ pricePerHourSek: Number(m[1].replace(",", ".")), days, start: Number(m[3]) * 60 + Number(m[4] ?? 0), end: Number(m[5]) * 60 + Number(m[6] ?? 0) });
    } else if (price && /alla tider|dygnet runt|hela dygnet/i.test(seg)) {
      out.parts.push({ pricePerHourSek: Number(price[1].replace(",", ".")), days: ["weekday", "day_before_red", "red"], start: 0, end: 1440 });
    } else {
      out.understood = false;
    }
  }
  return out;
}

// ---- rules ----
export interface LtfSegment {
  street: string;
  zoneCode: string | null;
  rateText: string;
  features: LtfFeature[];
  /** Something on the segment we could not interpret: tell the user to read the sign. */
  unclear: boolean;
}

/** Rules for the next 7 days starting `today` (Stockholm date), honouring red days. */
export function ltfRules(seg: LtfSegment, today: CalDate): Rule[] {
  const rules: Rule[] = [];
  const seen = new Set<string>();
  const add = (r: Rule) => {
    const k = JSON.stringify(r);
    if (!seen.has(k)) { seen.add(k); rules.push(r); }
  };
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => ({ wd: weekdayOf(d) as Weekday, cls: signDayType(d) }));
  const rate = parseRate(seg.rateText);

  for (const p of rate.parts)
    for (const d of week)
      if (p.days.includes(d.cls) && p.end > p.start)
        add({ kind: "paid", zoneCode: rate.zoneCode ?? "Avgift", pricePerHourSek: p.pricePerHourSek, window: { days: [d.wd], start: p.start, end: p.end } });

  for (const f of seg.features) {
    const pr = f.properties;
    const s = num(pr.START_TIME), e = num(pr.END_TIME);
    const info = str(pr.OTHER_INFO);
    const maxH = num(pr.MAX_HOURS);
    if (maxH) add({ kind: "max_duration", minutes: Math.round(maxH * 60), window: { days: [1, 2, 3, 4, 5, 6, 7], start: 0, end: 1440 } });
    if (s === null || e === null) continue;
    const start = hhmm(s), end = hhmm(e);
    const wd = WEEKDAYS[str(pr.START_WEEKDAY).toLowerCase()];
    const service = /servicetid|städ|gatusopning/i.test(info);
    const note = info || undefined;
    if (wd && !pr.DAY_TYPE) {
      // Allowed from wd start until wd end a week later: forbidden end..start on wd.
      if (end < start) add({ kind: service ? "service_day" : "no_parking", note, window: { days: [wd], start: end, end: start } });
      continue;
    }
    const dt = str(pr.DAY_TYPE);
    if (dt) {
      const cls = dayClasses(dt.replace(/utom.*$/i, "").trim() === "vardag" ? "vardag" : dt);
      const txt = `Parkering tillåten bara ${dt} ${String(Math.floor(start / 60)).padStart(2, "0")}–${String(Math.floor(end / 60)).padStart(2, "0")}`;
      for (const d of week) {
        if (cls?.includes(d.cls)) {
          if (start > 0) add({ kind: "no_parking", note: txt, window: { days: [d.wd], start: 0, end: start } });
          if (end > start && end < 1440) add({ kind: "no_parking", note: txt, window: { days: [d.wd], start: end, end: 1440 } });
        } else {
          add({ kind: "no_parking", note: txt, window: { days: [d.wd], start: 0, end: 1440 } });
        }
      }
    }
  }
  return rules;
}

/** Service days from the servicedagar endpoint: forbidden START–END on START_WEEKDAY. */
export function ltfServiceRules(features: LtfFeature[]): Rule[] {
  const out: Rule[] = [];
  for (const f of features) {
    const pr = f.properties;
    const s = num(pr.START_TIME), e = num(pr.END_TIME);
    const wd = WEEKDAYS[str(pr.START_WEEKDAY).toLowerCase()];
    if (s === null || e === null || !wd || hhmm(e) <= hhmm(s)) continue;
    out.push({ kind: "service_day", note: str(pr.OTHER_INFO) || "Servicetid", window: { days: [wd], start: hhmm(s), end: hhmm(e) } });
  }
  return out;
}

export interface LtfPick {
  match: MatchResult;
  segment: LtfSegment | null;
  /** All usable features with their distance, nearest first. */
  near: { f: LtfFeature; d: number }[];
}

/** Picks the street segment the user is on from a ptillaten/within response. */
export function pickLtfSegment(fc: LtfCollection, lat: number, lng: number, accuracyM: number): LtfPick {
  const near = (fc.features ?? [])
    .filter((f) => /fordon/i.test(str(f.properties.VEHICLE)) && !NOT_FOR_CARS.test(str(f.properties.VF_PLATS_TYP)))
    .map((f) => ({ f, d: distanceToFeatureM(lat, lng, f) }))
    .sort((a, b) => a.d - b.d);
  const match = decideMatch(
    near.map(({ f, d }) => ({ segmentId: str(f.properties.STREET_NAME), zoneCode: parseRate(str(f.properties.PARKING_RATE)).zoneCode, distanceM: d })),
    { gpsAccuracyM: accuracyM },
  );
  if (match.confidence !== "high" || !near[0]) return { match, segment: null, near };
  const best = near[0];
  const street = str(best.f.properties.STREET_NAME);
  const same = near.filter((x) => str(x.f.properties.STREET_NAME) === street && x.d <= best.d + 3).map((x) => x.f);
  const rateText = str(best.f.properties.PARKING_RATE);
  const rate = parseRate(rateText);
  const known = (f: LtfFeature) => {
    const p = f.properties;
    if (p.START_TIME === undefined && p.END_TIME === undefined) return true;
    if (p.DAY_TYPE) return true;
    return !!WEEKDAYS[str(p.START_WEEKDAY).toLowerCase()];
  };
  return {
    match,
    near,
    segment: { street, zoneCode: rate.zoneCode, rateText, features: same, unclear: !rate.understood || !same.every(known) },
  };
}

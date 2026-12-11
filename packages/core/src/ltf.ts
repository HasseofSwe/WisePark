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
 *  - DAY_TYPE: "vardag utom vardag före sön- och helgdag" etc. A window in
 *    which parking is permitted on those days. Meaning outside it is not
 *    documented, so no ban is inferred (found 2026-12-11: the old reading
 *    showed "not allowed" on free, allowed taxa 3 streets). Flagged unclear.
 *  - PARKING_RATE: free text, "taxa 3: 20 kr/tim vardagar 7-19, 15 kr/tim
 *    dag före helgdag 11-17, Boende: …" or "avgiftsfri".
 */
import { addDays, signDayType, weekdayOf, type CalDate, type SignDay } from "./calendar.ts";
import type { Rule, Weekday } from "./rules.ts";
import { decideMatch, type MatchResult } from "./zone-match.ts";
import type { SignUser, SignVehicle } from "./sign-read.ts";
import { fitsUser, spotKinds } from "./vehicle.ts";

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
  /** The parts we could not read, for the "check the sign" note. */
  unknown: string[];
}

function dayClasses(phrase: string): SignDay[] | null {
  const p = phrase.toLowerCase().trim();
  if (p === "" || /alla dagar|samtliga dagar/.test(p)) return ["weekday", "day_before_red", "red"];
  if (/före|^lör/.test(p)) return ["day_before_red"];
  if (/^vard/.test(p)) return ["weekday"];
  if (/sön|helgdag/.test(p)) return ["red"];
  return null;
}

export function parseRate(text: string): ParsedRate {
  const t = text.replace(/&lt;|&gt;/g, "").trim();
  const zone = /taxa\s*(\d+)/i.exec(t);
  const out: ParsedRate = { zoneCode: zone ? `Taxa ${zone[1]}` : null, free: /avgiftsfri/i.test(t), parts: [], understood: true, unknown: [] };
  const body = t.replace(/^[^:]*taxa\s*\d+\s*:/i, "").split(/boende/i)[0];
  let otherTime: number | null = null;
  for (const raw of body.split(/,|;|\boch\b/)) {
    const seg = raw.replace(/\bkl\.?\s*/gi, "").trim();
    if (!/kr\s*\/\s*tim/i.test(seg)) continue;
    const other = /(\d+(?:[.,]\d+)?)\s*kr\s*\/\s*tim\s*(?:under\s*)?övrig(?:a)?\s*tid/i.exec(seg);
    if (other) { otherTime = Number(other[1].replace(",", ".")); continue; }
    const m = /(\d+(?:[.,]\d+)?)\s*kr\s*\/\s*tim\s*(.*?)\s*(\d{1,2})(?:[:.](\d{2}))?\s*[-–]\s*(\d{1,2})(?:[:.](\d{2}))?\s*$/i.exec(seg.trim());
    const price = /(\d+(?:[.,]\d+)?)\s*kr/i.exec(seg);
    if (m) {
      const days = dayClasses(m[2]);
      if (!days) { out.understood = false; out.unknown.push(seg); continue; }
      out.parts.push({ pricePerHourSek: Number(m[1].replace(",", ".")), days, start: Number(m[3]) * 60 + Number(m[4] ?? 0), end: Number(m[5]) * 60 + Number(m[6] ?? 0) });
    } else if (price && /alla tider|dygnet runt|hela dygnet/i.test(seg)) {
      out.parts.push({ pricePerHourSek: Number(price[1].replace(",", ".")), days: ["weekday", "day_before_red", "red"], start: 0, end: 1440 });
    } else {
      out.understood = false;
      out.unknown.push(seg);
    }
  }
  if (otherTime !== null) {
    // "20 kr/tim övrig tid": every minute not covered above, per kind of day.
    for (const cls of ["weekday", "day_before_red", "red"] as SignDay[]) {
      const taken = out.parts.filter((p) => p.days.includes(cls)).map((p) => [p.start, p.end] as const).sort((a, b) => a[0] - b[0]);
      let at = 0;
      const gaps: RatePart[] = [];
      for (const [a, b] of taken) {
        if (a > at) gaps.push({ pricePerHourSek: otherTime, days: [cls], start: at, end: a });
        at = Math.max(at, b);
      }
      if (at < 1440) gaps.push({ pricePerHourSek: otherTime, days: [cls], start: at, end: 1440 });
      out.parts.push(...gaps);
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
  /** The spot is reserved for these (and the user may use it), e.g. ["rorelsehindrad"]. */
  spotFor?: SignVehicle[];
  /** What we could not read (sign text from the city data), if anything. */
  unclearWhat?: string;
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
    // DAY_TYPE + times (e.g. "vardag utom vardag före sön- och helgdag" 06-19) is a "parkering tillåten"
    // window. It says when parking is permitted on those days, NOT that parking is forbidden outside it:
    // outside the window the general rules apply. We make no rule from it (see ltfDayTypeText: the street
    // is flagged "unclear" so the user is asked to check the sign), instead of inventing a ban.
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
  /** Every spot near the user is for other vehicles (e.g. only lorries): who it is for. */
  reservedOnly?: SignVehicle[];
}

/**
 * Seasonal regulations: START_MONTH/START_DAY – END_MONTH/END_DAY say when the
 * regulation is valid (e.g. a motorcycle spot 1 april–30 september). Outside
 * that period it does not apply. No period: always.
 */
export function ltfInSeason(f: LtfFeature, today: CalDate): boolean {
  const p = f.properties;
  const sm = num(p.START_MONTH), em = num(p.END_MONTH);
  if (sm === null || em === null) return true;
  const sd = num(p.START_DAY) ?? 1, ed = num(p.END_DAY) ?? 31;
  const k = today.m * 100 + today.d, a = sm * 100 + sd, b = em * 100 + ed;
  return a <= b ? k >= a && k <= b : k >= a || k <= b;
}

/** A spot this user may park in. Without a user: ordinary spots only (as before). */
function usable(f: LtfFeature, user?: SignUser): boolean {
  const kinds = spotKinds(f);
  if (kinds === null) return /fordon/i.test(str(f.properties.VEHICLE)) && !NOT_FOR_CARS.test(str(f.properties.VF_PLATS_TYP));
  return !!user && kinds.length > 0 && fitsUser(kinds, user);
}

/** "vardag utom vardag före sön- och helgdag 06–19" for a DAY_TYPE feature, else "". */
export function ltfDayTypeText(f: LtfFeature): string {
  const p = f.properties, dt = str(p.DAY_TYPE), s = num(p.START_TIME), e = num(p.END_TIME);
  if (!dt) return "";
  const h = (m: number) => String(Math.floor(m / 60)).padStart(2, "0");
  return s !== null && e !== null ? `${dt} ${h(hhmm(s))}–${h(hhmm(e))}` : dt;
}

/** Picks the street segment the user is on from a ptillaten/within response. */
export function pickLtfSegment(fc: LtfCollection, lat: number, lng: number, accuracyM: number, maxDistanceM = 30, user?: SignUser, today?: CalDate): LtfPick {
  const all = (fc.features ?? []).filter((f) => !today || ltfInSeason(f, today)).map((f) => ({ f, d: distanceToFeatureM(lat, lng, f) })).sort((a, b) => a.d - b.d);
  const near = all.filter(({ f }) => usable(f, user));
  // Only spots for other vehicles within reach (and nothing usable): the user stands on one of them.
  const reach = Math.max(10, Math.min(accuracyM, 20));
  const close = all.filter((x) => x.d <= reach);
  let reservedOnly: SignVehicle[] | undefined;
  if (user && close.length && !near.some((x) => x.d <= reach + 10)) {
    const kinds = close.map((x) => spotKinds(x.f));
    if (kinds.every((k) => k && k.length && !fitsUser(k, user))) reservedOnly = [...new Set(kinds.flatMap((k) => k ?? []))];
  }
  const match = decideMatch(
    near.map(({ f, d }) => ({ segmentId: str(f.properties.STREET_NAME), zoneCode: parseRate(str(f.properties.PARKING_RATE)).zoneCode, distanceM: d })),
    { gpsAccuracyM: accuracyM, maxDistanceM },
  );
  if (match.confidence !== "high" || !near[0]) return { match, segment: null, near, reservedOnly };
  const best = near[0];
  const street = str(best.f.properties.STREET_NAME);
  const same = near.filter((x) => str(x.f.properties.STREET_NAME) === street && x.d <= best.d + 3).map((x) => x.f);
  const rateText = str(best.f.properties.PARKING_RATE);
  const rate = parseRate(rateText);
  const known = (f: LtfFeature) => {
    const p = f.properties;
    if (p.START_TIME === undefined && p.END_TIME === undefined) return true;
    if (p.DAY_TYPE) return false;
    return !!WEEKDAYS[str(p.START_WEEKDAY).toLowerCase()];
  };
  return {
    match,
    near,
    segment: {
      street, zoneCode: rate.zoneCode, rateText, features: same,
      spotFor: spotKinds(best.f) ?? undefined,
      unclear: !rate.understood || !same.every(known),
      unclearWhat: rate.unknown[0] ?? (same.filter((f) => !known(f)).map((f) => ltfDayTypeText(f) || str(f.properties.OTHER_INFO) || str(f.properties.VF_PLATS_TYP))[0] || undefined),
    },
  };
}

/**
 * Streets with no "parkering tillåten" regulation in the city data still follow the general
 * rules: free, and at most 24 hours in a row on the same spot (Stockholm stad). Used only when
 * the street has a service day (städning) in the data, so we know it is a street with cars.
 */
export const GENERAL_MAX_MINUTES = 24 * 60;

export function generalRules(serviceFeatures: LtfFeature[]): Rule[] {
  return [
    { kind: "max_duration", minutes: GENERAL_MAX_MINUTES, window: { days: [1, 2, 3, 4, 5, 6, 7], start: 0, end: 1440 } },
    ...ltfServiceRules(serviceFeatures),
  ];
}

/** The nearest street with service days within maxDistanceM, and that street's service features. */
export function nearestServiceStreet(fc: LtfCollection | null, lat: number, lng: number, maxDistanceM = 30): { street: string; distanceM: number; features: LtfFeature[] } | null {
  const near = (fc?.features ?? [])
    .map((f) => ({ f, d: distanceToFeatureM(lat, lng, f) }))
    .filter((x) => x.d <= maxDistanceM && str(x.f.properties.STREET_NAME))
    .sort((a, b) => a.d - b.d);
  if (!near[0]) return null;
  const street = str(near[0].f.properties.STREET_NAME);
  return { street, distanceM: near[0].d, features: near.filter((x) => str(x.f.properties.STREET_NAME) === street).map((x) => x.f) };
}

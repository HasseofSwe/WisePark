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
import { addDays, signDayType, weekdayOf, type CalDate } from "./calendar.ts";
import type { Rule, Weekday } from "./rules.ts";
import { decideMatch, type MatchResult } from "./zone-match.ts";
import type { SignUser, SignVehicle } from "./sign-read.ts";
import { fitsUser, spotKinds } from "./vehicle.ts";
import { decisionFor, decisionRules, purposeName, serviceTextBan } from "./ltf-decision.ts";
import { appliesOn, validOn, interpret, lookupRate, maxMinutes, type ParsedRate } from "./ltf-interpret.ts";
export type { ParsedRate, RatePart } from "./ltf-interpret.ts";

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
    if (pts.length === 1) best = Math.min(best, Math.hypot(pts[0]![0], pts[0]![1]));
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1]!, [bx, by] = pts[i]!;
      const dx = bx - ax, dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }
  return best;
}

/** Metres from (lat,lng) to the part of the line that is not covered by any of `cover` (an ordinary stretch with a lastplats drawn on it). Infinity if all of it is covered. */
export function distanceOutsideM(lat: number, lng: number, f: LtfFeature, cover: LtfFeature[]): number {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180), ky = 110_540;
  let best = Infinity;
  for (const line of lines(f.geometry))
    for (let i = 0; i < line.length; i++) {
      const a = line[i]!, b = line[i + 1] ?? a;
      const n = Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * ky) / 2));
      for (let k = 0; k <= n; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n;
        const d = Math.hypot((x - lng) * kx, (y - lat) * ky);
        if (d < best && !cover.some((c) => distanceToFeatureM(y, x, c) < 2)) best = d;
      }
    }
  return best;
}

// ---- PARKING_RATE text ----

/** The 11 rate texts in the dataset, exactly. Any other text: not understood, nothing invented (the user is asked to read the sign). */
export function parseRate(text: string): ParsedRate {
  const known = lookupRate(text);
  if (known) return known;
  const zone = /taxa\s*(\d+)/i.exec(text);
  return { zoneCode: zone ? `Taxa ${zone[1]}` : null, free: false, parts: [], understood: false, unknown: [text.trim().slice(0, 80)] };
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
  /** An ändamålsplats (e.g. lastplats) whose decision we have not read: outside the time in the data the sign must be checked. */
  checkSign?: boolean;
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

  const dates = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  for (const f of seg.features) {
    const pr = f.properties;
    const it = interpret(pr);
    if (it.kind === "unknown") continue; // flagged unclear by pickLtfSegment: no rule is invented
    const decision = decisionFor(pr);
    if (decision) { decisionRules(decision, today).forEach(add); continue; }
    const s = num(pr.START_TIME), e = num(pr.END_TIME);
    const info = str(pr.OTHER_INFO);
    const maxMin = maxMinutes(pr);
    const wd = WEEKDAYS[str(pr.START_WEEKDAY).toLowerCase()];
    for (const d of dates) {
      // A cleaning day is a weekday ("onsdag 08–16"), red days included: DAY_TYPE on such a record is about the fee.
      if (!ltfInSeason(f, d) || !appliesOn(it.kind === "service" ? { ...pr, DAY_TYPE: null } : pr, d)) continue;
      const dw = weekdayOf(d) as Weekday;
      if (it.kind === "ban") {
        if (dw === wd) add({ kind: "no_parking", note: info || "Tidsreglerat parkeringsförbud", window: { days: [dw], start: hhmm(s!), end: hhmm(e!) } });
        continue;
      }
      // Cleaning that only stands as text on the record.
      const cleaning = it.kind === "service" ? null : serviceTextBan(info, d);
      if (cleaning) add({ kind: "service_day", note: info, window: { days: [dw], ...cleaning } });
      if (it.kind === "purpose") {
        if (!wd || dw === wd) add({ kind: "no_parking", note: purposeName(pr) ?? undefined, window: { days: [dw], start: hhmm(s!), end: hhmm(e!) } });
        continue;
      }
      if (it.kind === "window" && wd && dw !== wd) continue;
      if (it.kind === "service") {
        // Allowed from START_TIME on START_WEEKDAY until END_TIME a week later: not allowed END..START that weekday.
        if (dw === wd) add({ kind: /servicetid|städ|gatusopning/i.test(info) ? "service_day" : "no_parking", note: info || undefined, window: { days: [dw], start: hhmm(e!), end: hhmm(s!) } });
        // The record's times are about the cleaning: when a time limit applies is not said, so count it all day.
        if (maxMin && appliesOn(pr, d)) add({ kind: "max_duration", minutes: maxMin, window: { days: [dw], start: 0, end: 1440 } });
        continue;
      }
      // "window" (dagtyp + tid): when the regulation is in force. It never forbids anything by itself.
      if (maxMin) add({ kind: "max_duration", minutes: maxMin, window: it.kind === "window" ? { days: [dw], start: hhmm(s!), end: hhmm(e!) } : { days: [dw], start: 0, end: 1440 } });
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

/** The record counts today. With the decision known, its own times say what applies out of season ("förbjuden 1 november - 15 maj"), so the spot must not vanish then. */
export function inForce(f: LtfFeature, today: CalDate): boolean {
  return validOn(f.properties, today) && (ltfInSeason(f, today) || decisionFor(f.properties) !== null);
}

/** A spot this user may park in. Without a user: ordinary spots only (as before). */
export function usable(f: LtfFeature, user?: SignUser): boolean {
  const kinds = spotKinds(f);
  if (kinds === null) return /fordon/i.test(str(f.properties.VEHICLE)) && !NOT_FOR_CARS.test(str(f.properties.VF_PLATS_TYP));
  return !!user && kinds.length > 0 && fitsUser(kinds, user);
}

/** Shown when the position could be either an ändamålsplats or the ordinary spot beside it. */
export const NEAR_PURPOSE = "Lastplats eller liknande alldeles intill";

/** Picks the street segment the user is on from a ptillaten/within response. */
export function pickLtfSegment(fc: LtfCollection, lat: number, lng: number, accuracyM: number, maxDistanceM = 30, user?: SignUser, today?: CalDate): LtfPick {
  const all = (fc.features ?? []).filter((f) => !today || inForce(f, today)).map((f) => ({ f, d: distanceToFeatureM(lat, lng, f) })).sort((a, b) => a.d - b.d);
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
  // A lastplats is only 10–40 m long and often drawn on top of the ordinary parking line. If the GPS
  // can't tell it from the ordinary spot beside it, never answer for the wrong one.
  const isPurpose = (x: { f: LtfFeature }) => purposeName(x.f.properties) !== null;
  const bay = near.find(isPurpose);
  const margin = Math.max(5, Math.min(accuracyM, 20));
  if (bay && bay.d <= near[0].d + margin) {
    const bays = near.filter(isPurpose).map((x) => x.f);
    const ordinary = Math.min(Infinity, ...near.filter((x) => !isPurpose(x) && x.d < bay.d + margin).map((x) => distanceOutsideM(lat, lng, x.f, bays)));
    if (ordinary < bay.d + margin) {
      // Clearly nearer the ordinary spot than the bay is handled by the outer condition.
      const candidates = [bay, near.find((x) => !isPurpose(x))!].map(({ f, d }) => ({ segmentId: str(f.properties.STREET_NAME), zoneCode: parseRate(str(f.properties.PARKING_RATE)).zoneCode, distanceM: d }));
      return { match: { confidence: "low", candidates, reason: NEAR_PURPOSE }, segment: null, near, reservedOnly };
    }
    return { match, near, segment: buildLtfSegment(near, bay) };
  }
  return { match, near, segment: buildLtfSegment(near, near[0]) };
}

/** The segment (one street side) around `best`: the usable features of the same street within 3 m of it, with the rate text and what could not be read. */
export function buildLtfSegment(near: { f: LtfFeature; d: number }[], best: { f: LtfFeature; d: number }): LtfSegment {
  const street = str(best.f.properties.STREET_NAME);
  const same = near.filter((x) => str(x.f.properties.STREET_NAME) === street && x.d <= best.d + 3).map((x) => x.f);
  const rateText = str(best.f.properties.PARKING_RATE);
  const rate = parseRate(rateText);
  const purpose = same.find((f) => purposeName(f.properties) !== null && !decisionFor(f.properties));
  const known = (f: LtfFeature) => interpret(f.properties).kind !== "unknown";
  return {
    street, zoneCode: rate.zoneCode, rateText, features: same,
    spotFor: spotKinds(best.f) ?? undefined,
    unclear: !rate.understood || !same.every(known) || !!purpose,
    checkSign: purpose ? true : undefined,
    unclearWhat: (purpose ? purposeName(purpose.properties) : null) ?? rate.unknown[0] ?? (same.filter((f) => !known(f)).map((f) => interpret(f.properties).what ?? (str(f.properties.OTHER_INFO) || str(f.properties.VF_PLATS_TYP)))[0] || undefined),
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

/** What makes two street sides different for a driver: the rate, times, weekday and notes of their features. */
export function sideSignature(features: LtfFeature[]): string {
  return features
    .map((f) => [f.properties.PARKING_RATE, f.properties.START_TIME, f.properties.END_TIME, f.properties.START_WEEKDAY, f.properties.START_MONTH, f.properties.END_MONTH, f.properties.OTHER_INFO, f.properties.VF_PLATS_TYP].map((x) => String(x ?? "")).join("|"))
    .sort()
    .join(";");
}

/** The nearest feature of the same street that lies on the other side (further than 3 m from the nearest line, within [extraM] more). */
export function otherSide(near: { f: LtfFeature; d: number }[], best: { f: LtfFeature; d: number }, extraM = 45): { f: LtfFeature; d: number } | null {
  const street = str(best.f.properties.STREET_NAME);
  return near.filter((x) => str(x.f.properties.STREET_NAME) === street && x.d > best.d + 3 && x.d <= best.d + extraM).sort((a, b) => a.d - b.d)[0] ?? null;
}

/** The service features (street cleaning) of the nearest side and of the other side of [street], if both exist. */
export function serviceSides(fc: LtfCollection | null, lat: number, lng: number, street: string, extraM = 45): [LtfFeature[], LtfFeature[]] | null {
  const all = (fc?.features ?? []).filter((f) => str(f.properties.STREET_NAME) === street).map((f) => ({ f, d: distanceToFeatureM(lat, lng, f) })).sort((a, b) => a.d - b.d);
  if (!all[0]) return null;
  const a = all.filter((x) => x.d <= all[0].d + 3).map((x) => x.f);
  const bStart = all.find((x) => x.d > all[0].d + 3 && x.d <= all[0].d + extraM);
  if (!bStart) return null;
  const b = all.filter((x) => x.d <= bStart.d + 3 && x.d > all[0].d + 3).map((x) => x.f);
  return [a, b];
}

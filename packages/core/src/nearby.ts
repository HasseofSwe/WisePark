/**
 * "Hitta närmaste parkering": from the city's rules around a point, the places where THIS car
 * may park now. Pure functions: data, time and the car are passed in.
 *
 * Honest by construction:
 *  - only places with an explicit permission in the data are listed (Stockholm "parkering tillåten",
 *    Solna RDT with a fee/time limit, garages that say they have visitor parking);
 *  - green = allowed now and nothing unclear; yellow = allowed but something must be read on the sign
 *    (fee amount unknown, rules differ between road sides, unreadable record); red = not allowed now
 *    (shown so the user sees why, never offered as a goal);
 *  - nothing says "free spot": the data has no occupancy.
 */
import { assess, type Assessment, type LocalTime, type Rule } from "./rules.ts";
import type { CalDate } from "./calendar.ts";
import {
  buildLtfSegment, distanceToFeatureM, inForce, ltfRules, ltfServiceRules, usable,
  type LtfCollection, type LtfFeature,
} from "./ltf.ts";
import { boendeApplies, signUserFor, withBoende, type VehicleProfile } from "./vehicle.ts";
import { pickRdtSegment, rdtRulesFor, rdtUnclearText, type RdtSegment } from "./rdt-area.ts";

/** Fixed search radius in metres. */
export const NEARBY_RADIUS_M = 500;
/** Wider search offered when nothing was found. */
export const NEARBY_WIDE_RADIUS_M = 1000;

export interface NearbyGarage {
  name: string;
  address?: string;
  lat: number;
  lng: number;
  /** "Garage", "Markparkering" … as the operator names it. */
  type?: string;
  visitorSpaces?: number;
  /** The visitor tariff text as given by the operator. */
  tariff?: string;
  zoneCode?: string;
}

export type NearbyTone = "ok" | "warn" | "no";

export interface NearbyItem {
  id: string;
  kind: "street" | "garage";
  name: string;
  /** Where the place is (closest point of the street segment to the user, or the garage). */
  lat: number;
  lng: number;
  /** Straight-line metres from the user. */
  distanceM: number;
  tone: NearbyTone;
  /** Rules behind the answer (streets). */
  assessment: Assessment | null;
  rules: Rule[];
  zoneCode: string | null;
  /** What could not be read, in plain Swedish: shown as "kolla skylten …". */
  unclearWhat?: string;
  /** Ändamålsplats (e.g. "Lastplats") whose other times are not in the data. */
  purpose?: string;
  /** Rules differ between road sides / city data is general only. */
  unclear: boolean;
  source: "ltf" | "rdt" | "garage";
  boende?: boolean;
  garage?: NearbyGarage;
}

export interface NearbyInput {
  lat: number;
  lng: number;
  radiusM: number;
  ptillaten: LtfCollection;
  service: LtfCollection | null;
  /** The street-cleaning data could not be fetched: streets cannot be called green, the user is told to read the cleaning signs. */
  serviceMissing?: boolean;
  rdt?: RdtSegment[];
  garages?: NearbyGarage[];
  profile: VehicleProfile;
  today: CalDate;
  now: LocalTime;
  /** How many allowed/unsure places to return (default 6). */
  maxOk?: number;
  /** How many "not allowed now" places to return (default 2). */
  maxNo?: number;
}

export interface NearbyResult {
  items: NearbyItem[];
  /** All candidates found before the list was cut. */
  found: { ok: number; warn: number; no: number };
}

const K = Math.PI / 180;
export function metersBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const x = (bLng - aLng) * K * Math.cos(((aLat + bLat) / 2) * K);
  const y = (bLat - aLat) * K;
  return Math.hypot(x, y) * 6_371_000;
}

/** Closest point to (lat,lng) on a polyline of [lng,lat] pairs. */
function closestOnLine(lat: number, lng: number, line: [number, number][]): { lat: number; lng: number; d: number } | null {
  const kx = 111_320 * Math.cos(lat * K), ky = 110_540;
  let best: { lat: number; lng: number; d: number } | null = null;
  const consider = (x: number, y: number) => {
    const d = Math.hypot((x - lng) * kx, (y - lat) * ky);
    if (!best || d < best.d) best = { lat: y, lng: x, d };
  };
  if (line.length === 1) consider(line[0]![0], line[0]![1]);
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]!, [bx, by] = line[i]!;
    const px = (ax - lng) * kx, py = (ay - lat) * ky;
    const dx = (bx - ax) * kx, dy = (by - ay) * ky;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(px * dx + py * dy) / len2));
    consider(ax + t * (bx - ax), ay + t * (by - ay));
  }
  return best;
}

function featureLines(f: LtfFeature): [number, number][][] {
  const g = f.geometry;
  if (!g) return [];
  if (g.type === "LineString") return [g.coordinates as [number, number][]];
  if (g.type === "MultiLineString") return g.coordinates as [number, number][][];
  if (g.type === "Point") return [[g.coordinates as [number, number]]];
  return [];
}

/** Closest point of a feature to the user. */
export function closestOnFeature(lat: number, lng: number, f: LtfFeature): { lat: number; lng: number; d: number } | null {
  let best: { lat: number; lng: number; d: number } | null = null;
  for (const l of featureLines(f)) {
    const c = closestOnLine(lat, lng, l);
    if (c && (!best || c.d < best.d)) best = c;
  }
  return best;
}

/** Shown when the city's street-cleaning data is missing (instead of an end time). */
export const CLEANING_MISSING = "Städdata saknas just nu: kolla städskyltar";

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Sort: allowed (green, then yellow mixed by distance), then not allowed; never two entries for one street within 150 m. */
function tidy(items: NearbyItem[], maxOk: number, maxNo: number): NearbyItem[] {
  const keep: NearbyItem[] = [];
  for (const it of [...items].sort((a, b) => a.distanceM - b.distanceM)) {
    if (keep.some((k) => k.kind === "street" && it.kind === "street" && k.name === it.name && k.tone === it.tone && metersBetween(k.lat, k.lng, it.lat, it.lng) < 150)) continue;
    keep.push(it);
  }
  return [...keep.filter((i) => i.tone !== "no").slice(0, maxOk), ...keep.filter((i) => i.tone === "no").slice(0, maxNo)];
}

export function searchNearby(inp: NearbyInput): NearbyResult {
  const user = signUserFor(inp.profile);
  const found: NearbyItem[] = [];

  // ---- Stockholm city: "parkering tillåten" regulations ----
  const usableFeats = (inp.ptillaten.features ?? []).filter((f) => inForce(f, inp.today) && usable(f, user) && str(f.properties.STREET_NAME));
  const byStreet = new Map<string, { f: LtfFeature; c: { lat: number; lng: number; d: number } }[]>();
  for (const f of usableFeats) {
    const c = closestOnFeature(inp.lat, inp.lng, f);
    if (!c || c.d > inp.radiusM) continue;
    const k = str(f.properties.STREET_NAME);
    (byStreet.get(k) ?? byStreet.set(k, []).get(k)!).push({ f, c });
  }
  const serviceByStreet = new Map<string, LtfFeature[]>();
  for (const f of inp.service?.features ?? []) {
    const k = str(f.properties.STREET_NAME);
    if (k) (serviceByStreet.get(k) ?? serviceByStreet.set(k, []).get(k)!).push(f);
  }
  for (const [street, list] of byStreet) {
    const done = new Set<LtfFeature>();
    list.sort((a, b) => a.c.d - b.c.d);
    for (const seed of list) {
      if (done.has(seed.f)) continue;
      const pt = seed.c;
      const near = list.map((x) => ({ f: x.f, d: distanceToFeatureM(pt.lat, pt.lng, x.f) })).sort((a, b) => a.d - b.d);
      const seg = buildLtfSegment(near, near[0]!);
      for (const f of seg.features) done.add(f);
      done.add(seed.f);
      let rules = ltfRules(seg, inp.today);
      const boende = boendeApplies(seg.features, seg.rateText, inp.profile);
      if (boende) rules = withBoende(rules);
      if (!rules.some((r) => r.kind === "service_day")) {
        const sv = (serviceByStreet.get(street) ?? []).map((f) => ({ f, d: distanceToFeatureM(pt.lat, pt.lng, f) })).sort((a, b) => a.d - b.d);
        if (sv[0] && sv[0].d <= 15) rules = [...rules, ...ltfServiceRules(sv.filter((x) => x.d <= sv[0]!.d + 4).map((x) => x.f))];
      }
      const a = assess(rules, inp.now, 7 * 24 * 60);
      const noCleaning = !!inp.serviceMissing && a.allowedNow;
      const tone: NearbyTone = !a.allowedNow ? "no" : seg.unclear || noCleaning ? "warn" : "ok";
      found.push({
        id: `ltf:${street}:${pt.lat.toFixed(5)},${pt.lng.toFixed(5)}`,
        kind: "street", name: street, lat: pt.lat, lng: pt.lng, distanceM: Math.round(seed.c.d),
        tone, assessment: a, rules, zoneCode: seg.zoneCode, unclear: seg.unclear || noCleaning, unclearWhat: seg.unclearWhat ?? (noCleaning ? CLEANING_MISSING : undefined), source: "ltf", boende, purpose: seg.checkSign ? seg.unclearWhat : undefined,
      });
    }
  }

  // ---- Solna (RDT): only where the city's own data has nothing close, and only with a permission in the record ----
  const rdt = inp.rdt ?? [];
  const seenRdt = new Set<RdtSegment>();
  const rdtCands = rdt
    .map((s) => ({ s, c: closestOnLine(inp.lat, inp.lng, s.l.map(([la, lo]) => [lo, la] as [number, number])) }))
    .filter((x): x is { s: RdtSegment; c: { lat: number; lng: number; d: number } } => !!x.c && x.c.d <= inp.radiusM)
    .sort((a, b) => a.c.d - b.c.d);
  for (const { s, c } of rdtCands) {
    if (seenRdt.has(s)) continue;
    if (found.some((i) => i.source === "ltf" && metersBetween(i.lat, i.lng, c.lat, c.lng) < 40)) continue;
    const pick = pickRdtSegment(rdt, c.lat, c.lng, 18);
    if (!pick) continue;
    for (const x of pick.segments) seenRdt.add(x);
    const first = pick.segments[0]!;
    const forbidden = pick.segments.some((x) => x.b);
    // Without a fee, taxa or time limit the record says nothing that allows parking: not listed.
    if (!forbidden && !pick.segments.some((x) => x.f || x.t || x.m)) continue;
    const rules = rdtRulesFor(pick, inp.today);
    const a = assess(rules, inp.now, 7 * 24 * 60);
    const what = rdtUnclearText(pick);
    const tone: NearbyTone = !a.allowedNow ? "no" : what ? "warn" : "ok";
    found.push({
      id: `rdt:${first.s}:${c.lat.toFixed(5)},${c.lng.toFixed(5)}`,
      kind: "street", name: first.s || "—", lat: c.lat, lng: c.lng, distanceM: Math.round(c.d),
      tone, assessment: a, rules, zoneCode: first.t, unclear: !!what, unclearWhat: what ?? undefined, source: "rdt",
    });
  }

  // ---- garages: only for cars (height, opening hours and rules of the facility can apply) ----
  const car = (inp.profile.vehicle ?? "personbil") === "personbil" || inp.profile.vehicle === "elbil";
  if (car)
    for (const g of inp.garages ?? []) {
      const d = metersBetween(inp.lat, inp.lng, g.lat, g.lng);
      if (d > inp.radiusM) continue;
      found.push({
        id: `garage:${g.name}:${g.lat.toFixed(5)},${g.lng.toFixed(5)}`,
        kind: "garage", name: g.name, lat: g.lat, lng: g.lng, distanceM: Math.round(d),
        tone: "ok", assessment: null, rules: [], zoneCode: g.zoneCode ?? null, unclear: false, source: "garage", garage: g,
      });
    }

  const count = (t: NearbyTone) => found.filter((i) => i.tone === t).length;
  return { items: tidy(found, inp.maxOk ?? 6, inp.maxNo ?? 2), found: { ok: count("ok"), warn: count("warn"), no: count("no") } };
}

// ---- Stockholm Parkering's open API (garages with visitor parking) ----
// The documented fields (AdressLatitud, AdressLongitud, AntalBesokPlatser, a visitor tariff, a zone code,
// a type, name and address) were read from the provider's documentation page; the exact JSON key names for
// name, tariff, zone and type could not be fetched, so keys are matched by their name and a record without
// a usable position is dropped.

const NUM = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v.trim().replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

function pickKey(r: Record<string, unknown>, re: RegExp, not?: RegExp): unknown {
  for (const k of Object.keys(r)) if (re.test(k) && !(not && not.test(k))) return r[k];
  return undefined;
}

export function parseGarages(json: unknown): NearbyGarage[] {
  let rows: unknown = json;
  if (typeof json === "string") { try { rows = JSON.parse(json); } catch { return []; } }
  if (rows && !Array.isArray(rows) && typeof rows === "object") {
    const o = rows as Record<string, unknown>;
    rows = Object.values(o).find(Array.isArray) ?? [];
  }
  if (!Array.isArray(rows)) return [];
  const out: NearbyGarage[] = [];
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const rec = r as Record<string, unknown>;
    const lat = NUM(pickKey(rec, /latitud|^lat$/i));
    const lng = NUM(pickKey(rec, /longitud|^lng$|^lon$/i));
    // Sweden only (a swapped or zero coordinate would put a garage in the sea).
    if (lat === null || lng === null || lat < 55 || lat > 70 || lng < 10 || lng > 25) continue;
    const name = str(pickKey(rec, /^(namn|name|anl\w*namn|anl\w*name)$/i)) || str(pickKey(rec, /namn|name/i, /typ|zon/i));
    const address = str(pickKey(rec, /adress/i, /latitud|longitud/i));
    if (!name && !address) continue;
    const spaces = NUM(pickKey(rec, /besok.*plats|plats.*besok/i));
    const tariff = str(pickKey(rec, /taxa|tariff|avgift/i, /antal|zon/i));
    const zone = str(pickKey(rec, /zon/i));
    const type = str(pickKey(rec, /typ/i));
    out.push({ name: name || address, address: address || undefined, lat, lng, type: type || undefined, visitorSpaces: spaces ?? undefined, tariff: tariff || undefined, zoneCode: zone || undefined });
  }
  return out;
}

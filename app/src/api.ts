/**
 * Backend access.
 * - Rules: read on the phone straight from Stockholm's open data (LTF). Only
 *   with EXPO_PUBLIC_SERVER_RULES=1 do they come from our own server instead.
 * - Supabase (EXPO_PUBLIC_SUPABASE_URL + key): account, sync and server push.
 * - Parking runs on the phone (DEMO = no server-side parking or payment yet).
 */
import "./polyfill";
import { createClient } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import SOLNA_RDT from "./data/solna-rdt.json";
import { pickRdtSegment, rdtRulesFor, rdtUnclearText, type RdtSegment, assess, weakFix, boendeApplies, reservedText, signUserFor, withBoende, type SignVehicle, type VehicleProfile, decideMatch, distanceToFeatureM, generalRules, ltfRules, ltfServiceRules, nearestServiceStreet, otherSide, buildLtfSegment, serviceSides, sideSignature, outsideStockholm, pickLtfSegment, placeRulesFromService, stockholmDate, stockholmLocalTime, type Assessment, type LtfCollection, type MatchResult, type PlaceRule, type Rule } from "../../packages/core/src/index.ts";
import { MockPartner, startPaidSession, type StartOutcome } from "../../packages/payment-adapter/src/index.ts";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
/** Supabase is set up: account, sync and server push work. */
export const BACKEND = !!url && !!anon;
/** Rules, parking and payment handled by our server (needs imported street data). */
const SERVER_RULES = BACKEND && process.env.EXPO_PUBLIC_SERVER_RULES === "1";
/** Parking is handled on the phone (no server-side parking or real payment). */
export const DEMO = !SERVER_RULES;
/** Test buttons (e.g. "simulera att du kör iväg"): only in test builds (eas.json preview), never in the store app. */
export const TEST_TOOLS = process.env.EXPO_PUBLIC_TEST_TOOLS === "1";

export const supabase = !BACKEND
  ? null
  : createClient(url!, anon!, { auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });

export interface CheckResult {
  match: MatchResult;
  streetName: string | null;
  zoneCode: string | null;
  assessment: Assessment | null;
  /** Where the rules came from: Stockholm's open data, our server, or made-up demo rules. */
  source: "ltf" | "server" | "demo";
  /** Something on the street we could not read: show "check the sign" (with what, if known),
   *  or "general": no local rules in the city data, general rules shown. */
  unclear?: boolean | { what?: string; general?: boolean; /** Ändamålsplats (name) whose other times are not in the data. */ purpose?: string };
  /** The rules behind the assessment (compared with a photographed sign). */
  rules?: Rule[];
  /** The user's residents' permit (boende) applies here: no hourly fee. */
  boende?: boolean;
  /** A boende street in the user's area, but the saved period is not paid now. */
  boendeExpired?: boolean;
  /** A boende street in the user's area, but no period is saved: the fee is shown until it is. */
  boendeNoPeriod?: boolean;
  /** The spot is reserved for these and the user may use it (e.g. rörelsehindrade, laddande elbilar). */
  spotFor?: SignVehicle[];
  /** Only spots for other vehicles here (e.g. lorries): the answer is "move". */
  reservedFor?: SignVehicle[];
  /** No answer yet, and not because the city lacks rules: "network" = the city's data could
   *  not be fetched (try again), "gps" = the position is too rough to tell the street. */
  problem?: "network" | "gps";
  /** An ordinary named street in a town we have data for, but no rule or sign allows parking here: shown red ("Stå inte här än"), not yellow. */
  noPermission?: boolean;
  /** The two sides of the street have different rules here: ask "På vilken gatusida?". [0] = the side nearest the position. */
  sides?: [SideInfo, SideInfo];
}

/** What differs on one street side: its cleaning times and its rate text. */
export interface SideInfo { rules: PlaceRule[]; rate: string }

/** The car the user drives now: vehicle type and permits. Set by the app when it changes. */
let profile: VehicleProfile = { vehicle: "personbil" };
export function setVehicleProfile(p: VehicleProfile) {
  profile = p;
}
/** The car the rules are checked for right now. */
export function getVehicleProfile(): VehicleProfile {
  return profile;
}

const LTF = "https://openparking.stockholm.se/LTF-Tolken/v1";
/** Made-up rules only if explicitly asked for (screenshots, offline demos). */
const DEMO_RULES_ON = process.env.EXPO_PUBLIC_DEMO_RULES === "1";

/** One more try after a short pause: mobile data often drops the first request. */
async function ltfFetch(kind: string, lat: number, lng: number, radius: number): Promise<LtfCollection> {
  try {
    return await ltfOnce(kind, lat, lng, radius);
  } catch {
    await new Promise((r) => setTimeout(r, 700));
    return ltfOnce(kind, lat, lng, radius);
  }
}

async function ltfOnce(kind: string, lat: number, lng: number, radius: number): Promise<LtfCollection> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(`${LTF}/${kind}/within?radius=${radius}&lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}&outputFormat=json`, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`LTF ${r.status}`);
    return (await r.json()) as LtfCollection;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The city's rules change rarely, so answers are kept a while: fetched with
 * some margin, they serve any later look within SLACK_M of the same spot
 * (GPS that settles, a re-check, "Jag har parkerat" right after the start
 * screen) without asking the server again. Filtered to the asked radius, so
 * the result is the same as a fresh fetch.
 */
const SLACK_M = 30;
const LTF_TTL_MS = 15 * 60_000;
const ltfCache: { kind: string; lat: number; lng: number; radius: number; at: number; data: Promise<LtfCollection> }[] = [];
const metres = (aLat: number, aLng: number, bLat: number, bLng: number) => {
  const k = Math.PI / 180;
  const x = (bLng - aLng) * k * Math.cos(((aLat + bLat) / 2) * k);
  const y = (bLat - aLat) * k;
  return Math.hypot(x, y) * 6_371_000;
};

export async function ltfWithin(kind: string, lat: number, lng: number, radius: number): Promise<LtfCollection> {
  const now = Date.now();
  for (let i = ltfCache.length - 1; i >= 0; i--) if (now - ltfCache[i].at > LTF_TTL_MS) ltfCache.splice(i, 1);
  let hit = ltfCache.find((c) => c.kind === kind && c.radius >= radius + metres(c.lat, c.lng, lat, lng));
  if (!hit) {
    hit = { kind, lat, lng, radius: radius + SLACK_M, at: now, data: ltfFetch(kind, lat, lng, radius + SLACK_M) };
    const entry = hit;
    // A failed fetch is not kept: the next look asks again.
    entry.data.catch(() => { const i = ltfCache.indexOf(entry); if (i >= 0) ltfCache.splice(i, 1); });
    ltfCache.push(entry);
    if (ltfCache.length > 40) ltfCache.shift();
  }
  const fc = await hit.data;
  return { ...fc, features: (fc.features ?? []).filter((f) => distanceToFeatureM(lat, lng, f) <= radius + 3) };
}

/** Rules straight from Stockholm's open traffic regulations (no key needed). */
async function checkLtf(lat: number, lng: number, accuracy: number, side?: 0 | 1): Promise<CheckResult> {
  const placing = placeAt(lat, lng);
  const [fc, service] = await Promise.all([
    ltfWithin("ptillaten", lat, lng, 60),
    ltfWithin("servicedagar", lat, lng, 60).catch(() => "failed" as const),
  ]);
  const serviceFailed = service === "failed";
  const svcData = serviceFailed ? null : service;
  // The phone's address lookup only adds the house number: never let a slow one hold up the answer.
  let place = await Promise.race([placing, wait(GEOCODE_GRACE_MS).then(() => null)]);
  // Without any city data the town decides the text ("Vi har inte reglerna för Solna"): worth waiting for.
  if (!place && !(fc.features ?? []).length && !(svcData?.features ?? []).length) place = await placing;
  place ??= { street: UNKNOWN };
  const geo = place.street;
  const pick = pickLtfSegment(fc, lat, lng, accuracy, 30, signUserFor(profile), stockholmDate(new Date()));
  let seg = pick.segment;
  // The two sides of a street can have different rules (cleaning day, rate): detect, and let the user say which side.
  let sides: [SideInfo, SideInfo] | undefined;
  let svcSide: ReturnType<typeof serviceSides> = null;
  if (seg && pick.near[0]) {
    const alt = otherSide(pick.near, pick.near[0]);
    const altSeg = alt ? buildLtfSegment(pick.near, alt) : null;
    svcSide = svcData ? serviceSides(svcData, lat, lng, seg.street) : null;
    const differ = (altSeg && sideSignature(altSeg.features) !== sideSignature(seg.features)) || (svcSide && sideSignature(svcSide[0]) !== sideSignature(svcSide[1]));
    if (differ) {
      sides = [
        { rules: svcSide ? placeRulesFromService(svcSide[0]) : [], rate: seg.rateText },
        { rules: svcSide ? placeRulesFromService(svcSide[1]) : [], rate: altSeg?.rateText ?? seg.rateText },
      ];
      if (side === 1 && altSeg) seg = altSeg;
    }
  }
  const now = new Date();
  // Too rough a position to tell which street (indoors, just started): get a better fix,
  // never conclude "no rules here" from it.
  if (!seg && weakFix(accuracy)) return { match: pick.match, streetName: geo, zoneCode: null, assessment: null, source: "ltf", problem: "gps" };
  if (!seg && pick.reservedOnly?.length) {
    // Only spots for other vehicles where the user stands (e.g. a lorry spot): move.
    const nearest = (fc.features ?? []).map((f) => ({ f, d: distanceToFeatureM(lat, lng, f) })).sort((x, y) => x.d - y.d)[0];
    const street = String(nearest?.f.properties.STREET_NAME ?? "") || geo;
    const rules: Rule[] = [{ kind: "no_parking", note: reservedText(pick.reservedOnly), window: { days: [1, 2, 3, 4, 5, 6, 7], start: 0, end: 1440 } }];
    return {
      match: { confidence: "high", match: { segmentId: street, zoneCode: null, distanceM: nearest?.d ?? 0 } },
      streetName: geo !== UNKNOWN && geo.toLowerCase().startsWith(street.toLowerCase()) ? geo : street,
      zoneCode: null,
      assessment: assess(rules, stockholmLocalTime(now), 7 * 24 * 60),
      rules,
      source: "ltf",
      reservedFor: pick.reservedOnly,
    };
  }
  if (!seg) {
    // Outside Stockholm city: Solna's own rules from Transportstyrelsen (RDT), where we fully understand them.
    const rdt = pickRdtSegment(SOLNA_RDT as RdtSegment[], lat, lng, 18, geo !== UNKNOWN ? geo : null);
    if (rdt && !weakFix(accuracy)) {
      const rules = rdt.otherStreet ? [] : rdtRulesFor(rdt, stockholmDate(now));
      const what = rdtUnclearText(rdt);
      const street = rdt.otherStreet ? geo : rdt.segments[0].s || geo;
      return {
        match: { confidence: "high", match: { segmentId: street, zoneCode: rdt.segments[0].t, distanceM: rdt.distanceM } },
        streetName: geo !== UNKNOWN && geo.toLowerCase().startsWith(street.toLowerCase()) ? geo : street || geo,
        zoneCode: rdt.segments[0].t,
        assessment: assess(rules, stockholmLocalTime(now), 7 * 24 * 60),
        rules,
        source: "ltf",
        unclear: what ? { what } : false,
      };
    }
    if (pick.match.confidence === "low") return { match: pick.match, streetName: geo, zoneCode: null, assessment: null, source: "ltf" };
    // No "parkering tillåten" street here. If the city has service days (städning) for the street,
    // it is an ordinary street and the general rules apply: free, max 24 h in a row.
    const svc = nearestServiceStreet(svcData, lat, lng);
    if (svc) {
      return {
        match: { confidence: "high", match: { segmentId: svc.street, zoneCode: null, distanceM: svc.distanceM } },
        streetName: geo !== UNKNOWN && geo.toLowerCase().startsWith(svc.street.toLowerCase()) ? geo : svc.street,
        zoneCode: null,
        assessment: assess(generalRules(svc.features), stockholmLocalTime(now), 7 * 24 * 60),
        rules: generalRules(svc.features),
        source: "ltf",
        unclear: { general: true },
      };
    }
    const nothing = !(fc.features ?? []).length && !(svcData?.features ?? []).length;
    // Street cleaning data missing because the fetch failed: we can't say "no rules".
    if (serviceFailed) return { match: { confidence: "none", reason: "Kunde inte hämta reglerna just nu" }, streetName: geo, zoneCode: null, assessment: null, source: "ltf", problem: "network" };
    const other = nothing ? outsideStockholm(place.city, place.subregion) : null;
    const nearest = (fc.features ?? []).map((f) => ({ f, d: distanceToFeatureM(lat, lng, f) })).sort((x, y) => x.d - y.d)[0];
    const name = geo !== UNKNOWN ? geo : nearest && nearest.d < 60 ? String(nearest.f.properties.STREET_NAME ?? "") || geo : geo;
    // No data: the app's own wording (sv/en, "Osäker plats") is used: empty reason.
    const reason = other || nothing ? "" : "Vi har bara särskilda platser här (t.ex. lastplats eller taxi)";
    return { match: { confidence: "none", reason }, streetName: name, zoneCode: null, assessment: null, source: "ltf", noPermission: !other && geo !== UNKNOWN };
  }
  let rules = ltfRules(seg, stockholmDate(now));
  const boende = boendeApplies(seg.features, seg.rateText, profile);
  if (boende) rules = withBoende(rules);
  const boendeExpired = !boende && !!profile?.boendeUnpaid && boendeApplies(seg.features, seg.rateText, { boende: profile.boendeUnpaid });
  const boendeNoPeriod = !boende && !!profile?.boendeNoPeriod && boendeApplies(seg.features, seg.rateText, { boende: profile.boendeNoPeriod });
  if (svcData && !rules.some((r) => r.kind === "service_day")) {
    // A chosen side uses only that side's cleaning times; otherwise every side of the street counts (the strictest).
    const same = side !== undefined && sides && svcSide ? svcSide[side] : (svcData.features ?? []).filter((f) => String(f.properties.STREET_NAME ?? "") === seg.street);
    rules = [...rules, ...ltfServiceRules(same)];
  }
  // Keep the house number from the phone if it is the same street.
  const streetName = geo !== UNKNOWN && geo.toLowerCase().startsWith(seg.street.toLowerCase()) ? geo : seg.street;
  return {
    match: pick.match,
    streetName,
    zoneCode: seg.zoneCode,
    assessment: assess(rules, stockholmLocalTime(now), 7 * 24 * 60),
    rules,
    source: "ltf",
    unclear: seg.unclear ? (seg.checkSign ? { purpose: seg.unclearWhat } : { what: seg.unclearWhat }) : false,
    boende,
    boendeExpired,
    boendeNoPeriod,
    spotFor: seg.spotFor,
    sides: side === undefined ? sides : undefined,
  };
}

/**
 * Mina platser: street cleaning times for a new place, from the city's
 * servicedagar data. Only the street side nearest the pin (within 4 m of the
 * closest line), so the two sides of a street are not mixed up.
 */
export async function placeInfoAt(lat: number, lng: number): Promise<{ address: string; rules: PlaceRule[]; fromCity: boolean }> {
  const [service, address] = await Promise.all([
    ltfWithin("servicedagar", lat, lng, 25).catch(() => null),
    streetNameAt(lat, lng),
  ]);
  const near = (service?.features ?? []).map((f) => ({ f, d: distanceToFeatureM(lat, lng, f) })).sort((a, b) => a.d - b.d);
  const side = near.filter((x) => x.d <= (near[0]?.d ?? 0) + 4).map((x) => x.f);
  const rules = placeRulesFromService(side);
  return { address: address === UNKNOWN ? "" : address, rules, fromCity: rules.length > 0 };
}

// ---- demo data (mirrors supabase/seed.sql) ----
const DEMO_RULES: Rule[] = [
  { kind: "paid", zoneCode: "Taxa 3", pricePerHourSek: 26, window: { days: [1, 2, 3, 4, 5], start: 420, end: 1140 } },
  { kind: "max_duration", minutes: 180, window: { days: [1, 2, 3, 4, 5], start: 420, end: 1140 } },
  { kind: "service_day", note: "Gatusopning onsdag 00–06", window: { days: [3], start: 0, end: 360 } },
];
const demoPartner = new MockPartner({ zones: { Z3: 26 } });

export async function checkLocation(lat: number, lng: number, accuracy: number, side?: 0 | 1): Promise<CheckResult> {
  if (!SERVER_RULES && !DEMO_RULES_ON) {
    try {
      return await checkLtf(lat, lng, accuracy, side);
    } catch {
      return { match: { confidence: "none", reason: "Kunde inte hämta reglerna just nu" }, streetName: await streetNameAt(lat, lng), zoneCode: null, assessment: null, source: "ltf", problem: "network" };
    }
  }
  if (!SERVER_RULES) {
    // Demo: the real street name, but made-up rules (Taxa 3) for every position.
    const match = decideMatch([{ segmentId: "demo", zoneCode: "Taxa 3", distanceM: 2 }], { gpsAccuracyM: accuracy });
    return {
      match,
      streetName: await streetNameAt(lat, lng),
      zoneCode: "Taxa 3",
      assessment: match.confidence === "high" ? assess(DEMO_RULES, stockholmLocalTime(new Date())) : null,
      source: "demo",
    };
  }
  const { data, error } = await supabase!.functions.invoke("parking/check", { body: { lat, lng, accuracy } });
  if (error) throw error;
  return {
    match: data.match,
    streetName: data.segment?.street_name ?? null,
    zoneCode: data.segment?.zone_code ?? null,
    assessment: data.assessment,
    source: "server",
  };
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** How long the rules wait for the phone's address lookup once the city data is in. */
const GEOCODE_GRACE_MS = 500;
type Place = { street: string; city?: string | null; subregion?: string | null };
/** Addresses already looked up (about 11 m squares): the same spot is not asked twice. */
const placeCache = new Map<string, Promise<Place>>();

/** "Dalagatan 34" plus city, via the phone's geocoder. */
function placeAt(lat: number, lng: number): Promise<Place> {
  const key = `${lat.toFixed(4)},${(lng * 0.5).toFixed(4)}`;
  const known = placeCache.get(key);
  if (known) return known;
  const p = (async (): Promise<Place> => {
    try {
      const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
      const street = a?.street ? (a.streetNumber ? `${a.street} ${a.streetNumber}` : a.street) : a?.name || UNKNOWN;
      return { street, city: a?.city, subregion: a?.subregion };
    } catch {
      // web without key / offline: not kept, ask again next time
      placeCache.delete(key);
      return { street: UNKNOWN };
    }
  })();
  placeCache.set(key, p);
  if (placeCache.size > 60) placeCache.delete(placeCache.keys().next().value!);
  return p;
}

/** "Dalagatan 34", via the phone's geocoder. */
export async function streetNameAt(lat: number, lng: number): Promise<string> {
  return (await placeAt(lat, lng)).street;
}
const UNKNOWN = "Okänd gata";

export interface StartResult extends StartOutcome {
  sessionId: string;
  paid: boolean;
}

export async function startParking(opts: {
  lat: number; lng: number; accuracy: number; licensePlate: string; vehicleId?: string; pay: boolean; idempotencyKey: string;
}): Promise<StartResult> {
  if (DEMO) {
    if (!opts.pay) return { sessionId: opts.idempotencyKey, status: "active", paid: false, message: "Parkeringen bevakas." };
    const out = await startPaidSession(demoPartner, {
      idempotencyKey: opts.idempotencyKey, partnerZoneId: "Z3", licensePlate: opts.licensePlate,
      partnerCustomerRef: "demo", paymentMethodRef: "demo",
    });
    return { ...out, sessionId: opts.idempotencyKey, paid: out.status === "active" };
  }
  const { data, error } = await supabase!.functions.invoke("parking/start", {
    body: { lat: opts.lat, lng: opts.lng, accuracy: opts.accuracy, vehicleId: opts.vehicleId, pay: opts.pay, detectedBy: "manual", idempotencyKey: opts.idempotencyKey },
  });
  if (error) throw error;
  return data;
}

export async function stopParking(sessionId: string, partnerSessionId?: string): Promise<{ totalSek?: number }> {
  if (DEMO) {
    if (!partnerSessionId) return {};
    await demoPartner.stop(partnerSessionId, `stop-${sessionId}`);
    const r = await demoPartner.receipt(partnerSessionId);
    return { totalSek: r.totalSek };
  }
  const { data, error } = await supabase!.functions.invoke("parking/stop", { body: { sessionId } });
  if (error) throw error;
  return { totalSek: data.receipt?.totalSek };
}

/**
 * Server-side parking only: makes sure there is a vehicle row for the plate.
 * Returns the vehicle id. (Cars are otherwise synced by account.ts.)
 */
export async function ensureVehicle(licensePlate: string): Promise<string | undefined> {
  if (DEMO) return undefined;
  const sb = supabase!;
  let { data: { user } } = await sb.auth.getUser();
  if (!user) {
    const { data, error } = await sb.auth.signInAnonymously();
    if (error) throw error;
    user = data.user;
  }
  const { data, error } = await sb
    .from("vehicles")
    .upsert({ user_id: user!.id, license_plate: licensePlate }, { onConflict: "user_id,license_plate" })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

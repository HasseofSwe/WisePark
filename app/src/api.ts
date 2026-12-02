/**
 * Backend access. Without Supabase config the app runs in DEMO mode:
 * zone matching and rules use a built-in demo street, and payments use
 * the mock partner locally. Same code paths as production otherwise.
 */
import { createClient } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { assess, decideMatch, distanceToFeatureM, ltfRules, ltfServiceRules, pickLtfSegment, stockholmDate, stockholmLocalTime, type Assessment, type LtfCollection, type MatchResult, type Rule } from "../../packages/core/src/index.ts";
import { MockPartner, startPaidSession, type StartOutcome } from "../../packages/payment-adapter/src/index.ts";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
export const DEMO = !url || !anon;

export const supabase = DEMO
  ? null
  : createClient(url!, anon!, { auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true } });

export interface CheckResult {
  match: MatchResult;
  streetName: string | null;
  zoneCode: string | null;
  assessment: Assessment | null;
  /** Where the rules came from: Stockholm's open data, our server, or made-up demo rules. */
  source: "ltf" | "server" | "demo";
  /** Something on the street we could not read: show "check the sign". */
  unclear?: boolean;
}

const LTF = "https://openparking.stockholm.se/LTF-Tolken/v1";
/** Made-up rules only if explicitly asked for (screenshots, offline demos). */
const DEMO_RULES_ON = process.env.EXPO_PUBLIC_DEMO_RULES === "1";

async function ltfWithin(kind: string, lat: number, lng: number, radius: number): Promise<LtfCollection> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(`${LTF}/${kind}/within?radius=${radius}&lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}&outputFormat=json`, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`LTF ${r.status}`);
    return (await r.json()) as LtfCollection;
  } finally {
    clearTimeout(timer);
  }
}

/** Rules straight from Stockholm's open traffic regulations (no key needed). */
async function checkLtf(lat: number, lng: number, accuracy: number): Promise<CheckResult> {
  const [fc, service, geo] = await Promise.all([
    ltfWithin("ptillaten", lat, lng, 40),
    ltfWithin("servicedagar", lat, lng, 40).catch(() => null),
    streetNameAt(lat, lng),
  ]);
  const pick = pickLtfSegment(fc, lat, lng, accuracy);
  const seg = pick.segment;
  if (!seg) {
    // No street parking for cars here (e.g. a pedestrian street). Still name the street.
    const nearest = (fc.features ?? []).map((f) => ({ f, d: distanceToFeatureM(lat, lng, f) })).sort((x, y) => x.d - y.d)[0];
    const name = geo !== UNKNOWN ? geo : nearest && nearest.d < 60 ? String(nearest.f.properties.STREET_NAME ?? "") || geo : geo;
    const match: MatchResult = pick.match.confidence === "none"
      ? { confidence: "none", reason: "Här finns ingen gatuparkering för bilar i Stockholms data, till exempel på en gågata eller privat mark. Läs skylten" }
      : pick.match;
    return { match, streetName: name, zoneCode: null, assessment: null, source: "ltf" };
  }
  let rules = ltfRules(seg, stockholmDate(new Date()));
  if (service && !rules.some((r) => r.kind === "service_day")) {
    const same = (service.features ?? []).filter((f) => String(f.properties.STREET_NAME ?? "") === seg.street);
    rules = [...rules, ...ltfServiceRules(same)];
  }
  // Keep the house number from the phone if it is the same street.
  const streetName = geo !== UNKNOWN && geo.toLowerCase().startsWith(seg.street.toLowerCase()) ? geo : seg.street;
  return {
    match: pick.match,
    streetName,
    zoneCode: seg.zoneCode,
    assessment: assess(rules, stockholmLocalTime(new Date()), 7 * 24 * 60),
    source: "ltf",
    unclear: seg.unclear,
  };
}

// ---- demo data (mirrors supabase/seed.sql) ----
const DEMO_RULES: Rule[] = [
  { kind: "paid", zoneCode: "Taxa 3", pricePerHourSek: 26, window: { days: [1, 2, 3, 4, 5], start: 420, end: 1140 } },
  { kind: "max_duration", minutes: 180, window: { days: [1, 2, 3, 4, 5], start: 420, end: 1140 } },
  { kind: "service_day", note: "Gatusopning onsdag 00–06", window: { days: [3], start: 0, end: 360 } },
];
const demoPartner = new MockPartner({ zones: { Z3: 26 } });

export async function checkLocation(lat: number, lng: number, accuracy: number): Promise<CheckResult> {
  if (DEMO && !DEMO_RULES_ON) {
    try {
      return await checkLtf(lat, lng, accuracy);
    } catch {
      return { match: { confidence: "none", reason: "Kunde inte hämta reglerna just nu" }, streetName: await streetNameAt(lat, lng), zoneCode: null, assessment: null, source: "ltf" };
    }
  }
  if (DEMO) {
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

/** "Dalagatan 34", via the phone's geocoder. */
export async function streetNameAt(lat: number, lng: number): Promise<string> {
  try {
    const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    if (a?.street) return a.streetNumber ? `${a.street} ${a.streetNumber}` : a.street;
    if (a?.name) return a.name;
  } catch {
    // web without key / offline
  }
  return UNKNOWN;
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
 * Makes sure there is a signed-in user (anonymous is fine for the free
 * web version) and a vehicle row for the plate. Returns the vehicle id.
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

/** Email sign-in with a one-time code (no password). Needs the backend. */
export async function sendEmailCode(email: string): Promise<void> {
  if (DEMO) throw new Error("no-server");
  const { error } = await supabase!.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) throw error;
}

export async function verifyEmailCode(email: string, token: string): Promise<string> {
  if (DEMO) throw new Error("no-server");
  const { data, error } = await supabase!.auth.verifyOtp({ email, token, type: "email" });
  if (error) throw error;
  return data.user?.email ?? email;
}

export async function signOut(): Promise<void> {
  if (!DEMO) await supabase!.auth.signOut();
}

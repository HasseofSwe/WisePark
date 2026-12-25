/**
 * "Hitta närmaste parkering" on the phone: fetches the city's rules around a point (same sources and
 * cache as the single-spot check), Solna's bundled rules and Stockholm Parkering's garages, and lets the
 * rule engine in core decide what this car may do now.
 */
import SOLNA_RDT from "./data/solna-rdt.json";
import { getVehicleProfile, ltfWithin } from "./api";
import { metersBetween, parseGarages, searchNearby, stockholmDate, stockholmLocalTime, type NearbyGarage, type NearbyResult, type RdtSegment } from "../../packages/core/src/index.ts";

const GARAGE_URL = "https://api.stockholmparkering.se:8084/SparkInfartsParkeringService.svc/GetAllAnlaggningParkeringsInfo";
const GARAGE_TTL_MS = 6 * 3600_000;
let garageCache: { at: number; data: NearbyGarage[] } | null = null;

/** Garages with visitor parking (open data from Stockholm Parkering). A failed or odd answer gives null: the list simply has no garages. */
async function garages(): Promise<NearbyGarage[] | null> {
  if (garageCache && Date.now() - garageCache.at < GARAGE_TTL_MS) return garageCache.data;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(GARAGE_URL, { headers: { Accept: "application/json" }, signal: ctrl.signal });
    if (!r.ok) return null;
    const data = parseGarages(await r.json());
    if (!data.length) return null;
    garageCache = { at: Date.now(), data };
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface NearbyOut {
  result: NearbyResult;
  radiusM: number;
  /** When the data was fetched (ms). */
  at: number;
  /** The garage list could not be fetched: shown as a note, the rest still works. */
  garagesMissing: boolean;
  /** The street-cleaning data could not be fetched. */
  cleaningMissing: boolean;
  /** We have rules for this area at all (Stockholm city's data or Solna's). False = "vi har inga regler här än". */
  covered: boolean;
}

const rdtAll = SOLNA_RDT as RdtSegment[];

export async function findNearby(lat: number, lng: number, radiusM: number): Promise<NearbyOut> {
  // The city's rules are the base: if they can't be fetched the search fails (the screen offers "try again").
  const [pt, sv, gar] = await Promise.all([
    ltfWithin("ptillaten", lat, lng, radiusM),
    ltfWithin("servicedagar", lat, lng, radiusM).catch(() => null),
    garages(),
  ]);
  const now = new Date();
  const rdtNear = rdtAll.some((s) => s.l.some(([la, lo]) => metersBetween(lat, lng, la, lo) <= radiusM));
  const result = searchNearby({
    lat, lng, radiusM, ptillaten: pt, service: sv, serviceMissing: !sv, rdt: rdtAll, garages: gar ?? [],
    profile: getVehicleProfile(), today: stockholmDate(now), now: stockholmLocalTime(now),
  });
  return {
    result, radiusM, at: now.getTime(), garagesMissing: !gar, cleaningMissing: !sv,
    covered: (pt.features ?? []).length > 0 || rdtNear || !!gar?.some((g) => metersBetween(lat, lng, g.lat, g.lng) <= radiusM),
  };
}

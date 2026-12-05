/**
 * Distance to the nearest pedestrian crossing, junction, bus stop and level
 * crossing, from OpenStreetMap (Overpass API, no key). Read from the phone,
 * like Stockholm's rule data. Map data © OpenStreetMap contributors (ODbL).
 */
import { nearbyHazards, overpassQuery, spacingVerdict, type Hazard, type OsmData, type SpacingVerdict } from "../../packages/core/src/index.ts";

const ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

export interface SpacingCheck {
  at: { lat: number; lng: number };
  hazards: Hazard[];
  verdict: SpacingVerdict;
  checkedAt: number;
}

async function fetchOsm(url: string, query: string): Promise<OsmData> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(query)}`,
      signal: ctrl.signal,
    });
    if (!r.ok) throw new Error(`Overpass ${r.status}`);
    return (await r.json()) as OsmData;
  } finally {
    clearTimeout(timer);
  }
}

/** Throws if no map server answered. */
export async function checkSpacing(lat: number, lng: number): Promise<SpacingCheck> {
  const q = overpassQuery(lat, lng, 60);
  let last: unknown;
  for (const url of ENDPOINTS) {
    try {
      const osm = await fetchOsm(url, q);
      const hazards = nearbyHazards(osm, lat, lng);
      return { at: { lat, lng }, hazards, verdict: spacingVerdict(hazards), checkedAt: Date.now() };
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error("Overpass");
}

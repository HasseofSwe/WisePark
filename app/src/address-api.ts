import { Platform } from "react-native";
import * as Location from "expo-location";
import { exactAddress, parsePhoton, photonUrl, rankForQuery, splitHouseNumber, type AddressSuggestion } from "../../packages/core/src/index.ts";

/** Identifies the app to Photon's public server, as it asks (generic client agents get 403). */
const UA = "WisePark/0.7 (parking app, Stockholm; https://wisepark.se)";
const TIMEOUT_MS = 6000;

export type SuggestResult = { items: AddressSuggestion[]; error?: string };

async function photon(query: string, near?: { lat: number; lng: number }): Promise<SuggestResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(photonUrl(query, near), {
      signal: ctrl.signal,
      headers: Platform.OS === "web" ? { Accept: "application/json" } : { Accept: "application/json", "User-Agent": UA },
    });
    if (!res.ok) return { items: [], error: `HTTP ${res.status}` };
    return { items: rankForQuery(parsePhoton(await res.json(), 30), query, 5) };
  } catch (e) {
    return { items: [], error: ctrl.signal.aborted ? "timeout" : String((e as Error)?.message ?? e).slice(0, 60) };
  } finally {
    clearTimeout(timer);
  }
}

/** The phone's own geocoder: one hit, labelled by reverse geocoding. */
async function phone(query: string): Promise<AddressSuggestion[]> {
  if (Platform.OS === "web") return [];
  try {
    const hits = await Location.geocodeAsync(/stockholm/i.test(query) ? query : `${query}, Stockholm`);
    const out: AddressSuggestion[] = [];
    for (const h of hits.slice(0, 2)) {
      let title = query.trim();
      let sub = "";
      try {
        const [r] = await Location.reverseGeocodeAsync({ latitude: h.latitude, longitude: h.longitude });
        if (r?.street) title = [r.street, r.streetNumber].filter(Boolean).join(" ");
        sub = [r?.district, r?.city].filter(Boolean).join(", ");
        // Reverse geocoding can land on the neighbour (18 instead of 20). The forward hit is
        // for what was typed, so keep the typed number when the street matches.
        const want = splitHouseNumber(query);
        if (r?.street && want && r.street.toLowerCase().startsWith(want.street.toLowerCase())) {
          title = `${r.street} ${want.number}`;
          if (!out.length) { out.push({ title, sub, lat: h.latitude, lng: h.longitude, street: r.street, housenumber: want.number }); continue; }
        }
      } catch { /* keep the typed text */ }
      if (!out.some((o) => o.title === title)) out.push({ title, sub, lat: h.latitude, lng: h.longitude });
    }
    return out;
  } catch {
    return [];
  }
}

/** Photon first; if it fails or finds nothing, the phone's geocoder. */
export async function suggestAddresses(query: string, near?: { lat: number; lng: number }): Promise<SuggestResult> {
  const p = await photon(query, near);
  // A typed house number that Photon doesn't know (OSM lacks some): ask the phone's
  // geocoder too, which usually has every number, and put its exact hit first.
  if (p.items.length && (!splitHouseNumber(query) || exactAddress(p.items, query))) return p;
  const f = await phone(query);
  if (!f.length) return p.items.length ? p : { items: [], error: p.error };
  const merged = rankForQuery([...f, ...p.items.filter((x) => !f.some((y) => y.title === x.title))], query, 5);
  return { items: merged };
}

/** "Hornsgatan 12" for a map position (the phone's reverse geocoder), or null when unknown/offline/web. */
export async function addressAt(lat: number, lng: number): Promise<string | null> {
  if (Platform.OS === "web") return null;
  try {
    const [r] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    return r?.street ? [r.street, r.streetNumber].filter(Boolean).join(" ") : null;
  } catch {
    return null;
  }
}

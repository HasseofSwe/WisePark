import { Platform } from "react-native";
import * as Location from "expo-location";
import { parsePhoton, photonUrl, type AddressSuggestion } from "../../packages/core/src/index.ts";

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
    return { items: parsePhoton(await res.json(), 4) };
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
  if (p.items.length) return p;
  const f = await phone(query);
  return f.length ? { items: f } : p;
}

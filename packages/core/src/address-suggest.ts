/**
 * Address suggestions while typing (manual place picker, Mina platser).
 *
 * Uses Photon (photon.komoot.io), a free OpenStreetMap geocoder made for
 * search-as-you-type. The public server asks for fair use and gives no uptime
 * promise, so the app waits until 3 letters, debounces, and falls back to the
 * phone's own geocoder when Photon fails. (Nominatim's policy forbids autocomplete.)
 */

export interface AddressSuggestion {
  /** Main line, e.g. "Hornsgatan 12". */
  title: string;
  /** Second line, e.g. "Södermalm, Stockholm". */
  sub: string;
  lat: number;
  lng: number;
}

export const SUGGEST_MIN_CHARS = 3;
export const SUGGEST_DEBOUNCE_MS = 300;
const PHOTON = "https://photon.komoot.io/api/";
/** Stockholm county, roughly: minLon,minLat,maxLon,maxLat. */
const STOCKHOLM_BBOX = "17.2,58.7,19.4,60.3";

export function shouldSuggest(query: string): boolean {
  return query.trim().length >= SUGGEST_MIN_CHARS;
}

export function photonUrl(query: string, near?: { lat: number; lng: number }, limit = 5): string {
  const p = new URLSearchParams({ q: query.trim(), limit: String(limit * 2), bbox: STOCKHOLM_BBOX, lang: "default" });
  const c = near ?? { lat: 59.3293, lng: 18.0686 };
  p.set("lat", c.lat.toFixed(5));
  p.set("lon", c.lng.toFixed(5));
  return `${PHOTON}?${p.toString()}`;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: Record<string, string | undefined>;
}

/** Photon GeoJSON -> at most `limit` unique Swedish suggestions. */
export function parsePhoton(json: unknown, limit = 5): AddressSuggestion[] {
  const feats = (json as { features?: PhotonFeature[] })?.features ?? [];
  const out: AddressSuggestion[] = [];
  const seen = new Set<string>();
  for (const f of feats) {
    const pr = f.properties ?? {};
    const xy = f.geometry?.coordinates;
    if (!xy || typeof xy[0] !== "number" || typeof xy[1] !== "number") continue;
    if (pr.countrycode && pr.countrycode.toUpperCase() !== "SE") continue;
    const street = pr.street ?? (pr.type === "street" ? pr.name : undefined);
    const title = street
      ? [street, pr.housenumber].filter(Boolean).join(" ")
      : pr.name ?? "";
    if (!title) continue;
    const area = pr.district ?? pr.locality ?? (pr.name && pr.name !== street && street ? pr.name : undefined);
    const city = pr.city ?? pr.county;
    const sub = [area, city].filter((x, i, a) => x && a.indexOf(x) === i && x !== title).join(", ");
    const key = `${title}|${city ?? ""}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title, sub, lat: xy[1], lng: xy[0] });
    if (out.length >= limit) break;
  }
  return out;
}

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
  /** Street name alone, when known ("Hornsgatan"). */
  street?: string;
  /** House number when the hit is an exact address ("20", "20B"). */
  housenumber?: string;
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
  // With a house number, ask for more hits: Photon often ranks the bare street and
  // nearby numbers above the exact one, and we re-rank locally.
  const n = splitHouseNumber(query) ? Math.max(limit * 4, 20) : limit * 2;
  const p = new URLSearchParams({ q: query.trim(), limit: String(n), bbox: STOCKHOLM_BBOX });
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
    out.push({ title, sub, lat: xy[1], lng: xy[0], ...(street ? { street } : {}), ...(street && pr.housenumber ? { housenumber: pr.housenumber } : {}) });
    if (out.length >= limit) break;
  }
  return out;
}

const norm = (x: string) => x.toLowerCase().replace(/\s+/g, "");

/**
 * "Hornsgatan 20" -> { street: "Hornsgatan", number: "20" }. Accepts "20B", "20 b",
 * and a trailing ", Stockholm". Null when the text has no house number at the end.
 */
export function splitHouseNumber(query: string): { street: string; number: string } | null {
  const q = query.split(",")[0]!.trim();
  const m = /^(.*\D)\s+(\d{1,4})\s?([a-zA-Z])?$/.exec(q);
  if (!m || !/[a-zA-ZåäöÅÄÖéü]{2}/.test(m[1]!)) return null;
  return { street: m[1]!.trim(), number: m[2]! + (m[3] ? m[3].toUpperCase() : "") };
}

type Fit = 0 | 1 | 2 | 3;
/** 0 = exact street + number, 1 = same number with a letter (20A), 2 = same street, 3 = other. */
function fit(a: AddressSuggestion, want: { street: string; number: string }): Fit {
  const street = a.street ?? a.title.replace(/\s+\d.*$/, "");
  if (!norm(street).startsWith(norm(want.street))) return 3;
  const hn = a.housenumber ? norm(a.housenumber) : "";
  if (hn === norm(want.number)) return 0;
  if (hn && /^\d+$/.test(want.number) && hn.startsWith(want.number) && /^[a-z]$/.test(hn.slice(want.number.length))) return 1;
  return 2;
}

/**
 * Put hits for the typed house number first: exact number, then 20A/20B, then the
 * same street, then the rest. Without a number in the query the order is kept.
 */
export function rankForQuery(items: AddressSuggestion[], query: string, limit = 5): AddressSuggestion[] {
  const want = splitHouseNumber(query);
  if (!want) return items.slice(0, limit);
  return items
    .map((a, i) => ({ a, i, f: fit(a, want) }))
    .sort((x, y) => x.f - y.f || x.i - y.i)
    .map((x) => x.a)
    .slice(0, limit);
}

/** The one address that matches the typed street + number exactly, if there is exactly one. */
export function exactAddress(items: AddressSuggestion[], query: string): AddressSuggestion | null {
  const want = splitHouseNumber(query);
  if (!want) return null;
  const hits = items.filter((a) => fit(a, want) === 0);
  if (hits.length === 0) return null;
  // The same address can come back twice a few metres apart (entrance + building).
  const first = hits[0]!;
  const near = (h: AddressSuggestion) => Math.abs(h.lat - first.lat) < 0.002 && Math.abs(h.lng - first.lng) < 0.004;
  const same = hits.every((h) => norm(h.title) === norm(first.title) && near(h));
  return same ? first : null;
}

/** True when the typed text has a house number and no suggestion has that number. */
export function numberMissing(items: AddressSuggestion[], query: string): boolean {
  const want = splitHouseNumber(query);
  return !!want && items.length > 0 && !items.some((a) => fit(a, want) <= 1);
}

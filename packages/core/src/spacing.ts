/**
 * "Hur står bilen?" – distance rules (Trafikförordningen 1998:1276, 3 kap.)
 * and the distance from a parked car to the nearest pedestrian crossing,
 * junction, bus stop and level crossing, from OpenStreetMap data.
 *
 * GPS and map data are off by a few metres, so the result is a warning to
 * check, never a promise that the car stands right.
 */

export type HazardKind = "crossing" | "junction" | "bus_stop" | "level_crossing";

export interface SpacingRule {
  kind: HazardKind;
  /** Metres. For bus stops: before the sign. */
  limitM: number;
  /** Bus stops: metres after the sign. */
  afterM?: number;
  /** Where the rule is written. */
  ref: string;
}

/** Checked against riksdagen.se (SFS 1998:1276) and Transportstyrelsen "Stanna och parkera", Dec 2026. */
export const SPACING_RULES: Record<HazardKind, SpacingRule> = {
  // 3:53 p.1: not stop or park on or within 10 m before a crossing, cycle passage or cycle crossing.
  crossing: { kind: "crossing", limitM: 10, ref: "TrF 3 kap. 53 § 1" },
  // 3:53 p.2: not in a junction or within 10 m of the crossing carriageway's nearest edge.
  junction: { kind: "junction", limitM: 10, ref: "TrF 3 kap. 53 § 2" },
  // 3:54: bus stop, 20 m before and 5 m after the stop sign unless signed otherwise.
  bus_stop: { kind: "bus_stop", limitM: 20, afterM: 5, ref: "TrF 3 kap. 54 §" },
  // 3:55 p.1: not park within 30 m of a level crossing.
  level_crossing: { kind: "level_crossing", limitM: 30, ref: "TrF 3 kap. 55 § 1" },
};

// ---- OpenStreetMap (Overpass JSON) ----
export interface OsmNode { type: "node"; id: number; lat: number; lon: number; tags?: Record<string, string> }
export interface OsmWay { type: "way"; id: number; nodes: number[]; geometry?: { lat: number; lon: number }[]; tags?: Record<string, string> }
export interface OsmData { elements: (OsmNode | OsmWay | { type: string })[] }

/** Roads that make a junction ("vägkorsning"). Service roads and car park exits do not. */
const ROADS = new Set([
  "motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street",
  "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link",
]);

/** Overpass query for everything within `radius` metres. */
export function overpassQuery(lat: number, lng: number, radius = 60): string {
  const a = `around:${Math.round(radius)},${lat.toFixed(6)},${lng.toFixed(6)}`;
  return `[out:json][timeout:10];(node(${a})[highway=crossing];node(${a})[highway=bus_stop];node(${a})[railway=level_crossing];way(${a})[highway~"^(${[...ROADS].join("|")})$"];);out body geom;`;
}

/** A marked crossing is an "övergångsställe"; an unmarked one is not. */
function isMarkedCrossing(tags: Record<string, string>): boolean {
  const c = tags.crossing ?? "";
  if (c === "unmarked" || c === "no" || c === "informal") return false;
  if (tags["crossing:markings"] === "no") return false;
  return c === "" || ["marked", "zebra", "uncontrolled", "traffic_signals", "pedestrian_signals"].includes(c) || tags.crossing_ref === "zebra";
}

// Local flat projection around the car: metres east (x) and north (y).
type XY = [number, number];
function projector(lat0: number, lng0: number) {
  const k = Math.cos((lat0 * Math.PI) / 180) * 111_320;
  return (lat: number, lng: number): XY => [(lng - lng0) * k, (lat - lat0) * 110_540];
}
function segDist(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
function lineDist(p: XY, line: XY[]): number {
  const first = line[0];
  if (!first) return Infinity;
  if (line.length === 1) return Math.hypot(p[0] - first[0], p[1] - first[1]);
  let best = Infinity;
  for (let i = 1; i < line.length; i++) best = Math.min(best, segDist(p, line[i - 1]!, line[i]!));
  return best;
}

/** Half the width of a road: from width=, else lanes, else a city default. */
export function halfWidthM(tags: Record<string, string> = {}): number {
  const w = parseFloat(tags.width ?? "");
  if (w > 0 && w < 60) return w / 2;
  const lanes = parseInt(tags.lanes ?? "", 10);
  if (lanes > 0 && lanes < 10) return (lanes * 3.25) / 2;
  return tags.oneway === "yes" ? 2.5 : 3.5;
}

export interface Hazard {
  kind: HazardKind;
  /** Metres from the car (to the crossing road's edge for junctions). Rounded to whole metres. */
  distanceM: number;
  limitM: number;
  name?: string;
  lat: number;
  lng: number;
}

/**
 * Hazards near the car, nearest first. Only those within twice their limit
 * (and at most 60 m) are returned.
 */
export function nearbyHazards(osm: OsmData, lat: number, lng: number): Hazard[] {
  const proj = projector(lat, lng);
  const me: XY = [0, 0];
  const out: Hazard[] = [];
  const nodes = osm.elements.filter((e): e is OsmNode => e.type === "node");
  const ways = osm.elements.filter((e): e is OsmWay => e.type === "way" && !!(e as OsmWay).geometry && ROADS.has((e as OsmWay).tags?.highway ?? ""));

  const push = (kind: HazardKind, d: number, at: { lat: number; lng: number }, name?: string) => {
    const limit = SPACING_RULES[kind].limitM;
    if (d <= Math.min(60, limit * 2)) out.push({ kind, distanceM: Math.max(0, Math.round(d)), limitM: limit, name, ...at });
  };

  for (const n of nodes) {
    const t = n.tags ?? {};
    const d = Math.hypot(...proj(n.lat, n.lon));
    if (t.highway === "crossing" && isMarkedCrossing(t)) push("crossing", d, { lat: n.lat, lng: n.lon });
    else if (t.highway === "bus_stop") push("bus_stop", d, { lat: n.lat, lng: n.lon }, t.name);
    else if (t.railway === "level_crossing") push("level_crossing", d, { lat: n.lat, lng: n.lon });
  }

  // Junctions: the car's own street is the nearest road. Every other road that
  // meets it counts; measure to that road's nearest edge.
  if (ways.length) {
    const lines = new Map(ways.map((w) => [w.id, w.geometry!.map((g) => proj(g.lat, g.lon))]));
    const mine = ways.map((w) => ({ w, d: lineDist(me, lines.get(w.id)!) })).sort((a, b) => a.d - b.d)[0];
    if (mine && mine.d < 25) {
      const myName = mine.w.tags?.name;
      // Same street drawn as several ways counts as one street.
      const myWays = new Set(ways.filter((w) => w.id === mine.w.id || (myName && w.tags?.name === myName)).map((w) => w.id));
      const myNodes = new Set(ways.filter((w) => myWays.has(w.id)).flatMap((w) => w.nodes));
      for (const w of ways) {
        if (myWays.has(w.id)) continue;
        const shared = w.nodes.find((id) => myNodes.has(id));
        if (shared === undefined) continue;
        const i = w.nodes.indexOf(shared);
        const at = w.geometry![i] ?? w.geometry![0];
        if (!at) continue;
        const d = lineDist(me, lines.get(w.id)!) - halfWidthM(w.tags);
        push("junction", d, { lat: at.lat, lng: at.lon }, w.tags?.name);
      }
    }
  }

  // One entry per kind and name: the nearest.
  out.sort((a, b) => a.distanceM - b.distanceM);
  const seen = new Set<string>();
  return out.filter((h) => {
    const key = `${h.kind}:${h.kind === "crossing" ? Math.round(h.lat * 5e3) + "," + Math.round(h.lng * 5e3) : h.name ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export interface SpacingVerdict {
  /**
   * The map is a warning only, never an approval (GPS and OpenStreetMap are off by metres, and
   * OpenStreetMap misses crossings): "warn" = something within or near its limit; "info" = nothing
   * near on the map, but the driver must still look. Never green.
   */
  tone: "info" | "warn";
  /**
   * too_close: something within its limit. near_limit: something less than NEAR_MARGIN_M over its limit.
   * nothing_near: hazards on the map, all well over their limits. nothing_found: nothing at all on the map.
   */
  status: "too_close" | "near_limit" | "nothing_near" | "nothing_found";
  /** The hazard to show first (nearest relative to its limit), or null. */
  worst: Hazard | null;
  /** Everything within its limit. */
  within: Hazard[];
}

/** GPS (a few metres) + the crossing drawn as one point in the middle of the road: a map distance this close over the limit may be under it. */
export const NEAR_MARGIN_M = 5;

export function spacingVerdict(hazards: Hazard[]): SpacingVerdict {
  const rel = (h: Hazard) => h.distanceM / h.limitM;
  const within = hazards.filter((h) => h.distanceM < h.limitM).sort((a, b) => rel(a) - rel(b));
  if (within.length) return { tone: "warn", status: "too_close", worst: within[0]!, within };
  const near = hazards.filter((h) => h.distanceM < h.limitM + NEAR_MARGIN_M).sort((a, b) => rel(a) - rel(b));
  if (near.length) return { tone: "warn", status: "near_limit", worst: near[0]!, within: [] };
  return { tone: "info", status: hazards.length ? "nothing_near" : "nothing_found", worst: null, within: [] };
}

/** AR measurement: distance between two points in metres, and how far is left to the limit. */
export function measured(a: [number, number, number], b: [number, number, number], limitM: number): { distanceM: number; missingM: number } {
  const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const distanceM = Math.round(d * 10) / 10;
  return { distanceM, missingM: Math.max(0, Math.round((limitM - distanceM) * 10) / 10) };
}

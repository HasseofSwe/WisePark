/**
 * Picks safe AR hit-test points for the camera distance meter.
 *
 * Why this exists: v0.9.0 measured ~70 m for a 3 m tape. The old code took any
 * hit, including ARCore feature points and estimated planes, and fell back to
 * hits[0]. Those can sit tens of metres away (a feature on a far wall, a ray
 * that grazes the ground near the horizon), and one such point ruins the result.
 * Now only real detected ground planes count, close to the phone and below it.
 */
export type ArPoint = [number, number, number];

export interface ArHit {
  type: string;
  position: ArPoint;
}

/** Furthest a point may be from the phone. Further away the ray grazes the ground and small tilts give metres of error. */
export const AR_MAX_REACH_M = 8;
/** The ground must be at least this far below the camera (rejects tables, car roofs, a plane level with the phone). */
export const AR_MIN_DROP_M = 0.3;
/** A street measurement longer than this is not believable: ask the user to measure again. */
export const AR_MAX_DISTANCE_M = 40;

/** Detected ground planes: the reliable hits. */
const PLANE_TYPES = ["ExistingPlaneUsingExtent", "ExistingPlane"];
/**
 * Fallback when no plane is detected yet (plain floors, poor light, indoors): the phone's own ground estimate.
 * Only close to the phone, where it is good enough. FeaturePoint is never used: it can sit anywhere, also 70 m away.
 */
const FALLBACK_TYPES = ["EstimatedHorizontalPlane", "DepthPoint"];
export const AR_FALLBACK_REACH_M = 5;

export type ArAim =
  | { ok: true; point: ArPoint; reachM: number; /** true = from the fallback estimate, not a detected plane */ rough: boolean }
  | { ok: false; why: "noGround" | "tooFar" };

export function pickArAim(hits: readonly ArHit[] | null | undefined, camera: ArPoint): ArAim {
  let tooFar = false;
  const good: { point: ArPoint; reachM: number; inside: boolean; rough: boolean }[] = [];
  for (const h of hits ?? []) {
    const rough = FALLBACK_TYPES.includes(h.type);
    if (!rough && !PLANE_TYPES.includes(h.type)) continue;
    const p = h.position;
    if (!p || p.length < 3 || !p.every(Number.isFinite)) continue;
    if (camera[1] - p[1] < AR_MIN_DROP_M) continue;
    const reachM = Math.hypot(p[0] - camera[0], p[1] - camera[1], p[2] - camera[2]);
    if (reachM > (rough ? AR_FALLBACK_REACH_M : AR_MAX_REACH_M)) { tooFar = true; continue; }
    good.push({ point: [p[0], p[1], p[2]], reachM, inside: h.type === "ExistingPlaneUsingExtent", rough });
  }
  // Detected planes first, then a hit inside the plane's measured area, then the nearest.
  good.sort((a, b) => Number(a.rough) - Number(b.rough) || Number(b.inside) - Number(a.inside) || a.reachM - b.reachM);
  const best = good[0];
  if (best) return { ok: true, point: best.point, reachM: best.reachM, rough: best.rough };
  return { ok: false, why: tooFar ? "tooFar" : "noGround" };
}

/** Distance along the ground (height ignored), rounded to 0,1 m, plus what is missing to the limit. */
export function measuredGround(a: ArPoint, b: ArPoint, limitM: number): { distanceM: number; missingM: number; plausible: boolean } {
  const d = Math.hypot(a[0] - b[0], a[2] - b[2]);
  const distanceM = Math.round(d * 10) / 10;
  return {
    distanceM,
    missingM: Math.max(0, Math.round((limitM - distanceM) * 10) / 10),
    plausible: Number.isFinite(d) && distanceM <= AR_MAX_DISTANCE_M,
  };
}

// ---- What to measure, and what the measurement means ----

/** The kinds the camera meter measures. */
export type ArKind = "crossing" | "junction" | "bus_stop";
/** Where the crossing / junction / bus stop sign is, seen from the parked car (the car faces the driving direction). */
export type ArSide = "ahead" | "behind";

/**
 * The legal minimum for this kind and side (Trafikförordningen 1998:1276, 3 kap.):
 * - crossing (53 § 1): 10 m BEFORE the crossing only. Behind the car (the car stands after it): no distance rule,
 *   the car may only not stand on it. -> null.
 * - junction (53 § 2): 10 m from the crossing carriageway's nearest edge, on both sides.
 * - bus stop (54 §): 20 m before the stop sign, 5 m after it.
 */
export function arLimit(kind: ArKind, side: ArSide): number | null {
  if (kind === "crossing") return side === "ahead" ? 10 : null;
  if (kind === "junction") return 10;
  return side === "ahead" ? 20 : 5;
}

/** Margin of a camera measurement near the limit: 1 m plus 5 % of the limit. Inside it the app cannot tell. */
export function arMarginM(limitM: number): number {
  return Math.round((1 + 0.05 * limitM) * 10) / 10;
}

/**
 * too_close: clearly under the limit (red). near_limit: within the margin either side (yellow, check with a tape).
 * clear: over the limit by more than the margin (blue information, never a green "the car stands right":
 * only this one distance was measured).
 */
export type ArVerdict = "too_close" | "near_limit" | "clear";

export function arVerdict(distanceM: number, limitM: number): { verdict: ArVerdict; marginM: number; missingM: number } {
  const marginM = arMarginM(limitM);
  const missingM = Math.max(0, Math.round((limitM - distanceM) * 10) / 10);
  const verdict: ArVerdict = distanceM < limitM - marginM ? "too_close" : distanceM < limitM + marginM ? "near_limit" : "clear";
  return { verdict, marginM, missingM };
}

/** The map object a camera measurement is tied to: nearest hazard of the chosen kind, by map data. */
export function measureTarget<H extends { kind: string; distanceM: number }>(hazards: readonly H[] | null | undefined, kind: string): H | null {
  return [...(hazards ?? [])].filter((h) => h.kind === kind).sort((a, b) => a.distanceM - b.distanceM)[0] ?? null;
}

export interface CrossCheck {
  /** Distance to base the verdict on: the shorter of camera and map when they disagree (cautious). */
  distanceM: number;
  /** Camera and map agree within tolerance. */
  agree: boolean;
}

/** GPS is off by a few metres, the camera by decimetres. If they differ more than this, say so instead of picking silently. */
export function crossCheck(cameraM: number, mapM: number | null | undefined): CrossCheck {
  if (mapM == null) return { distanceM: cameraM, agree: true };
  const tol = Math.max(5, mapM * 0.5);
  const agree = Math.abs(cameraM - mapM) <= tol;
  return { distanceM: agree ? cameraM : Math.min(cameraM, mapM), agree };
}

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

/** Detected ground only. FeaturePoint, EstimatedHorizontalPlane and DepthPoint are too unreliable for a verdict. */
const PLANE_TYPES = ["ExistingPlaneUsingExtent", "ExistingPlane"];

export type ArAim =
  | { ok: true; point: ArPoint; reachM: number }
  | { ok: false; why: "noGround" | "tooFar" };

export function pickArAim(hits: readonly ArHit[] | null | undefined, camera: ArPoint): ArAim {
  let tooFar = false;
  const good: { point: ArPoint; reachM: number; inside: boolean }[] = [];
  for (const h of hits ?? []) {
    if (!PLANE_TYPES.includes(h.type)) continue;
    const p = h.position;
    if (!p || p.length < 3 || !p.every(Number.isFinite)) continue;
    if (camera[1] - p[1] < AR_MIN_DROP_M) continue;
    const reachM = Math.hypot(p[0] - camera[0], p[1] - camera[1], p[2] - camera[2]);
    if (reachM > AR_MAX_REACH_M) { tooFar = true; continue; }
    good.push({ point: [p[0], p[1], p[2]], reachM, inside: h.type === "ExistingPlaneUsingExtent" });
  }
  // Prefer a hit inside the plane's measured area, then the nearest.
  good.sort((a, b) => Number(b.inside) - Number(a.inside) || a.reachM - b.reachM);
  const best = good[0];
  if (best) return { ok: true, point: best.point, reachM: best.reachM };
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

/**
 * Zone confidence (design doc §5): never start a payment just because
 * GPS is *near* a zone. The database returns candidate segments with
 * distances; this decides whether we can trust the match.
 */
export interface Candidate {
  segmentId: string;
  zoneCode: string | null;
  /** Metres from the GPS fix to the segment. */
  distanceM: number;
  /** Which side of the street the fix is on, if determinable. */
  side?: "left" | "right" | null;
}

export type MatchResult =
  | { confidence: "high"; match: Candidate }
  | { confidence: "low"; candidates: Candidate[]; reason: string }
  | { confidence: "none"; reason: string };

export interface MatchOptions {
  /** Max distance for a usable match. */
  maxDistanceM?: number;
  /** Second candidate must be at least this much further to be unambiguous. */
  ambiguityMarginM?: number;
  /** Reported GPS accuracy (metres). */
  gpsAccuracyM?: number;
}

export function decideMatch(candidates: Candidate[], opts: MatchOptions = {}): MatchResult {
  const maxDistance = opts.maxDistanceM ?? 25;
  const margin = opts.ambiguityMarginM ?? 8;
  const accuracy = opts.gpsAccuracyM ?? 10;

  const sorted = [...candidates].filter((c) => c.distanceM <= maxDistance).sort((a, b) => a.distanceM - b.distanceM);
  const best = sorted[0];
  if (!best) return { confidence: "none", reason: "Ingen gata med kända regler i närheten" };

  if (accuracy > 30) {
    return { confidence: "low", candidates: sorted.slice(0, 3), reason: "Osäker GPS-position" };
  }
  const second = sorted[1];
  const differentRules = second && (second.zoneCode !== best.zoneCode || second.segmentId !== best.segmentId);
  if (second && differentRules && second.distanceM - best.distanceM < margin) {
    return { confidence: "low", candidates: sorted.slice(0, 3), reason: "Nära gräns mellan gator eller zoner" };
  }
  return { confidence: "high", match: best };
}

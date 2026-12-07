/**
 * "Fota bilen": Claude looks at a photo of the parked car and its
 * surroundings and judges the placement. The answer is a warning only:
 * distances from a photo are estimates.
 */
import { SPACING_RULES } from "./spacing.ts";

export type CarItemKind = "crossing" | "junction" | "bus_stop" | "kerb" | "driveway" | "direction" | "other";
export type CarItemStatus = "ok" | "problem" | "unsure" | "not_seen";

export interface CarCheck {
  /** false: the photo does not show the car and its surroundings well enough. */
  readable: boolean;
  /** What to do about an unreadable photo, in plain Swedish. */
  problem: string | null;
  items: { kind: CarItemKind; status: CarItemStatus; estimate_m: number | null; text: string }[];
  /** One short sentence for the driver. */
  summary: string;
}

/** Structured-output schema. The Edge Function keeps an identical copy (tested). */
export const CAR_CHECK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["readable", "problem", "items", "summary"],
  properties: {
    readable: { type: "boolean" },
    problem: { type: ["string", "null"] },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "status", "estimate_m", "text"],
        properties: {
          kind: { type: "string", enum: ["crossing", "junction", "bus_stop", "kerb", "driveway", "direction", "other"] },
          status: { type: "string", enum: ["ok", "problem", "unsure", "not_seen"] },
          estimate_m: { type: ["number", "null"] },
          text: { type: "string" },
        },
      },
    },
    summary: { type: "string" },
  },
} as const;

const LIMIT: Partial<Record<CarItemKind, number>> = {
  crossing: SPACING_RULES.crossing.limitM,
  junction: SPACING_RULES.junction.limitM,
  bus_stop: SPACING_RULES.bus_stop.limitM,
};

/**
 * ok = nothing wrong in the photo (shown as information, never as "the car stands right").
 * move = something is wrong. unsure = check yourself (incl. photo and map disagree, or too close to a limit).
 */
export type CarVerdict = "ok" | "move" | "unsure" | "unreadable";

/** A photo estimate is off by 1–2 m: this close over the limit is not enough to say it is fine. */
export const PHOTO_MARGIN_M = 2;

/** The map's distances (OpenStreetMap), compared with the photo. */
export interface MapDistance { kind: string; distanceM: number }

/**
 * The app decides the verdict itself from the items, so a distance under the
 * legal limit is always "move", whatever the model's wording.
 */
export function carVerdict(c: CarCheck, map: MapDistance[] = []): { verdict: CarVerdict; worst: CarCheck["items"][number] | null; conflict?: { kind: CarItemKind; mapM: number; photoM: number | null } } {
  if (!c.readable) return { verdict: "unreadable", worst: null };
  const tooClose = (i: CarCheck["items"][number]) => {
    const lim = LIMIT[i.kind];
    return lim !== undefined && i.estimate_m !== null && i.estimate_m < lim;
  };
  const items = c.items.map((i) => (tooClose(i) && i.status !== "not_seen" ? { ...i, status: "problem" as const } : i));
  const problem = items.filter((i) => i.status === "problem")
    .sort((a, b) => (a.estimate_m ?? 0) / (LIMIT[a.kind] ?? 1) - (b.estimate_m ?? 0) / (LIMIT[b.kind] ?? 1))[0];
  if (problem) return { verdict: "move", worst: problem };
  // The map says something is within its limit, but the photo saw no problem: the sources disagree.
  for (const m of map) {
    const lim = LIMIT[m.kind as CarItemKind];
    if (lim === undefined || m.distanceM >= lim) continue;
    const item = items.find((i) => i.kind === m.kind) ?? null;
    return { verdict: "unsure", worst: item, conflict: { kind: m.kind as CarItemKind, mapM: m.distanceM, photoM: item?.estimate_m ?? null } };
  }
  const unsure = items.find((i) => i.status === "unsure");
  if (unsure) return { verdict: "unsure", worst: unsure };
  // Just over the limit in a photo is not enough.
  const close = items.find((i) => {
    const lim = LIMIT[i.kind];
    return lim !== undefined && i.estimate_m !== null && i.status !== "not_seen" && i.estimate_m < lim + PHOTO_MARGIN_M;
  });
  if (close) return { verdict: "unsure", worst: close };
  return { verdict: "ok", worst: null };
}

export const carLimit = (k: CarItemKind): number | null => LIMIT[k] ?? null;

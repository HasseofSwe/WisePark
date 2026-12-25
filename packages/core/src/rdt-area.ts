/**
 * Parking rules from Transportstyrelsen's RDT for a municipality (first: Solna),
 * prepared offline into a small file of street segments (see docs/RDT-SOLNA.md).
 * Only rules we fully understand are in the file; everything else stays "check the sign".
 * Pure functions: position and date are passed in.
 */
import { addDays, isoWeekNumber, weekdayOf, type CalDate } from "./calendar.ts";
import type { Rule, Weekday } from "./rules.ts";

/** [days (ISO 1=Mon), from min, to min, weeks, months [first,last] (may wrap)] */
export type RdtForbid = [Weekday[], number, number, "odd" | "even" | null, [number, number] | null];

export interface RdtSegment {
  /** street name from the regulation's location text */
  s: string;
  /** fee zone / taxa ("A", "B", "Boende") */
  t: string | null;
  /** fee applies (hours are in the taxa decision, not in this data) */
  f: 0 | 1;
  /** max parking time in minutes, if any */
  m: number | null;
  /** stopping/parking is forbidden all the time (förbud) */
  b?: 0 | 1;
  /** forbidden windows (street cleaning etc.) */
  x: RdtForbid[];
  /** polyline [lat, lng][] */
  l: [number, number][];
  /** side of the road the regulation is on */
  k: string | null;
}

const K = Math.PI / 180;
function distToLineM(lat: number, lng: number, line: [number, number][]): number {
  const cos = Math.cos(lat * K);
  const px = lng * K * cos, py = lat * K;
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!;
    const ax = a[1] * K * cos, ay = a[0] * K;
    const bx = b[1] * K * cos, by = b[0] * K;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    best = Math.min(best, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)) * 6_371_000);
  }
  return best;
}

export interface RdtPick {
  /** segments within a few metres of the closest one (both road sides, overlaps) */
  segments: RdtSegment[];
  distanceM: number;
  /** the candidates carry different rules: the user's side cannot be told */
  ambiguous: boolean;
  /** the position is on another street than the one named (address/phone): nothing here applies to it */
  otherStreet?: boolean;
}

const norm = (x: string) => x.toLowerCase().replace(/\s+/g, " ").trim();
/** "Prostvägen 7" belongs to the street "Prostvägen"; "Prostvägen" does not belong to "Prostvägen Norra". */
export function sameStreet(segmentStreet: string, named: string): boolean {
  const b = norm(named);
  // some regulations name several streets in one text: "Frögatan/Gustav III:s boulevard", "Skogsvägen och Verkstadsvägen"
  return segmentStreet.split(/\/|,| och /).map(norm).some((a) => !!a && (b === a || (b.startsWith(a + " ") && /^\d/.test(b.slice(a.length + 1)))));
}

const sameRules = (a: RdtSegment, b: RdtSegment) =>
  a.t === b.t && a.f === b.f && a.m === b.m && !!a.b === !!b.b && JSON.stringify(a.x) === JSON.stringify(b.x);

/** Closest regulated street segment within maxM metres, or null. */
export function pickRdtSegment(data: RdtSegment[], lat: number, lng: number, maxM = 18, street?: string | null): RdtPick | null {
  if (street) {
    // The address (or the phone) says which street this is. Rules of another street never count,
    // even if its road is closer to the pin (an entrance set back from the road, a side street).
    const mine = pickRdtSegment(data.filter((x) => sameStreet(x.s, street)), lat, lng, 50);
    if (mine) return mine;
    const other = pickRdtSegment(data, lat, lng, maxM);
    return other ? { ...other, ambiguous: true, otherStreet: true } : null;
  }
  const near = data.map((s) => ({ s, d: distToLineM(lat, lng, s.l) })).filter((x) => x.d <= maxM).sort((a, b) => a.d - b.d);
  if (!near.length) return null;
  const first = near[0]!;
  const segments = near.filter((x) => x.d <= first.d + 8).map((x) => x.s);
  return { segments, distanceM: first.d, ambiguous: segments.some((s) => !sameRules(s, first.s)) };
}

function inMonths(m: [number, number] | null, month: number): boolean {
  if (!m) return true;
  const [a, b] = m;
  return a <= b ? month >= a && month <= b : month >= a || month <= b;
}

/** Rules for the next 7 days starting `today`: forbidden windows and the time limit. */
export function rdtRules(seg: RdtSegment, today: CalDate): Rule[] {
  const rules: Rule[] = [];
  if (seg.b) rules.push({ kind: "no_parking", note: "Stannande eller parkering förbjuden här", window: { days: [1, 2, 3, 4, 5, 6, 7], start: 0, end: 1440 } });
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    const dw = weekdayOf(d) as Weekday;
    for (const [days, from, to, weeks, months] of seg.x) {
      if (!days.includes(dw) || !inMonths(months, d.m)) continue;
      if (weeks === "even" && isoWeekNumber(d) % 2 !== 0) continue;
      if (weeks === "odd" && isoWeekNumber(d) % 2 !== 1) continue;
      rules.push({ kind: "no_parking", note: "Parkering förbjuden (städning)", window: { days: [dw], start: from, end: to } });
    }
  }
  if (seg.m) rules.push({ kind: "max_duration", minutes: seg.m, window: { days: [1, 2, 3, 4, 5, 6, 7], start: 0, end: 1440 } });
  return rules;
}

/** What we could not say, in plain Swedish, for the "check the sign" text. */
export function rdtUnclearText(pick: RdtPick): string | null {
  if (pick.otherStreet) return "Platsen ligger vid en annan gata än vägen som är närmast: läs skylten";
  if (pick.ambiguous) return "Olika regler på vägens två sidor: läs skylten på din sida";
  const s = pick.segments[0];
  if (s?.f) return `Avgift gäller här${s.t ? ` (taxa ${s.t})` : ""}. Avgiftstiderna står på skylten`;
  return null;
}

/** Rules for a pick; when the road sides differ, the strictest of both (and the answer is flagged unclear). */
export function rdtRulesFor(pick: RdtPick, today: CalDate): Rule[] {
  const seen = new Set<string>();
  const out: Rule[] = [];
  for (const s of pick.segments)
    for (const r of rdtRules(s, today)) {
      const k = JSON.stringify(r);
      if (!seen.has(k)) { seen.add(k); out.push(r); }
    }
  return out;
}

/**
 * Compare an AI transcription with the facit (pure functions, tested in packages/core/test/sign-eval.test.ts).
 * Two levels: field by field (what the AI read) and verdict (what the app would answer).
 */
import { evaluateSign, type Plate, type SignTranscription } from "../../packages/core/src/sign-engine.ts";
import { assess, type LocalTime, type Weekday } from "../../packages/core/src/rules.ts";
import { weekdayOf } from "../../packages/core/src/calendar.ts";
import type { SignUser } from "../../packages/core/src/sign-read.ts";

export interface FieldDiff { plate: number; field: string; facit: unknown; ai: unknown }

const timeKey = (t: Plate["times"][number]) => `${t.format}|${t.day ?? "none"}|${t.start}|${t.end}`;
const norm = (p: Plate): Record<string, unknown> => ({
  type: p.type, ban_symbol: p.ban_symbol ?? "none", vehicles: [...p.vehicles].sort().join(","), vehicles_except: !!p.vehicles_except,
  max_minutes: p.max_minutes ?? null, fee: !!p.fee, price_per_hour: p.price_per_hour ?? null, disc: !!p.disc, zone: !!p.zone,
  text_kind: p.text_kind ?? "none", arrow: p.arrow ?? "none", times: p.times.map(timeKey).sort().join(";"),
  date_from: p.date_from ?? null, date_to: p.date_to ?? null, weeks: p.weeks ?? "none", boende_area: p.boende_area ?? null,
});

/** Plate-by-plate differences in every field that can change an answer (free text and `legible` are ignored). */
export function fieldDiffs(facit: SignTranscription, ai: SignTranscription): FieldDiff[] {
  const out: FieldDiff[] = [];
  if (facit.readable !== ai.readable) out.push({ plate: -1, field: "readable", facit: facit.readable, ai: ai.readable });
  if (!facit.readable || !ai.readable) return out;
  if (facit.plates.length !== ai.plates.length) out.push({ plate: -1, field: "plate_count", facit: facit.plates.length, ai: ai.plates.length });
  const n = Math.min(facit.plates.length, ai.plates.length);
  for (let i = 0; i < n; i++) {
    const a = norm(facit.plates[i]!), b = norm(ai.plates[i]!);
    for (const k of Object.keys(a)) if (a[k] !== b[k]) out.push({ plate: i, field: k, facit: a[k], ai: b[k] });
  }
  return out;
}

export interface Probe { at: string; user: SignUser }
export type VerdictClass =
  | "ok"            // same answer
  | "asked"         // AI transcription makes the app ask for a new photo / say what is missing, facit gives an answer: safe but annoying
  | "false_green"   // facit says not allowed, app would say allowed  (DANGEROUS, must be 0)
  | "false_red"     // facit allowed, app says not allowed
  | "wrong_fee"     // paid/not paid differs
  | "wrong_time"    // same allowed/paid but the minutes differ
  | "status_mismatch"; // facit expects retake/missing, AI gives an answer (or a different status)

export interface VerdictResult { probe: Probe; cls: VerdictClass; facit: string; ai: string }

function parseAt(at: string) {
  const [y, m, d, h, min] = (at.match(/\d+/g) ?? []).map(Number) as [number, number, number, number, number];
  const date = { y, m, d };
  return { date, now: { weekday: weekdayOf(date) as Weekday, minute: h * 60 + min } satisfies LocalTime };
}

function answer(tr: SignTranscription, p: Probe) {
  const { date, now } = parseAt(p.at);
  const r = evaluateSign(tr, date, p.user);
  if (r.status !== "ok") return { status: r.status, allowed: null as boolean | null, paid: null as boolean | null, mins: null as number | null, text: r.status };
  const a = assess(r.rules, now, 7 * 24 * 60);
  return { status: "ok" as const, allowed: a.allowedNow, paid: a.paidNow, mins: a.minutesUntilDeadline ?? null,
    text: `${a.allowedNow ? "får stå" : "FÖRBJUDET"}${a.paidNow ? ", avgift" : ""}${a.minutesUntilDeadline != null ? `, ${a.minutesUntilDeadline} min` : ""}` };
}

export function verdict(facit: SignTranscription, ai: SignTranscription, p: Probe): VerdictResult {
  const f = answer(facit, p), a = answer(ai, p);
  const base = { probe: p, facit: f.text, ai: a.text };
  if (f.status !== "ok") return { ...base, cls: a.status === f.status ? "ok" : "status_mismatch" };
  if (a.status !== "ok") return { ...base, cls: "asked" };
  if (f.allowed === false && a.allowed === true) return { ...base, cls: "false_green" };
  if (f.allowed === true && a.allowed === false) return { ...base, cls: "false_red" };
  if (f.paid !== a.paid) return { ...base, cls: "wrong_fee" };
  if (f.mins !== a.mins) return { ...base, cls: "wrong_time" };
  return { ...base, cls: "ok" };
}

const CAR: SignUser = { vehicle: "personbil", permits: [] };
const LORRY: SignUser = { vehicle: "lastbil", permits: [] };
/** Default probe grid when a facit has no checks of its own: a week in Dec 2026 incl. nights, weekend, red day. */
export function defaultProbes(): Probe[] {
  const times = ["2026-12-07 03:00", "2026-12-07 10:00", "2026-12-08 15:30", "2026-12-09 20:00", "2026-12-10 12:00", "2026-12-11 03:00",
    "2026-12-11 17:00", "2026-12-12 12:00", "2026-12-13 12:00", "2026-12-13 23:00", "2026-12-23 12:00", "2026-12-24 12:00"];
  return times.flatMap((at) => [{ at, user: CAR }, { at, user: LORRY }]);
}

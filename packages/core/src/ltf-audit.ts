/**
 * Audit of a full ptillaten download: which records we can explain and which we cannot.
 * Used by the full-data test (committed 2026-12-11 snapshot), by scripts/audit-ltf.ts and by the
 * weekly GitHub Action that downloads fresh data from the city.
 */
import { interpret, lookupRate, normRate, type RecordKind } from "./ltf-interpret.ts";
import type { LtfCollection } from "./ltf.ts";

export interface LtfAudit {
  records: number;
  kinds: Record<RecordKind, number>;
  /** Reason -> number of records we could not explain. */
  unknownReasons: Record<string, number>;
  /** Rate texts (without the Boende part) that are not in our table. */
  unknownRateTexts: Record<string, number>;
  unknownShare: number;
}

export function auditLtf(fc: LtfCollection): LtfAudit {
  const kinds: Record<RecordKind, number> = { service: 0, ban: 0, purpose: 0, decision: 0, window: 0, plain: 0, unknown: 0 };
  const unknownReasons: Record<string, number> = {};
  const unknownRateTexts: Record<string, number> = {};
  for (const f of fc.features) {
    const i = interpret(f.properties);
    kinds[i.kind]++;
    if (i.kind === "unknown") unknownReasons[i.why] = (unknownReasons[i.why] ?? 0) + 1;
    const rate = String(f.properties.PARKING_RATE ?? "");
    if (!lookupRate(rate)) { const k = normRate(rate); unknownRateTexts[k] = (unknownRateTexts[k] ?? 0) + 1; }
  }
  return { records: fc.features.length, kinds, unknownReasons, unknownRateTexts, unknownShare: kinds.unknown / Math.max(1, fc.features.length) };
}

/** Reasons we have seen and accepted as "ask the user to read the sign" (2026-12-11 dataset). A new reason fails the audit. */
export const ACCEPTED_UNKNOWN_REASONS = new Set([
  "beslutstexten går inte att läsa maskinellt", "nytt beslut som inte är jämfört än", "ändamålsplats utan läsbar tid", "dagtyp utan tid", "okänd platstyp", "veckodag + tid med slut >= start", "servicetexten stämmer inte med tiderna",
  "tid utan veckodag eller dagtyp", "bara en av start/sluttid", "veckodag utan tid",
]);

/** Problems that must stop a release: empty list = the data is fully explained or safely flagged. */
export function auditProblems(a: LtfAudit): string[] {
  const out: string[] = [];
  for (const [t, n] of Object.entries(a.unknownRateTexts)) out.push(`Ny taxatext (${n} poster): "${t}". Lägg in den i RATES i ltf-interpret.ts efter kontroll.`);
  for (const [r, n] of Object.entries(a.unknownReasons)) if (!ACCEPTED_UNKNOWN_REASONS.has(r)) out.push(`Ny okänd fältkombination (${n} poster): ${r}.`);
  if (a.unknownShare > 0.02) out.push(`För många poster som vi inte kan tolka: ${(a.unknownShare * 100).toFixed(1)} % (gräns 2 %).`);
  return out;
}

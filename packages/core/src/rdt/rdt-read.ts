/**
 * Reader for RDT (Transportstyrelsen's road traffic regulation database) XML: SS 63 70 04/06/07, "RDT formatspecifikation XML".
 *
 * STATUS: the envelope (CR_ChangeTransaction > changes > CR_Add/CR_Modify/CR_Delete > FI_FeatureInstance, GM_Point/GM_Curve
 * geometry in SWEREF 99 TM) follows the public format specification. The element names INSIDE a regulation (Trafikregel, its
 * type and its values) are not in anything publicly reachable, so they are collected in RDT_TAGS below as best guesses from the
 * public BTR handbook. When the first real delivery arrives, only RDT_TAGS should need changing. Every regulation whose type,
 * vehicle, time or day we cannot read becomes "okand" (unknown): it never produces a rule, the street turns yellow.
 */
import { child, findAll, parseXml, textOf, type XNode } from "./xml.ts";
import { sweref99tmToWgs84 } from "./sweref.ts";

/** UNVERIFIED element-name guesses. Compared case-insensitively with "_" and spaces removed. */
export const RDT_TAGS = {
  regel: ["trafikregel"],
  typ: ["trafikregeltyp", "regeltyp", "typ"],
  fordon: ["fordon", "fordonsslag"],
  veckodag: ["veckodag", "dag"],
  dagtyp: ["dagtyp"],
  start: ["starttid", "fran", "från", "tidfran", "tidfrån"],
  slut: ["sluttid", "till", "tidtill"],
  maxTid: ["maxtid", "tidsgrans", "tidsgräns", "q"],
  avgift: ["avgift", "parkeringsavgift"],
  beteckning: ["beteckning", "foreskriftsbeteckning", "föreskriftsbeteckning"],
  giltigFran: ["ikrafttradande", "ikraftträdande", "giltigfran", "giltigfrån"],
  giltigTill: ["upphor", "upphör", "giltigtill"],
} as const;
const norm = (s: string) => s.toLowerCase().replace(/[_\s]/g, "");
const is = (name: string, keys: readonly string[]) => keys.includes(norm(name));

export type RdtKind = "forbud_stanna" | "forbud_parkera" | "tillat" | "avgift" | "laddplats" | "okand";
export interface RdtRegel {
  kind: RdtKind;
  /** null = all vehicles. */
  fordon: string | null;
  /** ISO weekdays, or null; dagtyp text, or null. */
  weekdays: number[] | null;
  dagtyp: string | null;
  /** minutes after midnight, or null = whole day. */
  start: number | null;
  end: number | null;
  maxMinutes: number | null;
  pricePerHourSek: number | null;
  /** Why it is "okand", or the text we could not read. */
  what?: string;
  raw: Record<string, string>;
}
export interface RdtForeskrift {
  uuid: string;
  beteckning: string | null;
  giltigFran: string | null;
  giltigTill: string | null;
  /** WGS84 [lng, lat] points of the geometry (line or point). */
  line: [number, number][];
  regler: RdtRegel[];
}
export interface RdtDelivery {
  added: RdtForeskrift[];
  modified: RdtForeskrift[];
  /** uuid of removed features. */
  deleted: string[];
}

const DAYS: Record<string, number> = { måndag: 1, mån: 1, tisdag: 2, tis: 2, onsdag: 3, ons: 3, torsdag: 4, tors: 4, fredag: 5, fre: 5, lördag: 6, lör: 6, söndag: 7, sön: 7 };

/** "07:00", "0700", "7.00", "7" -> minutes; null if unreadable. */
export function parseClock(s: string): number | null {
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2] ?? 0);
  return h <= 24 && mi < 60 ? h * 60 + mi : null;
}
function parseDays(s: string): number[] | null {
  const parts = s.toLowerCase().split(/[,;/ ]+|\boch\b/).filter(Boolean);
  const out: number[] = [];
  for (const p of parts) {
    const range = /^(\p{L}+)[-–](\p{L}+)$/u.exec(p);
    if (range && DAYS[range[1]!] && DAYS[range[2]!]) {
      for (let d = DAYS[range[1]!]!; ; d = (d % 7) + 1) { out.push(d); if (d === DAYS[range[2]!]) break; }
    } else if (DAYS[p]) out.push(DAYS[p]!);
    else return null;
  }
  return out.length ? [...new Set(out)] : null;
}

function leaves(n: XNode, out: Record<string, string> = {}): Record<string, string> {
  if (!n.children.length) { const t = n.text.trim(); if (t) out[n.name] = t; } else n.children.forEach((c) => leaves(c, out));
  return out;
}
const pick = (raw: Record<string, string>, keys: readonly string[]) => Object.entries(raw).find(([k]) => is(k, keys))?.[1];

function kindOf(typ: string): RdtKind | null {
  const t = typ.toLowerCase().replace(/[_-]/g, " ");
  if (/laddplats/.test(t)) return "laddplats";
  if (/förbud|forbud/.test(t) && /parker/.test(t) && !/stanna/.test(t)) return "forbud_parkera";
  if (/förbud|forbud/.test(t) && /stanna/.test(t)) return "forbud_stanna";
  if (/avgift|taxa/.test(t)) return "avgift";
  if (/tillåtelse|tillatelse|tillåten/.test(t)) return "tillat";
  return null;
}

export function readRegel(node: XNode): RdtRegel {
  const raw = leaves(node);
  const base: RdtRegel = { kind: "okand", fordon: null, weekdays: null, dagtyp: null, start: null, end: null, maxMinutes: null, pricePerHourSek: null, raw };
  const bad = (what: string): RdtRegel => ({ ...base, what });
  const typ = pick(raw, RDT_TAGS.typ) ?? node.attrs.typ ?? "";
  const kind = typ ? kindOf(typ) : null;
  if (!kind) return bad(typ ? `okänd regeltyp "${typ}"` : "regeltyp saknas");
  const out: RdtRegel = { ...base, kind };
  const fordon = pick(raw, RDT_TAGS.fordon);
  if (fordon && !/^(alla\s+)?fordon$/i.test(fordon)) out.fordon = fordon.toLowerCase();
  const wd = pick(raw, RDT_TAGS.veckodag);
  if (wd) { const d = parseDays(wd); if (!d) return bad(`okänd veckodag "${wd}"`); out.weekdays = d; }
  const dt = pick(raw, RDT_TAGS.dagtyp);
  if (dt) out.dagtyp = dt;
  const s = pick(raw, RDT_TAGS.start), e = pick(raw, RDT_TAGS.slut);
  if ((s === undefined) !== (e === undefined)) return bad("bara en av start/sluttid");
  if (s !== undefined && e !== undefined) {
    const a = parseClock(s), b = parseClock(e);
    if (a === null || b === null) return bad(`oläsbar tid "${s}–${e}"`);
    out.start = a; out.end = b;
  }
  const mx = pick(raw, RDT_TAGS.maxTid);
  if (mx !== undefined) {
    const m = /^(\d+(?:[.,]\d+)?)\s*(min|minuter|tim|timmar|h|dygn)?$/i.exec(mx);
    if (!m) return bad(`oläsbar maxtid "${mx}"`);
    const v = Number(m[1]!.replace(",", "."));
    const unit = (m[2] ?? "min").toLowerCase();
    out.maxMinutes = Math.round(v * (unit.startsWith("tim") || unit === "h" ? 60 : unit === "dygn" ? 1440 : 1));
  }
  const av = pick(raw, RDT_TAGS.avgift);
  if (av !== undefined) {
    const m = /^(\d+(?:[.,]\d+)?)\s*(?:kr)?\s*(?:\/\s*(tim|timme|h))?$/i.exec(av);
    if (!m) return bad(`avgift som vi inte kan läsa: "${av}"`);
    out.pricePerHourSek = Number(m[1]!.replace(",", "."));
  } else if (kind === "avgift") return bad("avgiftsregel utan belopp (taxa-id utan tabell)");
  return out;
}

function readCoords(f: XNode): [number, number][] {
  const nums = findAll(f, "coordinate").flatMap((c) => findAll(c, "Number").map((x) => Number(textOf(x))));
  const pts: [number, number][] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const e = nums[i]!, n = nums[i + 1]!;
    if (!Number.isFinite(e) || !Number.isFinite(n)) return [];
    pts.push(sweref99tmToWgs84(e, n));
  }
  return pts;
}

export function readFeature(f: XNode): RdtForeskrift {
  const regler = allNodes(f).filter((n) => is(n.name, RDT_TAGS.regel));
  const all = leaves(f);
  return {
    uuid: f.attrs.uuid ?? f.attrs.id ?? "",
    beteckning: pick(all, RDT_TAGS.beteckning) ?? null,
    giltigFran: pick(all, RDT_TAGS.giltigFran) ?? null,
    giltigTill: pick(all, RDT_TAGS.giltigTill) ?? null,
    line: readCoords(f),
    regler: regler.map(readRegel),
  };
}

/** Reads one RDT delivery (a CR_ChangeTransaction). Throws on malformed XML or a wrong root: a bad file must stop the import, not half-load. */
export function readRdtDelivery(xml: string): RdtDelivery {
  const root = parseXml(xml);
  if (root.name !== "CR_ChangeTransaction") throw new Error(`RDT: väntade CR_ChangeTransaction, fick ${root.name}`);
  const changes = child(root, "changes");
  const out: RdtDelivery = { added: [], modified: [], deleted: [] };
  for (const c of changes?.children ?? []) {
    const fi = findAll(c, "FI_FeatureInstance")[0];
    if (c.name === "CR_Delete") { const u = fi?.attrs.uuid ?? c.attrs.uuid; if (u) out.deleted.push(u); }
    else if (c.name === "CR_Add" && fi) out.added.push(readFeature(fi));
    else if (c.name === "CR_Modify" && fi) out.modified.push(readFeature(fi));
  }
  return out;
}
function allNodes(n: XNode): XNode[] { return [n, ...n.children.flatMap(allNodes)]; }

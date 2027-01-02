/**
 * Steg 3: jämför stadens data med beslutstexterna, dag för dag under ett år, och skriver tabellen
 * packages/core/src/ltf-decisions.ts med de beslut där datan inte räcker.
 *   npx tsx scripts/rdt/jamfor-beslut.ts ptillaten.json(.gz) beslut.json [--skriv]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { addDays, decisionRules, ltfInSeason, ltfRules, parseDecision, purposeName, spotKinds, UNREADABLE, weekdayOf, type CalDate, type LtfFeature, type Rule } from "../../packages/core/src/index.ts";
import { interpret, validOn } from "../../packages/core/src/ltf-interpret.ts";

const [dataFil, beslutFil] = process.argv.slice(2);
const raw = readFileSync(dataFil!);
const feats = (JSON.parse((dataFil!.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8")) as { features: LtfFeature[] }).features;
const beslut = JSON.parse(readFileSync(beslutFil!, "utf8")) as Record<string, { kod?: string; fel?: string }>;

const perBeslut = new Map<string, LtfFeature[]>();
for (const f of feats) {
  if (String(f.properties.VF_PLATS_TYP ?? "").startsWith("Reserverad")) continue;
  const id = String(f.properties.CITATION).split(" ")[1]!;
  // Without the citation the app's rules come from the data alone.
  const utan = { ...f, properties: { ...f.properties, CITATION: "" } };
  if (!perBeslut.has(id)) perBeslut.set(id, []);
  perBeslut.get(id)!.push(utan);
}

/** One date's forbidden time (merged) and time limits, from rules for the week starting that date. */
function dag(rules: Rule[], d: CalDate): { ban: [number, number][]; max: string } {
  const wd = weekdayOf(d), idag = rules.filter((r) => r.window.days.includes(wd));
  const ban: [number, number][] = [];
  for (const [s, e] of idag.filter((r) => r.kind === "no_parking" || r.kind === "service_day").map((r) => [r.window.start, r.window.end || 1440] as [number, number]).sort((a, b) => a[0] - b[0])) {
    const sista = ban.at(-1);
    if (sista && s <= sista[1]) sista[1] = Math.max(sista[1], e);
    else ban.push([s, e]);
  }
  const max = [...new Set(idag.flatMap((r) => (r.kind === "max_duration" ? [`${r.minutes}:${r.window.start}-${r.window.end}`] : [])))].sort().join(" ");
  return { ban, max };
}
const tackt = (a: [number, number][], b: [number, number][]) => a.every(([s, e]) => b.some(([x, y]) => x <= s && y >= e));

const START: CalDate = { y: 2026, m: 12, d: 14 };
const dagar = Array.from({ length: 53 }, (_, v) => addDays(START, v * 7));
const klass: Record<string, { n: number; ex: string[] }> = {};
const rakna = (typ: string, k: string, id: string) => { const q = (klass[`${typ} | ${k}`] ??= { n: 0, ex: [] }); q.n++; if (q.ex.length < 4) q.ex.push(id); };
const tabell: Record<string, string> = {};
let oklara = 0, ok = 0, lasta = 0, poster = 0;
for (const [id, fs] of [...perBeslut].sort(([a], [b]) => (a < b ? -1 : 1))) {
  const b = beslut[id];
  const typ = [...new Set(fs.map((f) => String(f.properties.VF_PLATS_TYP ?? "typ saknas")))].join("+");
  if (!b) { rakna(typ, "EJ HÄMTAT", id); continue; }
  if (!b.kod) { rakna(typ, `EJ LÄST: ${b.fel!.slice(0, 50)}`, id); if (fs.some((f) => spotKinds(f) === null && !purposeName(f.properties))) { tabell[id] = UNREADABLE; oklara++; } continue; }
  lasta++;
  const dec = parseDecision(b.kod);
  if (dec.bay) { tabell[id] = b.kod; rakna(typ, "ändamålsplats", id); continue; }
  if (fs.some((f) => purposeName(f.properties))) { tabell[id] = b.kod; rakna(typ, "KODEN SÄGER ÄNDAMÅLSPLATS, BESLUTET NEJ", id); continue; }
  const fel = new Set<string>();
  for (const v of dagar) {
    const ur = ltfRules({ street: "", zoneCode: null, rateText: "avgiftsfri", features: fs.filter((f) => ltfInSeason(f, addDays(v, 3)) || ltfInSeason(f, v)), unclear: false }, v);
    const sant = decisionRules(dec, v);
    for (let i = 0; i < 7; i++) {
      const d = addDays(v, i);
      if (!fs.some((f) => validOn(f.properties, d))) continue;
      const a = dag(ur, d), s = dag(sant, d);
      if (!tackt(s.ban, a.ban)) fel.add(dec.purpose.length ? "GRÖNT när beslutet säger nej (bara tillåtet vissa tider/förbud)" : "GRÖNT när beslutet säger nej (städtid)");
      if (!tackt(a.ban, s.ban)) fel.add("rött när beslutet säger ja");
      if (a.max !== s.max) fel.add(!a.max ? "tidsgräns saknas" : !s.max ? "tidsgräns som inte finns" : "annan tidsgräns");
    }
  }
  if (!fel.size) { ok++; rakna(typ, "stämmer", id); continue; }
  const gul = fs.every((f) => interpret(f.properties).kind === "unknown");
  tabell[id] = b.kod;
  poster += fs.length;
  for (const x of fel) rakna(typ, x + (gul ? " (var redan gul)" : ""), id);
}
console.log(`${perBeslut.size} beslut, ${lasta} lästa, ${ok} stämmer, ${Object.keys(tabell).length} i tabellen, varav ${oklara} olästa (gula)`);
for (const [k, v] of Object.entries(klass).sort(([a], [b]) => (a < b ? -1 : 1))) console.log(String(v.n).padStart(6), k, v.n < 400 && !k.endsWith("stämmer") ? v.ex.join(" ") : "");
if (process.argv.includes("--skriv")) {
  const rader = Object.entries(tabell).map(([k, v]) => `  "${k}": "${v}",`).join("\n");
  writeFileSync(new URL("../../packages/core/src/ltf-decisions.ts", import.meta.url), `/**
 * Skapad av scripts/rdt/jamfor-beslut.ts ur stadens egna beslutstexter. Ändra inte för hand.
 * Alla ändamålsplatser, och de vanliga parkeringsbeslut där stadens data utelämnar något.
 * READ_TO = senaste beslutet i den jämförda datan. Nyckel = beslutsnummer (CITATION utan "0180 "). Format: parseDecision i ltf-decision.ts.
 */
export const READ_TO = "${[...perBeslut.keys()].sort().at(-1)}";
export const DECISIONS: Record<string, string> = {
${rader}
};
`);
}

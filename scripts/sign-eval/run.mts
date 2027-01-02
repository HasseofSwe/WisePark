/**
 * Measures how well the AI reads signs: same prompt, schema and model as the read-sign function.
 *
 *   ANTHROPIC_API_KEY=... npx tsx scripts/sign-eval/run.mts --dir eval/synth [--runs 3] [--limit 20] [--model claude-sonnet-5-5] [--out eval/rapport]
 *
 * Every photo needs a facit next to it: `<id>__<variant>.jpg` (or `<id>.jpg`) with `<id>.facit.json`
 * = { transcription, checks? } (checks: [{ at, user }], else a default week grid).
 * Report: per photo and in total, field errors and verdict classes. FALSE GREEN must be 0.
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, basename } from "node:path";
import { SIGN_TRANSCRIPTION_SCHEMA, type SignTranscription } from "../../packages/core/src/sign-engine.ts";
import { defaultProbes, fieldDiffs, verdict, type Probe, type VerdictClass } from "./compare.ts";

const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const dir = arg("dir", "eval/synth")!, runs = Number(arg("runs", "3")), limit = Number(arg("limit", "100000"));
const model = arg("model", process.env.WISEPARK_AI_MODEL ?? "claude-sonnet-5-5")!, outDir = arg("out", "eval/rapport")!;
const key = process.env.ANTHROPIC_API_KEY;
if (!key) { console.error("ANTHROPIC_API_KEY saknas"); process.exit(1); }

// Use the production prompt verbatim: cut it out of the Edge Function so the two can never drift apart.
const src = readFileSync("supabase/functions/read-sign/index.ts", "utf8");
const SYSTEM = /const SYSTEM = `([\s\S]*?)`;\n/.exec(src)?.[1]?.replace(/\\`/g, "`");
if (!SYSTEM) throw new Error("Hittar inte SYSTEM-prompten i read-sign/index.ts");

async function read(imageB64: string, mediaType: string): Promise<{ tr: SignTranscription; tokensIn: number; tokensOut: number }> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key!, "anthropic-version": "2023-06-01", "anthropic-beta": "server-side-fallback-2026-07-01", "content-type": "application/json" },
    body: JSON.stringify({
      model, max_tokens: 16000, fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SIGN_TRANSCRIPTION_SCHEMA } },
      system: SYSTEM,
      messages: [{ role: "user", content: [
        { type: "image", source: { type: "base64", media_type: mediaType, data: imageB64 } },
        { type: "text", text: "Skriv av alla skyltar och tavlor på stolpen." },
      ] }],
    }),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
  const j = await res.json() as { content: { type: string; text?: string }[]; stop_reason: string; usage: { input_tokens: number; output_tokens: number } };
  if (j.stop_reason !== "end_turn") throw new Error(`stop_reason ${j.stop_reason}`);
  return { tr: JSON.parse(j.content.map((b) => b.text ?? "").join("")), tokensIn: j.usage.input_tokens, tokensOut: j.usage.output_tokens };
}

const images = readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort().slice(0, limit);
const totals: Record<VerdictClass, number> = { ok: 0, asked: 0, false_green: 0, false_red: 0, wrong_fee: 0, wrong_time: 0, status_mismatch: 0 };
const rows: unknown[] = [];
const bad: string[] = [];
let fieldErrs = 0, reads = 0, inconsistent = 0, tin = 0, tout = 0;

for (const img of images) {
  const id = basename(img).replace(/\.[^.]+$/, "").split("__")[0]!;
  const fp = join(dir, `${id}.facit.json`);
  if (!existsSync(fp)) { console.warn(`hoppar över ${img}: facit saknas`); continue; }
  const facit = JSON.parse(readFileSync(fp, "utf8")) as { transcription: SignTranscription; checks?: { at: string; user?: Probe["user"] }[] };
  const probes: Probe[] = facit.checks?.length
    ? facit.checks.map((c) => ({ at: c.at, user: c.user ?? { vehicle: "personbil", permits: [] } }))
    : defaultProbes();
  const mt = /png$/i.test(img) ? "image/png" : /webp$/i.test(img) ? "image/webp" : "image/jpeg";
  const b64 = readFileSync(join(dir, img)).toString("base64");
  const perRun: string[] = [];
  for (let r = 0; r < runs; r++) {
    try {
      const { tr, tokensIn, tokensOut } = await read(b64, mt);
      reads++; tin += tokensIn; tout += tokensOut;
      const diffs = fieldDiffs(facit.transcription, tr);
      fieldErrs += diffs.length ? 1 : 0;
      const vs = probes.map((p) => verdict(facit.transcription, tr, p));
      for (const v of vs) totals[v.cls]++;
      const worst = vs.filter((v) => v.cls !== "ok");
      perRun.push(JSON.stringify(tr.plates.map((p) => [p.type, p.times, p.vehicles, p.fee, p.max_minutes, p.text_kind, p.arrow])));
      rows.push({ img, run: r, diffs, verdicts: worst });
      if (vs.some((v) => v.cls === "false_green")) bad.push(`FALSKT JA  ${img} (körning ${r + 1}): ${vs.filter((v) => v.cls === "false_green").slice(0, 2).map((v) => `${v.probe.at} ${v.probe.user.vehicle}: facit "${v.facit}", AI "${v.ai}"`).join(" | ")}`);
      else if (diffs.length) bad.push(`fältfel    ${img} (körning ${r + 1}): ${diffs.slice(0, 3).map((d) => `plåt ${d.plate} ${d.field}: ${JSON.stringify(d.facit)} → ${JSON.stringify(d.ai)}`).join("; ")}`);
    } catch (e) {
      rows.push({ img, run: r, error: String(e) });
      bad.push(`API-fel    ${img}: ${e}`);
    }
  }
  if (new Set(perRun).size > 1) inconsistent++;
  console.log(`${img}: ${perRun.length}/${runs} körningar`);
}

const n = Object.values(totals).reduce((a, b) => a + b, 0);
const pct = (x: number) => (n ? ((100 * x) / n).toFixed(2) : "0") + " %";
const cost = (tin * 3 + tout * 15) / 1e6; // USD, rough Sonnet price; adjust
const report = `# Skyltläsning: träffsäkerhet (${new Date().toISOString().slice(0, 16)}, ${model})
Bilder: ${images.length}, körningar: ${reads}, kontrollpunkter: ${n}
- FALSKA JA (appen säger ok, facit förbjudet): **${totals.false_green}**
- Rätt svar: ${totals.ok} (${pct(totals.ok)})
- Bad om ny bild / sa vad som saknas (säkert men tråkigt): ${totals.asked} (${pct(totals.asked)})
- Falskt nej: ${totals.false_red}, fel avgift: ${totals.wrong_fee}, fel minuter: ${totals.wrong_time}, fel status: ${totals.status_mismatch}
- Körningar med minst ett fältfel: ${fieldErrs}/${reads}. Bilder där tre körningar gav olika avskrift: ${inconsistent}
- Tokens in/ut: ${tin}/${tout} (ungefär ${cost.toFixed(2)} USD)

## Fel
${bad.join("\n") || "inga"}
`;
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "rapport.md"), report);
writeFileSync(join(outDir, "detaljer.json"), JSON.stringify(rows, null, 1));
console.log("\n" + report);
process.exit(totals.false_green ? 2 : 0);

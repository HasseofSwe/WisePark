/**
 * Draws sign posts from the test bank's transcriptions so the AI reader can be measured on them
 * (facit = the transcription, exact by construction). A synthetic set: good for plate combinations,
 * times, text and fees; NOT a replacement for real photos (glare, angles, dirt, symbols).
 *
 *   npx tsx scripts/sign-eval/render.mts eval/synth
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { CASES } from "../../packages/core/test/sign-bank/cases.ts";
import type { Plate } from "../../packages/core/src/sign-engine.ts";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const VEH: Record<string, string> = { lastbil: "🚚", buss: "🚌", motorcykel: "🏍️", moped: "🛵", husbil: "🚐", personbil: "🚗", taxi: "TAXI", laddande_elbil: "🔌🚗", rorelsehindrad: "♿", lastplats: "LASTPLATS", okand: "?" };

function main(p: Plate): string {
  const ring = (inner: string) => `<div class="round">${inner}</div>`;
  switch (p.type) {
    case "parkering": return `<div class="psign">P</div>`;
    case "parkeringsforbud": return ring(`<div class="slash"></div>`);
    case "stoppforbud": return ring(`<div class="slash"></div><div class="slash2"></div>`);
    case "forbud_udda_datum": return ring(`<div class="slash"></div>`) + `<div class="tavla white">Udda datum</div>`;
    case "forbud_jamna_datum": return ring(`<div class="slash"></div>`) + `<div class="tavla white">Jämna datum</div>`;
    default: return `<div class="tavla blue">${esc(p.text)}</div>`;
  }
}
function plateHtml(p: Plate): string {
  if (p.type !== "tillaggstavla" && p.type !== "betalinfo" && p.type !== "annat") return main(p);
  const yellow = p.ban_symbol !== "none";
  const lines: string[] = [];
  if (p.vehicles.length) lines.push(`${p.vehicles_except ? "Gäller ej " : ""}${p.vehicles.map((v) => VEH[v] ?? v).join(" ")}`);
  lines.push(esc(p.text));
  const cls = p.type === "betalinfo" ? "blue" : yellow ? "yellow" : "white";
  return `<div class="tavla ${cls}">${yellow ? (p.ban_symbol === "stoppforbud" ? "⊗ " : "🚫 ") : ""}${lines.join("<br>")}</div>`;
}
const css = `body{margin:0;background:#8fa3b3;font-family:Arial,Helvetica,sans-serif}
.scene{width:900px;height:1200px;position:relative;overflow:hidden;background:linear-gradient(#b9cbd8,#7d8f8a)}
.pole{position:absolute;left:50%;top:0;bottom:0;width:22px;margin-left:-11px;background:#777}
.post{position:absolute;left:50%;top:80px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px}
.psign{width:170px;height:170px;background:#0b4ea2;border:6px solid #fff;outline:4px solid #0b4ea2;border-radius:14px;color:#fff;font:900 130px/170px Arial;text-align:center}
.round{width:170px;height:170px;border-radius:50%;background:#0b4ea2;border:18px solid #d8262f;box-sizing:border-box;position:relative}
.slash{position:absolute;left:50%;top:50%;width:120px;height:18px;background:#d8262f;transform:translate(-50%,-50%) rotate(-45deg)}
.slash2{position:absolute;left:50%;top:50%;width:120px;height:18px;background:#d8262f;transform:translate(-50%,-50%) rotate(45deg)}
.tavla{min-width:190px;max-width:260px;padding:10px 14px;border-radius:6px;text-align:center;font:700 26px/30px Arial;border:3px solid #111;box-sizing:border-box}
.tavla.white{background:#fff;color:#111}.tavla.blue{background:#0b4ea2;color:#fff;border-color:#fff}.tavla.yellow{background:#ffd21f;color:#111}`;

const VARIANTS = [
  { name: "rak", style: "" },
  { name: "vinkel", style: "transform:perspective(900px) rotateY(24deg) rotateZ(-3deg);filter:brightness(.95)" },
  { name: "skymning", style: "filter:brightness(.55) contrast(1.15) blur(.6px)" },
];

const out = process.argv[2] ?? "eval/synth";
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 1200 } });
let n = 0;
for (const c of CASES) {
  if (!c.transcription.readable || c.retake) continue;
  for (const v of VARIANTS) {
    const html = `<style>${css}</style><div class="scene"><div class="pole"></div><div class="post" style="${v.style}">${c.transcription.plates.map(plateHtml).join("")}</div></div>`;
    await page.setContent(html);
    await page.screenshot({ path: join(out, `${c.id}__${v.name}.jpg`), type: "jpeg", quality: 85 });
    n++;
  }
  writeFileSync(join(out, `${c.id}.facit.json`), JSON.stringify({ id: c.id, transcription: c.transcription, checks: c.checks }, null, 1));
}
await browser.close();
console.log(`${n} bilder i ${out}`);

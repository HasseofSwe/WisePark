/**
 * Äkta kartbilder: laddar den riktiga kartan utan att mocka kartleverantören och kräver att
 * kartbilderna faktiskt kommer (HTTP 200, bildtyp, inga fel). Sparar skärmbild att titta på.
 * Körs i CI (internet). Användning: node e2e/map-live.js /tmp/webout /tmp/map-live
 */
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const WEB = path.resolve(process.argv[2] || "/tmp/webout"), OUT = process.argv[3] || "/tmp/map-live";
fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((req, res) => {
  let f = path.join(WEB, decodeURIComponent(req.url.split("?")[0]).replace(/^\/app/, ""));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(WEB, "index.html");
  res.setHeader("content-type", { ".js": "text/javascript", ".html": "text/html", ".ttf": "font/ttf" }[path.extname(f)] || "application/octet-stream");
  fs.createReadStream(f).pipe(res);
}).listen(8830);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 59.31779, longitude: 18.05723, accuracy: 8 }, permissions: ["geolocation"], locale: "sv-SE" });
  await ctx.addInitScript(() => localStorage.setItem("wp.state.v1", JSON.stringify({ lang: "sv", onboarded: true, cars: [{ plate: "ABC123", vehicle: "personbil" }], selectedPlate: "ABC123", theme: "light" })));
  const pg = await ctx.newPage();
  const tiles = [];
  pg.on("response", (r) => { const u = r.url(); if (/\.(png|jpg|jpeg|webp|pbf)(\?|$)/.test(u) && !u.startsWith("http://localhost")) tiles.push({ u, s: r.status(), t: r.headers()["content-type"] || "" }); });
  await pg.goto("http://localhost:8830/app/");
  await pg.waitForTimeout(12000);
  await pg.screenshot({ path: OUT + "/karta.png" });
  const frame = pg.frames().find((f) => f !== pg.mainFrame());
  const broken = frame ? await frame.evaluate(() => [...document.querySelectorAll("img.leaflet-tile")].filter((i) => !(i.complete && i.naturalWidth > 0)).length) : -1;
  const shown = frame ? await frame.evaluate(() => document.querySelectorAll("img.leaflet-tile").length) : 0;
  const problems = [];
  if (!tiles.length) problems.push("inga kartbilder begärdes");
  for (const t of tiles) if (t.s !== 200 || !/image\//.test(t.t)) problems.push(`kartbild ${t.u} gav HTTP ${t.s} ${t.t}`);
  if (shown < 4) problems.push(`bara ${shown} kartrutor visas`);
  if (broken > 0) problems.push(`${broken} trasiga kartrutor`);
  console.log(`kartbilder: ${tiles.length} hämtade, ${shown} rutor, ${broken} trasiga`);
  console.log("källor:", [...new Set(tiles.map((t) => new URL(t.u).host))].join(", "));
  problems.forEach((p) => console.log("FEL", p));
  await b.close(); srv.close();
  process.exit(problems.length ? 1 : 0);
})();

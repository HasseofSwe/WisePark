/**
 * Kartans zoomknappar får aldrig döljas: sökfält, sökförslag, tangentbord, övre fältet, bilknapp,
 * kamerarunda och bottenpanelen får inte ligga över + / −. Testas på flera skärmstorlekar och lägen.
 *   node e2e/map-overlap.js /tmp/webout        (efter expo export -p web)
 * Knappens fyra hörn + mitt måste träffa kartan (iframe) och ligga inom skärmen.
 */
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const WEB = path.resolve(process.argv[2] || "/tmp/webout");
const FX = path.resolve(__dirname, "../../packages/core/test/fixtures");
const PORT = Number(process.env.PORT || 8821);
const srv = http.createServer((req, res) => {
  let f = path.join(WEB, decodeURIComponent(req.url.split("?")[0]).replace(/^\/app/, ""));
  if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(WEB, "index.html");
  res.setHeader("content-type", { ".js": "text/javascript", ".html": "text/html", ".ttf": "font/ttf" }[path.extname(f)] || "application/octet-stream");
  fs.createReadStream(f).pipe(res);
}).listen(PORT);
const now = Date.now();
const BASE = { lang: "sv", onboarded: true, cars: [{ plate: "ABC123", vehicle: "personbil" }], selectedPlate: "ABC123", theme: "light" };
const ACTIVE = { sessionId: "s1", status: "active", paid: false, startedAt: now - 45 * 60000, deadlineAt: now + 135 * 60000, deadlineReason: null, reminderIds: [], reminders: [], endAt: null, street: "Torkel Knutssonsgatan 24", zoneCode: "Taxa 3", paidRules: [], parkedAt: { lat: 59.31779, lng: 18.05723 }, watchSince: now, departed: false };
const SIZES = [[320, 568], [360, 640], [390, 844], [412, 915], [768, 1024], [390, 400]]; // sista = tangentbord uppe
const feat = (n, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [18.05 + i * 0.002, 59.31] }, properties: { name: n, street: n, housenumber: String(i + 1), city: "Stockholm", countrycode: "SE", osm_key: "place", osm_value: "house" } });
const problems = [];

async function zoomWorks(pg, label) {
  const z = () => pg.evaluate(() => document.querySelector("iframe").contentWindow.m.getZoom());
  const z0 = await z();
  await pg.getByLabel("Zooma in").click(); await pg.waitForTimeout(400);
  const z1 = await z();
  await pg.getByLabel("Zooma ut").click(); await pg.waitForTimeout(400);
  const z2 = await z();
  if (!(z1 > z0 && z2 < z1)) problems.push(`${label}: zoomknapparna ändrar inte kartans zoom (${z0} → ${z1} → ${z2})`);
}

async function check(pg, label, searching, noZoom) {
  const over = await pg.evaluate(() => [...document.querySelectorAll('[role="button"],input')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.right > innerWidth + 1 || r.left < -1); }).map((e) => (e.getAttribute('aria-label') || e.innerText || e.placeholder || e.tagName).toString().slice(0, 30)));
  over.forEach((n) => problems.push(`${label}: "${n}" sticker utanför skärmens kant`));
  const card = await pg.evaluate(() => { const t = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.startsWith('Senaste notisen')); if (!t) return null; let c = t; while (c.parentElement && !(getComputedStyle(c).borderTopWidth === '2px')) c = c.parentElement; const z = document.querySelector('[aria-label="Zooma in"]'); const a = c.getBoundingClientRect(); const zr = z && z.getBoundingClientRect(); return { bottom: a.bottom, zoomTop: zr ? zr.top : null, zoomLeft: zr ? zr.left : null, right: a.right }; });
  if (card && card.zoomTop !== null && card.bottom > card.zoomTop - 4) problems.push(`${label}: notiskortet (slutar ${Math.round(card.bottom)}) överlappar zoomknapparna (börjar ${Math.round(card.zoomTop)})`);
  const r = await pg.evaluate(() => {
    const out = {};
    for (const [k, name] of [["+", "Zooma in"], ["−", "Zooma ut"]]) {
      const el = [...document.querySelectorAll('[aria-label]')].find((e) => e.getAttribute("aria-label") === name);
      if (!el) { out[k] = "saknas"; continue; }
      const r = el.getBoundingClientRect();
      const pts = [[r.left + 9, r.top + 9], [r.right - 9, r.top + 9], [r.left + 9, r.bottom - 9], [r.right - 9, r.bottom - 9], [r.left + r.width / 2, r.top + r.height / 2]];
      let why = null;
      for (const [x, y] of pts) {
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) { why = `utanför skärmen (${Math.round(x)},${Math.round(y)} av ${innerWidth}x${innerHeight})`; break; }
        const t = document.elementFromPoint(x, y);
        if (!t || !el.contains(t)) { why = `skyms av "${(t?.getAttribute("aria-label") || t?.innerText || t?.tagName || "").toString().slice(0, 40).replace(/\s+/g, " ")}"`; break; }
      }
      out[k] = why || "ok";
    }
    return out;
  });
  for (const k of noZoom ? [] : ["+", "−"]) {
    if (searching) { if (r[k] !== "saknas") problems.push(`${label}: knapp ${k} ska vara dold medan sökning pågår men finns (${r[k]})`); }
    else if (r[k] !== "ok") problems.push(`${label}: knapp ${k} ${r[k]}`);
  }
}

(async () => {
  const browser = await chromium.launch();
  for (const [w, h] of SIZES) {
    for (const mode of ["start", "sökförslag", "pågående", "notis"]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, geolocation: { latitude: 59.31779, longitude: 18.05723, accuracy: 8 }, permissions: ["geolocation"], locale: "sv-SE", timezoneId: "Europe/Stockholm" });
      await ctx.route(/^https?:\/\/(?!localhost)/, (r) => {
        const u = r.request().url();
        if (u.includes("photon")) return r.fulfill({ body: JSON.stringify({ type: "FeatureCollection", features: ["Hornsgatan", "Hornsgatan Södra", "Hornstull", "Hornsbergs strand", "Hornsberg"].map(feat) }), contentType: "application/json" });
        if (u.includes("ptillaten")) return r.fulfill({ path: FX + "/ltf-ptillaten-sodermalm.json", contentType: "application/json" });
        if (u.includes("overpass")) return r.fulfill({ path: FX + "/osm-kungsholmsgatan.json", contentType: "application/json" });
        if (/\.(png|jpg)$/.test(u)) return r.fulfill({ status: 404, body: "" });
        return r.fulfill({ body: "{}", contentType: "application/json" });
      });
      const st = mode === "pågående" ? { ...BASE, active: ACTIVE } : BASE;
      if (mode === "notis") await ctx.addInitScript(() => { window.__notis = true; });
      await ctx.addInitScript((s) => { if (!sessionStorage.getItem("x")) { localStorage.clear(); localStorage.setItem("wp.state.v1", JSON.stringify(s)); if (window.__notis) localStorage.setItem("wp.lastNotif", JSON.stringify({ title: "Flytta bilen snart", body: "Du måste flytta bilen före 08:00 på grund av städning.", at: Date.now() - 600000 })); sessionStorage.setItem("x", "1"); } }, st);
      const pg = await ctx.newPage();
      await pg.goto(`http://localhost:${PORT}/app/`);
      await pg.waitForTimeout(3500);
      const label = `${w}x${h} ${mode}`;
      try {
        if (mode === "sökförslag") {
          await pg.getByText("Fel plats? Välj själv").first().click({ timeout: 3000 }).catch(() => {});
          const inp = pg.getByPlaceholder(/.+/).first();
          await inp.click(); await inp.fill("Horn"); await pg.waitForTimeout(1500);
          if (!(await pg.getByText("Hornstull").count())) problems.push(`${label}: sökförslag visades inte (testet ogiltigt)`);
        }
        if (process.env.SHOTS) await pg.screenshot({ path: `${process.env.SHOTS}/${label.replace(/ /g, "_")}.png` });
        if (mode === "notis" && (await pg.getByText("Flytta bilen snart").count())) problems.push(`${label}: "Senaste notisen" ska inte visas på kartan (Hassan 2026-12-24)`);
        if (mode === "start") await zoomWorks(pg, label);
        // Slimmad app: med pågående parkering visas platskortet i stället för kartan, så inga zoomknappar.
        if (mode === "pågående" && !(await pg.getByText("Bilen står här").count())) problems.push(`${label}: platskortet "Bilen står här" visades inte`);
        await check(pg, label, mode === "sökförslag", mode === "pågående");
      } catch (e) { problems.push(`${label}: ${e.message.split("\n")[0]}`); }
      await ctx.close();
    }
  }
  await browser.close(); srv.close();
  console.log(problems.length ? problems.map((p) => "FEL " + p).join("\n") : "Zoomknapparna är fria i alla lägen och storlekar.");
  process.exit(problems.length ? 1 : 0);
})();

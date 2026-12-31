/**
 * Test: "Tillbaka till min plats" ska alltid gå till den fysiska GPS-positionen, aldrig till en vald adress.
 *   node e2e/refresh-physical.js /tmp/webout
 */
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const WEB = path.resolve(process.argv[2] || "/tmp/webout");
const FX = path.resolve(__dirname, "../../packages/core/test/fixtures");
const PORT = Number(process.env.PORT || 8851);
const srv = http.createServer((req, res) => { let f = path.join(WEB, decodeURIComponent(req.url.split("?")[0]).replace(/^\/app/, "")); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(WEB, "index.html"); res.setHeader("content-type", { ".js": "text/javascript", ".html": "text/html", ".ttf": "font/ttf" }[path.extname(f)] || "application/octet-stream"); fs.createReadStream(f).pipe(res); }).listen(PORT);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 59.3157, longitude: 18.0343, accuracy: 6 }, permissions: ["geolocation"], locale: "sv-SE", timezoneId: "Europe/Stockholm" });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => {
    const u = r.request().url();
    if (u.includes("ptillaten")) return r.fulfill({ path: FX + "/ltf-ptillaten-sodermalm.json", contentType: "application/json" });
    if (u.includes("overpass")) return r.fulfill({ path: FX + "/osm-kungsholmsgatan.json", contentType: "application/json" });
    if (u.includes("photon")) return r.fulfill({ body: JSON.stringify({ features: [{ geometry: { coordinates: [18.0572, 59.3178] }, properties: { street: "Torkel Knutssonsgatan", housenumber: "24", city: "Stockholm", countrycode: "SE" } }] }), contentType: "application/json" });
    if (/\.(png|jpg)$/.test(u)) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ body: "{}", contentType: "application/json" });
  });
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem("s")) { sessionStorage.setItem("s", "1"); localStorage.setItem("wp.state.v1", JSON.stringify({ lang: "sv", onboarded: true, cars: [{ plate: "ABC123", vehicle: "personbil" }], selectedPlate: "ABC123", places: [], theme: "light" })); }
  });
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto(`http://localhost:${PORT}/app/`); await pg.waitForTimeout(3000);
  const ctr = () => pg.evaluate(() => { const c = document.querySelector("iframe").contentWindow.m.getCenter(); return [c.lat, c.lng]; });
  const dist = (a, b) => Math.hypot((a[0] - b[0]) * 111000, (a[1] - b[1]) * 111000 * 0.5);
  const phys = [59.3157, 18.0343];
  await pg.getByText("Fel plats? Välj själv").first().click().catch(() => {});
  await pg.getByPlaceholder("Sök adress", { exact: false }).first().fill("Torkel Knutssonsgatan 24");
  await pg.getByText("Torkel Knutssonsgatan 24").first().click({ timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(3000);
  const problems = [];
  const moved = await ctr();
  if (dist(moved, phys) < 500) problems.push("testet ogiltigt: kartan flyttades inte till den valda adressen " + moved);
  // Användaren drar kartan och trycker på refresh innan pausen på 0,7 s gått.
  await pg.evaluate(() => document.querySelector("iframe").contentWindow.m.setView([59.34, 18.06], 16, { animate: false }));
  await pg.waitForTimeout(250);
  await ctx.setGeolocation({ latitude: phys[0], longitude: phys[1], accuracy: 6 });
  await pg.getByLabel("Tillbaka till min plats").first().click({ timeout: 5000 }).catch(async () => { await pg.getByText("Tillbaka till min plats").first().click(); });
  await pg.waitForTimeout(5000);
  const after = await ctr();
  if (dist(after, phys) > 60) problems.push("kartan gick inte till den fysiska platsen: " + after + " (" + Math.round(dist(after, phys)) + " m bort)");
  console.log(problems.length ? "PROBLEM:\n" + problems.join("\n") : "OK: refresh går till fysisk plats", errs.length ? errs : "");
  await b.close(); srv.close(); process.exit(problems.length ? 1 : 0);
})();

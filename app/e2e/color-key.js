/**
 * (Slimmad app: testet kontrollerar att prickarna inte finns, om inte EXPO_PUBLIC_EXTRAS=1.)
 * Test: förklaringsrutan vid färgprickarna (grön/gul/röd) ligger överst och syns hel.
 *   node e2e/color-key.js /tmp/webout
 * Trycker på varje prick, ljust och mörkt läge, och kontrollerar att rutan (a) är det översta
 * lagret i alla hörn och mitten, (b) ryms på skärmen, (c) inte klipper sin text.
 */
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const WEB = path.resolve(process.argv[2] || "/tmp/webout");
const FX = path.resolve(__dirname, "../../packages/core/test/fixtures");
const PORT = Number(process.env.PORT || 8860);
const srv = http.createServer((req, res) => { let f = path.join(WEB, decodeURIComponent(req.url.split("?")[0]).replace(/^\/app/, "")); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(WEB, "index.html"); res.setHeader("content-type", { ".js": "text/javascript", ".html": "text/html", ".ttf": "font/ttf" }[path.extname(f)] || "application/octet-stream"); fs.createReadStream(f).pipe(res); }).listen(PORT);
(async () => {
  const b = await chromium.launch();
  const problems = [];
  for (const theme of ["light", "dark"]) for (const size of [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 320, height: 568 }]) {
    const label = `${theme} ${size.width}x${size.height}`;
    const ctx = await b.newContext({ viewport: size, geolocation: { latitude: 59.31779, longitude: 18.05723, accuracy: 8 }, permissions: ["geolocation"], locale: "sv-SE", timezoneId: "Europe/Stockholm" });
    await ctx.route(/^https?:\/\/(?!localhost)/, (r) => {
      const u = r.request().url();
      if (u.includes("ptillaten")) return r.fulfill({ path: FX + "/ltf-ptillaten-sodermalm.json", contentType: "application/json" });
      if (u.includes("overpass")) return r.fulfill({ path: FX + "/osm-kungsholmsgatan.json", contentType: "application/json" });
      if (/\.(png|jpg)$/.test(u)) return r.fulfill({ status: 404, body: "" });
      return r.fulfill({ body: "{}", contentType: "application/json" });
    });
    await ctx.addInitScript((th) => { if (!sessionStorage.getItem("s")) { sessionStorage.setItem("s", "1"); localStorage.setItem("wp.state.v1", JSON.stringify({ lang: "sv", onboarded: true, cars: [{ plate: "ABC123", vehicle: "personbil" }], selectedPlate: "ABC123", places: [], theme: th })); } }, theme);
    const pg = await ctx.newPage();
    await pg.goto(`http://localhost:${PORT}/app/`); await pg.waitForTimeout(6000);
    for (const name of ["Grön", "Gul", "Röd"]) {
      const dot = pg.locator(`[aria-label^="${name}:"]`).first();
      // Slimmad version (1.0): inga färgprickar på kartan. Med EXPO_PUBLIC_EXTRAS=1 byggd app testas rutan som förr.
      if (process.env.EXPO_PUBLIC_EXTRAS !== "1") { if (await dot.count()) problems.push(`${label}: pricken ${name} ska inte visas i slimmad version`); continue; }
      if (!(await dot.count())) { problems.push(`${label}: pricken ${name} finns inte (testet ogiltigt)`); continue; }
      await dot.click(); await pg.waitForTimeout(300);
      const want = (await dot.getAttribute("aria-label")).split(": ").slice(1).join(": ");
      const r = await pg.evaluate((want) => {
        // rutans text: det minsta element vars text är förklaringen (inte pricken själv)
        const el = [...document.querySelectorAll("div,span")].filter((e) => e.textContent === want && !e.closest("[aria-label]"))[0]?.closest("div[style*='position: absolute']") || [...document.querySelectorAll("div")].filter((e) => e.textContent === want && !e.closest("[aria-label]")).pop();
        if (!el) return { missing: true };
        const bb = el.getBoundingClientRect();
        const pts = [[bb.left + 4, bb.top + 4], [bb.right - 4, bb.top + 4], [bb.left + 4, bb.bottom - 4], [bb.right - 4, bb.bottom - 4], [bb.left + bb.width / 2, bb.top + bb.height / 2]];
        const covered = pts.filter(([x, y]) => { const t = document.elementFromPoint(x, y); return !t || !el.contains(t); }).length; window.__cov = pts.map(([x,y])=>{const t=document.elementFromPoint(x,y);return t && !el.contains(t) ? (t.textContent||t.className).slice(0,40)+" @"+Math.round(x)+","+Math.round(y) : null}).filter(Boolean);
        return { covered, cov: window.__cov, inView: bb.left >= 0 && bb.top >= 0 && bb.right <= innerWidth && bb.bottom <= innerHeight, clipped: el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1, h: Math.round(bb.height) };
      }, want);
      if (r.missing) problems.push(`${label} ${name}: förklaringen visades inte`);
      else {
        if (r.covered) problems.push(`${label} ${name}: förklaringen täcks av något annat på ${r.covered} av 5 punkter: ${r.cov}`);
        if (!r.inView) problems.push(`${label} ${name}: förklaringen ligger delvis utanför skärmen`);
        if (r.clipped) problems.push(`${label} ${name}: texten klipps`);
      }
      await dot.click(); await pg.waitForTimeout(200); // stäng
    }
    await ctx.close();
  }
  console.log(problems.length ? "PROBLEM:\n" + problems.join("\n") : "OK: färgförklaringen ligger överst och syns hel");
  await b.close(); srv.close(); process.exit(problems.length ? 1 : 0);
})();

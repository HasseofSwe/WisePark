/** Betalflöde (avgiftsplats): Betala i din parkeringsapp → välj app → öppnas → Min parkering visar stoppknapp. Kör med AT=2026-12-16T10:00:00+01:00.
 * Gammalt flödestest: öppna → Jag har parkerat → Bevaka och påminn mig → Min parkering → Hitta bilen/Avsluta, plus Fota skylt-fliken. */
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const WEB = path.resolve(process.argv[2] || "/tmp/webout"), OUT = process.argv[3] || "/tmp/flow";
const FX = path.resolve(__dirname, "../../packages/core/test/fixtures");
fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((req, res) => {
  let f = path.join(WEB, decodeURIComponent(req.url.split("?")[0]).replace(/^\/app/, ""));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(WEB, "index.html");
  res.setHeader("content-type", { ".js": "text/javascript", ".html": "text/html", ".ttf": "font/ttf" }[path.extname(f)] || "application/octet-stream");
  fs.createReadStream(f).pipe(res);
}).listen(8821);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 59.31779, longitude: 18.05723, accuracy: 8 }, permissions: ["geolocation"], locale: "sv-SE", timezoneId: "Europe/Stockholm" });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => {
    const u = r.request().url();
    if (u.includes("ptillaten")) return r.fulfill({ path: FX + "/ltf-ptillaten-sodermalm.json", contentType: "application/json" });
    if (u.includes("overpass")) return r.fulfill({ path: FX + "/osm-kungsholmsgatan.json", contentType: "application/json" });
    if (/\.(png|jpg)$/.test(u)) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ body: "{}", contentType: "application/json" });
  });
  await ctx.addInitScript(() => { if (!localStorage.getItem("seeded")) { localStorage.setItem("seeded", "1"); } });
  if (process.env.AT) await ctx.clock.install({ time: new Date(process.env.AT) }); await ctx.clock.resume?.();
  await ctx.addInitScript(() => { window.__left = 0; window.open = () => { window.__left++; return null; }; });
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
  const fail = (m) => { console.log("FEL:", m); process.exitCode = 1; };
  await pg.goto("http://localhost:8821/app/"); await pg.waitForTimeout(3000);
  const tap = (t) => pg.getByText(t, { exact: false }).first().click();
  const seen = async (t) => (await pg.getByText(t, { exact: false }).count()) > 0;
  await tap("Kom igång"); await pg.waitForTimeout(800);
  await pg.getByRole("textbox").first().fill("ABC123"); await tap("Fortsätt"); await pg.waitForTimeout(800); await tap("Fortsätt"); await pg.waitForTimeout(800); await tap("Senare"); await pg.waitForTimeout(1500);
  await tap("Jag har parkerat");
  await pg.getByText("Betala i").first().waitFor({ timeout: 40000 }).catch(() => fail("ingen betalknapp på avgiftsplats"));
  await pg.screenshot({ path: `${OUT}/p1-svar.png` });
  if (await seen("Betala i din parkeringsapp")) {
    await tap("Betala i din parkeringsapp"); await pg.waitForTimeout(800);
    if (!(await seen("Vilken parkeringsapp"))) fail("väljaren öppnades inte");
    await pg.screenshot({ path: `${OUT}/p2-valjare.png` });
    await tap("Parkster"); await pg.waitForTimeout(1000);
  }
  if (!(await seen("Betala i Parkster"))) fail("knappen heter inte Betala i Parkster");
  await tap("Betala i Parkster"); await pg.waitForTimeout(2500);
  await pg.screenshot({ path: `${OUT}/p3-aktiv.png` });
  if (!(await seen("Öppna Parkster och stoppa"))) fail("ingen stoppknapp i Min parkering");
  const left = await pg.evaluate(() => window.__left);
  if (!left) fail("Parkster öppnades inte (window.open/länk)"); else console.log("öppnade app, antal:", left);
  await tap("Karta"); await pg.waitForTimeout(1500);
  await pg.getByLabel("Profil och inställningar").first().click(); await pg.waitForTimeout(1000);
  if (!(await seen("Parkeringsapp"))) fail("Konto saknar raden Parkeringsapp");
  console.log(errs.length ? "FEL sidfel: " + errs[0] : "Inga sidfel");
  await b.close(); srv.close();
})();

/**
 * Repslagargatan (Hassan 2027-01-02): vid lastplatsen ska appen säga nej måndag kl. 10, och gult när beslutet är okänt.
 *   node e2e/lastplats.js /tmp/webout     (SHOTS=<mapp> sparar bilder)
 */
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const WEB = path.resolve(process.argv[2] || "/tmp/webout"), PORT = Number(process.env.PORT || 8831);
const DATA = fs.readFileSync(path.resolve(__dirname, "../../packages/core/test/fixtures/ltf-repslagargatan.json"), "utf8");
const srv = http.createServer((req, res) => {
  let f = path.join(WEB, decodeURIComponent(req.url.split("?")[0]).replace(/^\/app/, ""));
  if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(WEB, "index.html");
  res.setHeader("content-type", { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json" }[path.extname(f)] || "application/octet-stream");
  fs.createReadStream(f).pipe(res);
}).listen(PORT);
let fel = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FEL  ") + m); if (!c) fel++; };
async function kolla(b, namn, tid, data, krav, lang = "sv") {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, geolocation: { latitude: 59.318241, longitude: 18.069957, accuracy: 8 }, permissions: ["geolocation"], locale: "sv-SE", timezoneId: "Europe/Stockholm" });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => {
    const u = r.request().url();
    if (u.includes("ptillaten")) return r.fulfill({ body: data, contentType: "application/json" });
    if (u.includes("openparking")) return r.fulfill({ body: '{"type":"FeatureCollection","features":[]}', contentType: "application/json" });
    if (/\.(png|jpg)$/.test(u)) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ body: "{}", contentType: "application/json" });
  });
  await ctx.addInitScript((l) => localStorage.setItem("wp.state.v1", JSON.stringify({ lang: l, onboarded: true, cars: [{ plate: "ABC123", vehicle: "personbil" }], selectedPlate: "ABC123" })), lang);
  // The position must carry the faked time, or the app rejects it as old.
  await ctx.addInitScript(() => {
    const pos = () => ({ coords: { latitude: 59.318241, longitude: 18.069957, accuracy: 8, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() });
    navigator.geolocation.getCurrentPosition = (cb) => setTimeout(() => cb(pos()), 50);
    navigator.geolocation.watchPosition = (cb) => setInterval(() => cb(pos()), 500);
    navigator.geolocation.clearWatch = (id) => clearInterval(id);
  });
  const p = await ctx.newPage(), sidfel = [];
  p.on("pageerror", (e) => sidfel.push(e.message));
  await p.clock.install({ time: new Date(tid) });
  await p.goto(`http://localhost:${PORT}/app/`);
  await p.waitForTimeout(2500);
  await p.getByText(lang === "sv" ? "Parkering redan startad" : /already started/i).first().click({ timeout: 8000 });
  await p.waitForTimeout(2500); if (process.env.DEBUG) console.log(await p.innerText("body"));
  await p.getByTestId("verdict-row").click({ timeout: 8000 });
  await p.waitForTimeout(1500);
  const text = await p.innerText("body");
  for (const [re, ja] of krav) ok(re.test(text) === ja, `${namn}: ${ja ? "visar" : "visar inte"} ${re}`);
  if (process.env.DEBUG) console.log(text);
  ok(!sidfel.length, `${namn}: inga sidfel ${sidfel[0] ?? ""}`);
  if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, namn.replace(/\W+/g, "-") + ".png") });
  await ctx.close();
}
(async () => {
  const b = await chromium.launch();
  const okand = DATA.replace(/0180 2026-03387/g, "0180 2099-00001");
  await kolla(b, "måndag 10", "2027-01-11T10:00:00+01:00", DATA, [[/Du får inte stå här nu/, true], [/Lastplats/, true]]);
  await kolla(b, "måndag 20", "2027-01-11T20:00:00+01:00", DATA, [[/Du får stå här/, true], [/Du får inte stå/, false], [/Flytta senast: 07:00 imorgon|Flytta senast: imorgon 07:00/, true]]);
  await kolla(b, "okänt beslut måndag 20", "2027-01-11T20:00:00+01:00", okand, [[/Vi behöver kontrollera skylten/, true], [/Du får stå här/, false]]);
  await kolla(b, "engelska", "2027-01-11T10:00:00+01:00", DATA, [[/You may not park here now/, true], [/Loading bay/, true]], "en");
  await b.close(); srv.close();
  process.exit(fel ? 1 : 0);
})();

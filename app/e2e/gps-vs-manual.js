/**
 * Test: ett sent GPS-svar får inte skriva över en adress som användaren redan valt.
 *   node e2e/gps-vs-manual.js /tmp/webout
 * GPS:n fördröjs 7 s och pekar på en annan gata än den valda adressen.
 */
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const WEB = path.resolve(process.argv[2] || "/tmp/webout");
const FX = path.resolve(__dirname, "../../packages/core/test/fixtures");
const PORT = Number(process.env.PORT || 8850);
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
    // Sen GPS, långt från den valda adressen (Hornstull).
    const pos = { coords: { latitude: 59.3157, longitude: 18.0343, accuracy: 6, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() + 7000 };
    const late = (cb) => setTimeout(() => cb({ ...pos, timestamp: Date.now() }), 7000);
    navigator.geolocation.getCurrentPosition = (ok) => late(ok);
    navigator.geolocation.watchPosition = (ok) => { late(ok); return 1; };
    navigator.geolocation.clearWatch = () => {};
  });
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto(`http://localhost:${PORT}/app/`); await pg.waitForTimeout(1500);
  await pg.getByText("Fel plats? Välj själv").first().click().catch(() => {});
  await pg.getByPlaceholder("Sök adress", { exact: false }).first().fill("Torkel Knutssonsgatan 24");
  await pg.getByText("Torkel Knutssonsgatan 24").first().waitFor({ timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(2500);
  const grab = async () => (await pg.innerText("body")).replace(/\s+/g, " ");
  const before = await grab();
  await pg.waitForTimeout(11000); // GPS-svaret kommer och regelhämtningen för det blir klar
  await pg.getByText("Dra upp för detaljer").first().click().catch(() => {});
  await pg.waitForTimeout(800);
  const after = await grab();
  const line = (after.match(/Du är vid[^.]*|Du står[^·]*/) || [after.slice(0, 200)])[0];
  const has = (t) => /Torkel Knutssonsgatan/.test(t);
  const problems = [];
  if (!has(before)) problems.push("testet ogiltigt: vald adress syntes inte före GPS-svaret");
  if (!has(line) && !has(after.split("Dra upp")[0] ?? "")) problems.push("GPS-svaret skrev över den valda adressen: " + line);
  // Slim app: the panel is never pulled up, the chosen place shows as "✓ adress · Ändra" above the button.
  if (!/Vald plats|✓ Torkel/.test(after)) problems.push("chippen Vald plats försvann (GPS-svaret tog över): " + after.slice(0, 200));
  if (/Hornstull|Hornsgatan/.test(after) && !/Torkel/.test(after)) problems.push("panelen visar GPS-platsen");
  console.log(problems.length ? "PROBLEM:\n" + problems.join("\n") : "OK: vald adress ligger kvar efter sent GPS-svar", errs.length ? errs : "");
  await b.close(); srv.close(); process.exit(problems.length ? 1 : 0);
})();

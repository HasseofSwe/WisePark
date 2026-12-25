/**
 * Hitta närmaste parkering: hela flödet i webbversionen (knapp, sökning, lista, detalj, längre bort,
 * garage, nätfel, utanför täckning). Kör efter expo export till /tmp/webout:
 *   node e2e/nearby.js /tmp/webout
 * Stadens data kommer från testfixturen (Södermalm), garagen från ett litet svar.
 */
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const WEB = process.argv[2] || "/tmp/webout", FX = path.resolve(__dirname, "../../packages/core/test/fixtures");
const PORT = 8814;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]).replace(/^\/app/, "");
  let f = path.join(WEB, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(WEB, "index.html");
  res.setHeader("content-type", { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".png": "image/png", ".ttf": "font/ttf" }[path.extname(f)] || "application/octet-stream");
  fs.createReadStream(f).pipe(res);
}).listen(PORT);
const GARAGE = [{ Namn: "Testgaraget", Adress: "Torkel Knutssonsgatan 1", AdressLatitud: 59.3183, AdressLongitud: 18.0575, AntalBesokPlatser: 40, Besokstaxa: "20 kr/tim", Zonkod: "1234", Typ: "Garage" }];
let fails = 0;
const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name, full) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: !!full }); };
const ok = (c, m) => { console.log((c ? "ok   " : "FEL  ") + m); if (!c) fails++; };

async function session(browser, opts, fn) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: opts.lat ?? 59.31779, longitude: opts.lng ?? 18.05723, accuracy: 8 }, permissions: ["geolocation"], locale: "sv-SE", timezoneId: "Europe/Stockholm" });
  const seen = { garage: 0, wide: 0, opened: 0 };
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => {
    const u = r.request().url();
    if (u.includes("ptillaten")) {
      if (opts.netDown) return r.abort();
      if (u.includes("radius=1030")) seen.wide++;
      if (opts.reservedOnly) { const j = JSON.parse(fs.readFileSync(FX + "/ltf-ptillaten-sodermalm.json", "utf8")); j.features.forEach((f) => { f.properties.VF_PLATS_TYP = "Reserverad p-plats lastbil"; f.properties.VEHICLE = "fordon"; }); return r.fulfill({ body: JSON.stringify(j), contentType: "application/json" }); }
      return r.fulfill(opts.emptyCity ? { body: '{"type":"FeatureCollection","features":[]}', contentType: "application/json" } : { path: FX + "/ltf-ptillaten-sodermalm.json", contentType: "application/json" });
    }
    if (u.includes("servicedagar")) return opts.noService ? r.abort() : r.fulfill({ body: '{"type":"FeatureCollection","features":[]}', contentType: "application/json" });
    if (u.includes("stockholmparkering")) { seen.garage++; return opts.noGarage ? r.abort() : r.fulfill({ body: JSON.stringify(GARAGE), contentType: "application/json" }); }
    if (u.includes("openparking")) return r.fulfill({ body: '{"type":"FeatureCollection","features":[]}', contentType: "application/json" });
    if (u.includes("overpass")) return r.fulfill({ path: FX + "/osm-kungsholmsgatan.json", contentType: "application/json" });
    if (/\.(png|jpg)$/.test(u)) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ body: "{}", contentType: "application/json" });
  });
  await ctx.addInitScript((car) => {
    if (!sessionStorage.getItem("s")) { localStorage.clear(); localStorage.setItem("wp.state.v1", JSON.stringify({ lang: "sv", onboarded: true, cars: [car], selectedPlate: car.plate })); sessionStorage.setItem("s", "1"); }
    window.__opened = [];
    window.open = (u) => { window.__opened.push(u); return null; };
  }, opts.car || { plate: "ABC123", vehicle: "personbil" });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto(`http://localhost:${PORT}/app/`);
  await pg.waitForTimeout(2500);
  await fn(pg, seen);
  ok(errs.length === 0, `inga sidfel (${errs.slice(0, 2).join(" | ")})`);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  await session(b, {}, async (p, seen) => {
    await shot(p, "1-karta");
    await p.getByRole("button", { name: "Hitta närmaste parkering" }).click();
    await p.getByText("Platser där din bil får stå").waitFor({ timeout: 15000 });
    await p.waitForTimeout(800);
    await shot(p, "2-lista");
    await p.screenshot({ path: "/tmp/near-list.png", fullPage: true });
    const body = await p.innerText("body");
    ok(/Inom 500 m, närmast först/.test(body), "listan säger 500 m och närmast först");
    ok(/min till fots|min$/m.test(body) || /\d+ m/.test(body), "avstånd visas");
    ok(/Kolla alltid skylten/.test(body), "ärlig not om regler, inte lediga platser");
    ok(/Städdata saknas|städskyltar/i.test(body) === false, "städdata fanns: ingen städvarning");
    ok(seen.garage >= 1, "garagedata hämtades");
    ok(/Testgaraget/.test(body), "garaget visas i listan");
    await p.getByText("Testgaraget").first().click();
    await p.getByText("Besökstaxa: 20 kr/tim").first().waitFor({ timeout: 5000 });
    const gd = await p.innerText("body");
    await shot(p, "4-garage");
    ok(/Zonkod: 1234/.test(gd) && /40 besöksplatser/.test(gd), "garagedetalj med zonkod och platser");
    ok(/Vi vet inte om det finns lediga platser/.test(gd), "garaget lovar inga lediga platser");
    await p.getByRole("button", { name: "Visa vägen" }).click();
    ok((await p.evaluate(() => window.__opened.length)) >= 1, "Visa vägen öppnar kartappen");
    await p.getByText("Tillbaka till listan").click();
    await p.getByText("Platser där din bil får stå").waitFor({ timeout: 5000 });
    // en gatuplats
    const rows = p.getByRole("button", { name: /^\d+\. / });
    const n = await rows.count();
    ok(n >= 2, `flera träffar (${n})`);
    for (let i = 0; i < n; i++) {
      const label = await rows.nth(i).getAttribute("aria-label");
      if (/Testgaraget/.test(label)) continue;
      await rows.nth(i).click();
      await p.getByRole("button", { name: "Parkera här" }).or(p.getByText("Tillbaka till listan")).first().waitFor({ timeout: 5000 });
      const d = await p.innerText("body");
      ok(/Du får|Vi behöver|Osäker|inte stå|Städdata/i.test(d), `gatudetalj ${i + 1} har ett tydligt svar`);
      await shot(p, "3-gata");
      await p.getByText("Tillbaka till listan").click();
      break;
    }
    await p.getByRole("button", { name: "Leta längre bort (1 km)" }).click();
    await p.getByText("Inom 1 km, närmast först").waitFor({ timeout: 15000 });
    await p.waitForTimeout(800);
    await shot(p, "5-1km");
    ok(seen.wide >= 1, "1 km-sökning gjordes");
    await p.getByRole("button", { name: "Tillbaka" }).first().click();
    await p.waitForTimeout(500);
    ok(await p.getByRole("button", { name: "Jag har parkerat" }).first().isVisible(), "tillbaka till kartan");
  });

  await session(b, { noService: true, noGarage: true }, async (p) => {
    await p.getByRole("button", { name: "Hitta närmaste parkering" }).click();
    await p.getByText("Platser där din bil får stå").waitFor({ timeout: 15000 });
    const body = await p.innerText("body");
    ok(/Garagedata kunde inte hämtas/.test(body), "garagefel förklaras, listan finns kvar");
    const rows = p.getByRole("button", { name: /^\d+\. / });
    await rows.first().click();
    await p.waitForTimeout(400);
    const d = await p.innerText("body");
    ok(/Städdata saknas just nu|städskyltar/i.test(d) || /Du får inte stå/.test(d), "utan städdata: aldrig ett rent grönt svar");
    await shot(p, "6-stad-saknas");
  });

  await session(b, { netDown: true }, async (p) => {
    await p.getByRole("button", { name: "Hitta närmaste parkering" }).click();
    await p.getByText("Kunde inte hämta reglerna just nu.").waitFor({ timeout: 25000 });
    await shot(p, "7-natfel");
    ok(true, "nätfel visas med Försök igen");
    ok(await p.getByRole("button", { name: "Försök igen" }).isVisible(), "knappen Försök igen finns");
  });

  await session(b, { emptyCity: true, noGarage: true, lat: 59.4439, lng: 18.0687 }, async (p) => {
    await p.getByRole("button", { name: "Hitta närmaste parkering" }).click();
    await p.getByText("Vi har inga regler här än").waitFor({ timeout: 15000 });
    ok(true, "utanför täckning: Vi har inga regler här än");
    ok(await p.getByRole("button", { name: "Fota skylt" }).first().isVisible(), "utanför täckning: Fota skylt");
    await shot(p, "8-utanfor");
  });

  await session(b, { reservedOnly: true, noGarage: true }, async (p) => {
    await p.getByRole("button", { name: "Hitta närmaste parkering" }).click();
    await p.getByText("Inget hittat inom 500 m").waitFor({ timeout: 15000 });
    ok(await p.getByRole("button", { name: "Leta längre bort (1 km)" }).isVisible(), "inget hittat: erbjuder 1 km");
    await shot(p, "9-inget");
  });

  await b.close();
  srv.close();
  console.log(fails ? `${fails} fel` : "allt ok");
  process.exit(fails ? 1 : 0);
})();

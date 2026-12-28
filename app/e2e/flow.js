/** Flödestest: öppna → Starta parkering → Bevaka och påminn mig → Min parkering → Hitta bilen/Avsluta, plus Fota skylt-fliken. */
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
}).listen(8820);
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
  const pg = await ctx.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto("http://localhost:8820/app/"); await pg.waitForTimeout(3000);
  const step = async (name, fn) => { await fn(); await pg.waitForTimeout(1500); await pg.screenshot({ path: `${OUT}/${name}.png` }); console.log("OK", name, "|", (await pg.innerText("body")).replace(/\s+/g, " ").slice(0, 140)); };
  const tap = (t) => pg.getByText(t, { exact: false }).first().click();
  await step("1-valkommen", async () => {});
  await step("2-avstigning", () => tap("Kom igång"));
  await step("3-behorighet", () => tap("Fortsätt"));
  await step("4-bil", () => tap("Inte nu"));
  await step("5-appval", () => tap("Gör det senare"));
  await step("5a-klar", () => pg.getByRole("button", { name: "EasyPark" }).click());
  await step("5b-oppna-kartan", () => tap("Öppna kartan"));
  await step("6-karta", async () => {});
  await step("6b-sok", async () => { await pg.getByText("Fel plats? Välj själv").first().click().catch(() => {}); await pg.getByPlaceholder("Sök adress", { exact: false }).first().fill("Kungsholmsgatan"); });
  await step("7-starta-parkering", () => tap("Starta parkering"));
  await step("7b-bil-fragas-forst", async () => { await pg.getByRole("textbox").first().fill("ABC123"); await tap("Spara och fortsätt"); });
  await pg.getByText("Bevaka och påminn mig").or(pg.getByText("Till kartan")).first().waitFor({ timeout: 30000 }).catch(() => {}); await pg.screenshot({ path: `${OUT}/8-svar.png` }); console.log("svar:", (await pg.innerText("body")).replace(/\s+/g, " ").slice(0, 200));
  console.log((await pg.getByText("Kolla även förbudsskyltar").count()) ? "förbudsvarning syns" : "FEL: ingen förbudsvarning i svaret");
  if (await pg.getByText("Bevaka och påminn mig").count()) {
    await step("8b-parkeringstid", () => tap("1 tim"));
    await step("9-bevakning", () => tap("Bevaka och påminn mig"));
  }
  await step("9b-min-parkering", async () => {});
  const left = await pg.getByText("kvar", { exact: false }).count(); console.log(left ? "nedräkning syns" : "FEL: ingen nedräkning");
  await step("10-forlang", () => tap("Förläng parkering"));
  await step("10b-plus30", () => tap("+ 30 min"));
  await step("10d-avslutad", () => tap("Redan avslutad"));
  await step("10e-ingen-parkering", () => tap("Min parkering"));
  await step("11-kontrollera", () => pg.getByRole("tab", { name: "Kontrollera" }).click());
  await step("11b-mina-platser", () => pg.getByRole("tab", { name: "Mina platser" }).click());
  await step("11c-ny-plats", () => tap("Lägg till plats"));
  await step("11d-tillbaka", () => pg.getByRole("tab", { name: "Mina platser" }).click());
  await step("12-karta", () => tap("Karta"));
  await step("13-profil", () => pg.getByLabel("Profil och inställningar").first().click());
  await step("14-profil-utloggat", async () => {});
  console.log(errs.length ? "FEL: " + errs[0] : "Inga sidfel");
  await b.close(); srv.close();
})();

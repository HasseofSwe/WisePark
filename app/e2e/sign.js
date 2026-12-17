/**
 * Skyltfoto-test: Fota skylt → välj bild → AI-svar (mockat) → rätt skärm för varje utfall.
 * Kräver en webbexport MED Supabase-adress (annars säger appen "inte konfigurerad"):
 *   cd app && EXPO_PUBLIC_SUPABASE_URL=http://sb.test EXPO_PUBLIC_SUPABASE_ANON_KEY=anon EXPO_OFFLINE=1 npx expo export -p web --output-dir /tmp/webout-sb
 *   node e2e/sign.js /tmp/webout-sb
 * Supabase och AI-funktionen är mockade; stadens data kommer från testfixturen.
 */
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");

const WEB = path.resolve(process.argv[2] || "/tmp/webout-sb");
const FX = path.resolve(__dirname, "../../packages/core/test/fixtures");
const PORT = 8840;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const srv = http.createServer((req, res) => {
  let f = path.join(WEB, decodeURIComponent(req.url.split("?")[0]).replace(/^\/app/, ""));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(WEB, "index.html");
  res.setHeader("content-type", { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".png": "image/png", ".ttf": "font/ttf" }[path.extname(f)] || "application/octet-stream");
  fs.createReadStream(f).pipe(res);
}).listen(PORT);

const READING = (over) => ({ readable: true, problem: null, plates: ["P 2 tim 8-18"], rules: [{ kind: "max_duration", days: ["weekday"], start: "08", end: "18", price_per_hour: null, max_minutes: 120, only_for: [], text: "2 tim" }], notes: [], spot_for: [], car_allowed: "yes", ...over });
const CASES = [
  { name: "läsbar skylt", reply: { status: 200, body: { reading: READING(), cached: false, left: 9 } }, expect: ["Läst av AI"], not: ["Försök igen"] },
  { name: "oläsbar skylt", reply: { status: 200, body: { reading: READING({ readable: false, problem: "Bilden är suddig.", rules: [], plates: [] }), cached: false, left: 9 } }, expect: ["Bilden är suddig"], buttons: ["Ta ny bild"] },
  { name: "serverfel", reply: { status: 500, body: { error: "ai_failed", message: "boom" } }, expect: ["Försök igen"] },
  { name: "månadstak", reply: { status: 429, body: { error: "quota" } }, expect: [], not: ["Försök igen"] },
];

(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const fail = (c, m) => { bad++; console.log(`FEL [${c}] ${m}`); };
  for (const c of CASES) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 59.31779, longitude: 18.05723, accuracy: 8 }, permissions: ["geolocation"], locale: "sv-SE", timezoneId: "Europe/Stockholm" });
    await ctx.route(/^https?:\/\/(?!localhost)/, (r) => {
      const u = r.request().url();
      if (u.includes("ptillaten")) return r.fulfill({ path: FX + "/ltf-ptillaten-sodermalm.json", contentType: "application/json" });
      if (u.includes("overpass")) return r.fulfill({ path: FX + "/osm-kungsholmsgatan.json", contentType: "application/json" });
      if (u.includes("/auth/v1/signup")) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ access_token: "a.b.c", token_type: "bearer", expires_in: 3600, refresh_token: "r", user: { id: "11111111-1111-4111-8111-111111111111", aud: "authenticated", is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: "2026-12-17T00:00:00Z" } }) });
      if (u.includes("/functions/v1/read-sign")) return r.fulfill({ status: c.reply.status, contentType: "application/json", body: JSON.stringify(c.reply.body) });
      if (/\.(png|jpg)$/.test(u)) return r.fulfill({ status: 404, body: "" });
      return r.fulfill({ body: "{}", contentType: "application/json" });
    });
    await ctx.addInitScript(() => { localStorage.setItem("wp.state.v1", JSON.stringify({ lang: "sv", onboarded: true, cars: [{ plate: "ABC123", vehicle: "personbil" }], selectedPlate: "ABC123", places: [], theme: "light" })); });
    const pg = await ctx.newPage();
    const errs = [];
    pg.on("pageerror", (e) => errs.push(e.message));
    await pg.goto(`http://localhost:${PORT}/app/`);
    await pg.waitForTimeout(2500);
    await pg.getByRole("tab", { name: "Fota skylt" }).click();
    await pg.waitForTimeout(600);
    const [chooser] = await Promise.all([pg.waitForEvent("filechooser", { timeout: 8000 }).catch(() => null), pg.getByText("Välj bild från galleriet").first().click().catch(() => {})]);
    if (!chooser) { fail(c.name, "ingen filväljare öppnades"); await ctx.close(); continue; }
    await chooser.setFiles({ name: "skylt.png", mimeType: "image/png", buffer: PNG });
    await pg.waitForTimeout(4000);
    const text = await pg.evaluate(() => document.body.innerText);
    await pg.screenshot({ path: `/tmp/sign-${CASES.indexOf(c)}.png` });
    for (const e of c.expect) if (!text.includes(e)) fail(c.name, `saknar "${e}". Skärmen: ${text.replace(/\s+/g, " ").slice(0, 200)}`);
    for (const n of c.not || []) if (text.includes(n)) fail(c.name, `visar "${n}" fast det inte ska`);
    if (/^\s*$/.test(text)) fail(c.name, "tom skärm");
    if (errs.length) fail(c.name, "sidfel: " + errs[0]);
    console.log(`${c.name}: ${text.replace(/\s+/g, " ").slice(0, 160)}`);
    await ctx.close();
  }
  await b.close(); srv.close();
  console.log(bad ? `${bad} fel` : "Inga fel");
  process.exit(bad ? 1 : 0);
})();

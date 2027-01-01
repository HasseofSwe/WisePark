/**
 * Klicktest: trycker på varje knapp på varje sida i webbversionen av appen och
 * larmar om en knapp kraschar appen eller inte gör någonting.
 *
 *   cd app && EXPO_OFFLINE=1 EXPO_OFFLINE=1 npx expo export -p web --output-dir /tmp/webout
 *   node e2e/clickthrough.js /tmp/webout
 *   STATE="pågående parkering" PORT=8801 node e2e/clickthrough.js /tmp/webout   (ett läge, går att köra parallellt)
 *
 * Nätet stängs av: stadens data (LTF) och OpenStreetMap kommer från testfixturer,
 * allt annat (Supabase, AI) svarar tomt. Kör före varje merge.
 */
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");

const WEB = path.resolve(process.argv[2] || "/tmp/webout");
const FX = path.resolve(__dirname, "../../packages/core/test/fixtures");
const MAX_DEPTH = Number(process.env.DEPTH || 2);
const PORT = Number(process.env.PORT || 8799);

const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]).replace(/^\/app/, "");
  let f = path.join(WEB, p);
  if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(WEB, "index.html");
  res.setHeader("content-type", { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json" }[path.extname(f)] || "application/octet-stream");
  fs.createReadStream(f).pipe(res);
}).listen(PORT);

const now = Date.now();
const ACTIVE = { sessionId: "s1", status: "active", paid: false, startedAt: now - 45 * 60000, deadlineAt: now + 135 * 60000, deadlineReason: null, reminderIds: ["r1"], reminders: [{ at: now + 120 * 60000, title: "x", body: "x", kind: "move" }], endAt: null, street: "Torkel Knutssonsgatan 24", zoneCode: "Taxa 3", paidRules: [{ kind: "paid", zoneCode: "Taxa 3", pricePerHourSek: 20, window: { days: [1,2,3,4,5], start: 420, end: 1140 } }], parkedAt: { lat: 59.31779, lng: 18.05723 }, watchSince: now, departed: false };
const BASE = { lang: "sv", onboarded: true, cars: [{ plate: "ABC123", vehicle: "personbil" }], selectedPlate: "ABC123", places: [{ id: "p1", name: "Hemma", lat: 59.3179, lng: 18.0572, address: "Torkel Knutssonsgatan 24" }], theme: "light" };
const STATES = {
  "utan parkering": { ...BASE },
  "pågående parkering": { ...BASE, active: ACTIVE },
  "vald parkeringstid": { ...BASE, active: { ...ACTIVE, endAt: now + 60 * 60000, deadlineAt: now + 180 * 60000, reminders: [{ at: now + 45 * 60000, title: "x", body: "x", kind: "end" }] } },
  "parkering med regler": { ...BASE, operatorId: "easypark", active: { ...ACTIVE, ruleLines: ["Avgift mån–fre 07–19", "Städning fre 00–06"], ruleWarn: "city" } },
  "parkering utan regler": { ...BASE, active: { ...ACTIVE, deadlineAt: null, ruleLines: [], ruleWarn: "none" } },
  "bil lämnad (notis)": { ...BASE, lastExit: { lat: 59.31779, lng: 18.05723, at: now - 120000, street: "Krukmakargatan 12", zoneCode: null } },
  "P-skiva (max-tid)": { ...BASE, active: { ...ACTIVE, deadlineReason: "Max 2 tim", deadlineAt: now + 75 * 60000 } },
  "avslutad vid avkörning": { ...BASE, endedNotice: { street: "Kungsholmsgatan 21", at: now - 60000 } },
  "bil lämnad, parkering kvar":{...BASE,active:{...ACTIVE,departed:true,ruleLines:["Avgift mån–fre 07–19"],ruleWarn:"city"}},
  "ingen bil": { ...BASE, cars: [], selectedPlate: null },
};
/** Buttons whose job is to leave the app or need the phone (camera, other apps): an attempt counts as working. */
const SKIP = [/^Ta bort|Radera|Logga ut|Ta bort allt/i];
/** Buttons that may legitimately show the same screen again with test data (map already centred, same answer on re-check). */
const SAME_OK = [/^Annan app/, /^(Kopiera adress|Adressen är kopierad|Öppna parkeringsapp|Öppna [A-Za-z]+)$/, /^Zooma (in|ut)$/, /^Tillbaka till min plats$/, /^EasyPark$/, /^Visa var jag är$/, /^Kolla igen$/, /^Sök$/, /^Spara$/, /^Skicka testnotis$/, /^Spara och fortsätt$/]; // sista två: andra trycket ger samma meddelande (testnotis skickad, "fyll i regnummer")

async function open(browser, state) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 59.31779, longitude: 18.05723, accuracy: 8 }, permissions: ["geolocation"], locale: "sv-SE", timezoneId: "Europe/Stockholm" });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => {
    const u = r.request().url();
    if (u.includes("ptillaten")) return r.fulfill({ path: FX + "/ltf-ptillaten-sodermalm.json", contentType: "application/json" });
    if (u.includes("openparking")) return r.fulfill({ body: '{"type":"FeatureCollection","features":[]}', contentType: "application/json" });
    if (u.includes("stockholmparkering")) return r.fulfill({ body: JSON.stringify([{ Namn: "Testgaraget", Adress: "Torkel Knutssonsgatan 1", AdressLatitud: 59.3183, AdressLongitud: 18.0575, AntalBesokPlatser: 40, Besokstaxa: "20 kr/tim", Zonkod: "1234", Typ: "Garage" }]), contentType: "application/json" });
    if (u.includes("overpass")) return r.fulfill({ path: FX + "/osm-kungsholmsgatan.json", contentType: "application/json" });
    if (/\.(png|jpg)$/.test(u)) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ body: "{}", contentType: "application/json" });
  });
  await ctx.addInitScript((s) => {
    if (!sessionStorage.getItem("seeded")) { localStorage.clear(); localStorage.setItem("wp.state.v1", JSON.stringify(s)); sessionStorage.setItem("seeded", "1"); }
    window.__left = 0;
    window.open = () => { window.__left++; return null; };
    window.alert = window.confirm = () => true;
  }, state);
  const pg = await ctx.newPage();
  const errs = [];
  pg.on("pageerror", (e) => errs.push(e.message));
  pg.on("filechooser", () => pg.evaluate(() => window.__left++));
  await pg.goto(`http://localhost:${PORT}/app/` + (/notis/.test(process.env.STATE || "") ? "#notis" : ""));
  await pg.waitForTimeout(2500);
  return { ctx, pg, errs };
}

/** Visible, enabled buttons/tabs on the page right now. */
async function controls(pg) {
  return pg.evaluate(() => {
    const out = [];
    const seen = {};
    for (const el of document.querySelectorAll('[role="button"],[role="tab"],[role="switch"],[role="menuitem"],button,[role="link"]')) {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight * 3) continue;
      if (el.getAttribute("aria-disabled") === "true" || el.disabled) continue;
      // Already chosen tab/option: tapping it again is allowed to do nothing.
      if (el.getAttribute("aria-selected") === "true" || el.getAttribute("aria-checked") === "true") continue;
      const name = (el.getAttribute("aria-label") || el.innerText || "").trim().replace(/\s+/g, " ").slice(0, 80);
      if (!name) continue;
      const k = name;
      seen[k] = (seen[k] || 0) + 1;
      out.push({ name, nth: seen[k] - 1 });
    }
    return out;
  });
}

async function snap(pg) {
  const txt = await pg.evaluate(() => document.body.innerText);
  const img = await pg.screenshot();
  return txt + "|" + crypto.createHash("md5").update(img).digest("hex");
}

async function clickByName(pg, c) {
  await pg.evaluate(({ name, nth }) => {
    const all = [...document.querySelectorAll('[role="button"],[role="tab"],[role="switch"],[role="menuitem"],button,[role="link"]')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width >= 4 && r.height >= 4 && (el.getAttribute("aria-label") || el.innerText || "").trim().replace(/\s+/g, " ").slice(0, 80) === name;
    });
    const el = all[nth];
    if (!el) throw new Error("hittar inte " + name);
    el.scrollIntoView({ block: "center" });
    el.click();
  }, c);
  await pg.waitForTimeout(450);
}

(async () => {
  const browser = await chromium.launch();
  const problems = [];
  let clicks = 0;
  for (const [stateName, state] of Object.entries(STATES).filter(([n]) => !process.env.STATE || n === process.env.STATE)) {
    // Breadth-first over click paths; a screen is visited once (by its text).
    const queue = [[]];
    const visited = new Set();
    while (queue.length) {
      const route = queue.shift();
      const { ctx, pg, errs } = await open(browser, state);
      try {
        for (const c of route) await clickByName(pg, c);
        const screenKey = (await pg.evaluate(() => document.body.innerText)).replace(/\d/g, "#").slice(0, 400);
        if (visited.has(screenKey)) { await ctx.close(); continue; }
        visited.add(screenKey);
        {
          const where0 = `[${stateName}] ${route.map((r) => r.name).join(" → ") || "start"}`;
          if (process.env.SHOT && !route.length) await pg.screenshot({ path: `${process.env.SHOT}/${stateName}.png`, fullPage: true });
          const t0 = await pg.evaluate(() => document.body.innerText);
          const n = (re) => (t0.match(re) || []).length;
          const fotoKnappar = await pg.evaluate(() => [...document.querySelectorAll('[role="button"],button')].filter((el) => (el.getAttribute("aria-label") || el.innerText || "").trim() === "Fota skylt").length);
          if (n(/Du får stå här/g) > 1) problems.push(`DUBBEL SVARSRUTA ${where0}`);
          if (n(/^Varningar$/gm) > 1) problems.push(`DUBBEL VARNINGAR ${where0}`);
          if (fotoKnappar > 2) problems.push(`FLERA "Fota skylt" (${fotoKnappar}) ${where0}`);
          if (/Du får stå här/.test(t0) && /(Vi har inga regler här|Regler saknas)/.test(t0)) problems.push(`GRÖNT UTAN REGLER ${where0}`);
        }
        const list = (await controls(pg)).filter((c) => !SKIP.some((r) => r.test(c.name)));
        await ctx.close();
        for (const c of list) {
          const run = await open(browser, state);
          try {
            for (const r of route) await clickByName(run.pg, r);
            const before = await snap(run.pg);
            const left = await run.pg.evaluate(() => window.__left);
            await clickByName(run.pg, c);
            clicks++;
            if (clicks % 25 === 0) console.error(`… ${clicks} tryck (${stateName})`);
            const after = await snap(run.pg);
            const leftAfter = await run.pg.evaluate(() => window.__left);
            const where = `[${stateName}] ${[...route.map((r) => r.name), c.name].join(" → ")}`;
            if (run.errs.length) problems.push(`KRASCH ${where}: ${run.errs[0]}`);
            else if (before === after && leftAfter === left && !SAME_OK.some((r) => r.test(c.name))) problems.push(`GÖR INGET ${where}`);
            else if (route.length < MAX_DEPTH) queue.push([...route, c]);
          } catch (e) {
            problems.push(`FEL [${stateName}] ${[...route.map((r) => r.name), c.name].join(" → ")}: ${e.message.split("\n")[0]}`);
          } finally {
            await run.ctx.close();
          }
        }
      } catch (e) {
        problems.push(`FEL [${stateName}] ${route.map((r) => r.name).join(" → ")}: ${e.message.split("\n")[0]}`);
        await ctx.close().catch(() => {});
      }
    }
  }
  await browser.close();
  srv.close();
  console.log(`${clicks} knapptryck testade.`);
  for (const p of problems) console.log(p);
  console.log(problems.length ? `${problems.length} problem` : "Inga problem");
  process.exit(problems.length ? 1 : 0);
})();

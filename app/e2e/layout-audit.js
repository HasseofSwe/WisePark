/**
 * Layout-genomgång av hela appen: hittar alla sidor (klickar sig fram, djup 2), och kontrollerar på varje
 * sida, skärmstorlek, språk och tema att inget är avkortat, skymt, utanför skärmen, överlappande eller för litet att trycka på.
 *   cd app && EXPO_OFFLINE=1 npx expo export -p web --output-dir /tmp/webout
 *   node e2e/layout-audit.js /tmp/webout          (SHOTS=/tmp/shots sparar skärmdumpar, QUICK=1 färre kombinationer)
 */
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const WEB = path.resolve(process.argv[2] || "/tmp/webout");
const FX = path.resolve(__dirname, "../../packages/core/test/fixtures");
const PORT = Number(process.env.PORT || 8831);
const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
http.createServer((req, res) => {
  let f = path.join(WEB, decodeURIComponent(req.url.split("?")[0]).replace(/^\/app/, ""));
  if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(WEB, "index.html");
  res.setHeader("content-type", { ".js": "text/javascript", ".html": "text/html", ".ttf": "font/ttf", ".png": "image/png" }[path.extname(f)] || "application/octet-stream");
  fs.createReadStream(f).pipe(res);
}).listen(PORT);

const now = Date.now();
const ACTIVE = { sessionId: "s1", status: "active", paid: false, startedAt: now - 45 * 60000, deadlineAt: now + 135 * 60000, deadlineReason: null, reminderIds: [], reminders: [{ at: now + 120 * 60000, title: "x", body: "x", kind: "move" }], endAt: null, street: "Torkel Knutssonsgatan 24", zoneCode: "Taxa 3", paidRules: [], parkedAt: { lat: 59.31779, lng: 18.05723 }, watchSince: now, departed: false };
const LONG = "Sankt Eriksgatan Mellersta Långa Vägen 1234 B";
const mk = (o) => ({ lang: "sv", onboarded: true, cars: [{ plate: "ABC123", vehicle: "personbil" }], selectedPlate: "ABC123", places: [{ id: "p1", name: "Hemma", lat: 59.3179, lng: 18.0572, address: "Torkel Knutssonsgatan 24" }, { id: "p2", name: "Jobbet på Kungsholmen", lat: 59.33, lng: 18.03, address: LONG }], theme: "light", ...o });
const SIZES = [[320, 568], [360, 640], [390, 844], [412, 915], [600, 960], [768, 1024]];
const VARIANTS = [
  ["sv-ljus", mk({})],
  ["sv-ljus-pågående", mk({ active: ACTIVE })],
  ["sv-mörkt", mk({ theme: "dark", active: ACTIVE })],
  ["en-ljus", mk({ lang: "en", active: ACTIVE, cars: [{ plate: "ABC123", vehicle: "personbil" }, { plate: "XYZ99L", vehicle: "lastbil" }] })],
  ["onboarding", { lang: "sv", onboarded: false, cars: [], theme: "light" }],
  ["onboarding-en", { lang: "en", onboarded: false, cars: [], theme: "dark" }],
];
const problems = new Map();
const add = (k, msg) => problems.set(k + "|" + msg, `${k}: ${msg}`);

async function open(browser, [w, h], state) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, geolocation: { latitude: 59.31779, longitude: 18.05723, accuracy: 8 }, permissions: ["geolocation"], locale: state.lang === "en" ? "en-GB" : "sv-SE", timezoneId: "Europe/Stockholm" });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => {
    const u = r.request().url();
    if (u.includes("ptillaten")) return r.fulfill({ path: FX + "/ltf-ptillaten-sodermalm.json", contentType: "application/json" });
    if (u.includes("overpass")) return r.fulfill({ path: FX + "/osm-kungsholmsgatan.json", contentType: "application/json" });
    if (/\.(png|jpg)$/.test(u)) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ body: "{}", contentType: "application/json" });
  });
  await ctx.addInitScript((s) => { if (!sessionStorage.getItem("x")) { localStorage.clear(); localStorage.setItem("wp.state.v1", JSON.stringify(s)); sessionStorage.setItem("x", "1"); } window.open = () => null; window.alert = window.confirm = () => true; }, state);
  const pg = await ctx.newPage();
  await pg.goto(`http://localhost:${PORT}/app/`);
  await pg.waitForTimeout(2500);
  return { ctx, pg };
}

const SEL = '[role="button"],[role="tab"],[role="switch"],[role="menuitem"],[role="link"],[role="checkbox"],[role="radio"],button,input,textarea,a[href]';
async function controls(pg) {
  return pg.evaluate((SEL) => {
    const out = [], seen = {};
    for (const el of document.querySelectorAll(SEL)) {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.top > innerHeight * 3 || el.closest("iframe")) continue;
      if (el.getAttribute("aria-disabled") === "true" || el.disabled) continue;
      if (el.getAttribute("aria-selected") === "true" || el.getAttribute("aria-checked") === "true") continue;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") continue;
      const name = (el.getAttribute("aria-label") || el.innerText || "").trim().replace(/\s+/g, " ").slice(0, 80);
      if (!name || /^(Radera|Ta bort|Logga ut|Delete|Remove|Log out|Sign out)/i.test(name)) continue;
      seen[name] = (seen[name] || 0) + 1;
      out.push({ name, nth: seen[name] - 1 });
    }
    return out;
  }, SEL);
}
async function clickByName(pg, c) {
  await pg.evaluate(({ name, nth, SEL }) => {
    const all = [...document.querySelectorAll(SEL)].filter((el) => { const r = el.getBoundingClientRect(); return r.width >= 4 && r.height >= 4 && (el.getAttribute("aria-label") || el.innerText || "").trim().replace(/\s+/g, " ").slice(0, 80) === name; });
    const el = all[nth]; if (!el) throw new Error("hittar inte " + name);
    el.scrollIntoView({ block: "center" }); el.click();
  }, { ...c, SEL });
  await pg.waitForTimeout(450);
}

/** Alla kontroller i sidan, i sidans egna koordinater (efter scroll till toppen). */
async function audit(pg) {
  return pg.evaluate((SEL) => {
    const res = [];
    const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 2 && r.height > 2 && cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0"; };
    const nm = (el) => ((el.getAttribute("aria-label") || el.innerText || el.placeholder || el.tagName) + "").trim().replace(/\s+/g, " ").slice(0, 36);
    const W = innerWidth, H = innerHeight;
    // Innehåll som bara ligger under de fasta flikarna för att sidan är scrollad är inget fel (kontrolleras i andra passet efter scroll till botten).
    const bar = document.querySelector('[role="tablist"]');
    const underTop = (el, other) => { const o = other.getBoundingClientRect(), e = el.getBoundingClientRect(); return o.top <= 24 && o.bottom < H * 0.3 && e.top < o.bottom; }; // innehåll som scrollats upp bakom skärmens övre fält
    const scrolledUnder = (el, other) => (!!bar && !window.__bottom && (bar.contains(other) && !bar.contains(el))) || underTop(el, other);
    if (document.documentElement.scrollWidth > W + 1) res.push(`sidan scrollar i sidled (${document.documentElement.scrollWidth} > ${W})`);
    const ctrls = [...document.querySelectorAll(SEL)].filter((e) => vis(e) && !e.closest("iframe"));
    // 1. Tryckytor
    for (const el of ctrls) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > H) continue;
      // inbäddade kontroller (en knapp i en annan) räknas inte
      if ((r.height < 44 || r.width < 44) && !(el.closest('[role="button"]') && el.closest('[role="button"]') !== el)) {
        // tillåt breda textrader om höjden är minst 40, och smala ikoner kräver 44 i båda
        if (el.getAttribute('role') === 'switch' && r.width >= 50 && r.height >= 30) continue; // reglage: hitSlop ger 44+ px
        if (r.height < 40 || r.width < 44) res.push(`liten tryckyta ${Math.round(r.width)}x${Math.round(r.height)}: "${nm(el)}"`);
      }
      if (r.right > W + 1 || r.left < -1) res.push(`utanför skärmens sida: "${nm(el)}"`);
    }
    // 2. Avkortad text (synlig text som är större än sin ruta)
    for (const el of document.querySelectorAll("div,span,a,button,p,h1,h2,h3,label")) {
      if (!vis(el) || el.closest("iframe") || !el.childNodes.length) continue;
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!hasText) continue;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > H) continue;
      const cs = getComputedStyle(el);
      const clipped = cs.overflow !== "visible" || cs.textOverflow === "ellipsis" || cs.webkitLineClamp !== "none";
      if (clipped && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) res.push(`avkortad text: "${el.innerText.trim().replace(/\s+/g, " ").slice(0, 40)}"`);
      // text som sticker utanför skärmen
      const rg = document.createRange(); rg.selectNodeContents(el); const tr = rg.getBoundingClientRect();
      if (tr.width > 0 && (tr.right > W + 1 || tr.left < -1)) res.push(`text utanför skärmens sida: "${el.innerText.trim().replace(/\s+/g, " ").slice(0, 40)}"`);
    }
    // 3. Skymda kontroller + överlapp mellan kontroller
    for (const el of ctrls) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > H || r.width < 8 || r.height < 8) continue;
      if (window.__bottom && r.top + r.height / 2 < H * 0.6) continue; // längst ned: bara det nedre är intressant (övre delen har scrollat under sidhuvudet)
      const cx = Math.min(Math.max(r.left + r.width / 2, 1), W - 1), cy = Math.min(Math.max(r.top + r.height / 2, 1), H - 1);
      if (r.top > H || r.bottom < 0) continue;
      const t = document.elementFromPoint(cx, cy);
      if (t && !/^(Påminnelsen kunde inte|Adress kopierad|Sparad i Mina platser|Välj din parkeringsapp först)/.test(t.innerText || "") && !scrolledUnder(el, t) && !el.contains(t) && !t.contains(el) && !(t.closest && t.closest("iframe") === null && false)) { const q = (e) => { const b = e.getBoundingClientRect(); return `${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.right)},${Math.round(b.bottom)}`; }; res.push(`skyms: "${nm(el)}" [${q(el)}] av "${nm(t)}" [${q(t)}]`); }
    }
    for (let i = 0; i < ctrls.length; i++) for (let j = i + 1; j < ctrls.length; j++) {
      const a = ctrls[i], b = ctrls[j];
      if (window.__bottom && (a.getBoundingClientRect().top < H * 0.5 || b.getBoundingClientRect().top < H * 0.5) && !(bar && (bar.contains(a) || bar.contains(b)))) continue;
      if (a.contains(b) || b.contains(a) || scrolledUnder(a, b) || scrolledUnder(b, a)) continue;
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      const ow = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), oh = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (ow > 4 && oh > 4 && ra.top < H && rb.top < H && ra.bottom > 0 && rb.bottom > 0) res.push(`kontroller överlappar: "${nm(a)}" och "${nm(b)}" (${Math.round(ow)}x${Math.round(oh)})`);
    }
    return [...new Set(res)];
  }, SEL);
}

(async () => {
  const browser = await chromium.launch();
  // 1. Hitta alla sidor (rutter) vid 390 px, för varje läge.
  const routesByVariant = {};
  for (const [vname, state] of VARIANTS) {
    if (process.env.VARIANT && vname !== process.env.VARIANT) continue;
    if (process.env.QUICK && !/^(sv-ljus|sv-ljus-pågående|onboarding)$/.test(vname)) continue;
    const queue = [[]], seen = new Set(), routes = [];
    while (queue.length) {
      const route = queue.shift();
      const { ctx, pg } = await open(browser, [390, 844], state);
      try {
        for (const c of route) await clickByName(pg, c);
        const key = (await pg.evaluate(() => document.body.innerText)).replace(/\d/g, "#").slice(0, 300);
        if (seen.has(key)) { await ctx.close(); continue; }
        seen.add(key); routes.push(route);
        const list = await controls(pg);
        await ctx.close();
        if (route.length >= 2) continue;
        for (const c of list) queue.push([...route, c]);
      } catch (e) { await ctx.close().catch(() => {}); }
      if (routes.length > 60) break;
    }
    routesByVariant[vname] = routes;
    console.error(`${vname}: ${routes.length} sidor`);
  }
  // 2. Granska varje sida på alla storlekar.
  for (const [vname, state] of VARIANTS) {
    const routes = routesByVariant[vname]; if (!routes) continue;
    if (process.env.VARIANT && vname !== process.env.VARIANT) continue;
    const sizes = process.env.QUICK ? [SIZES[0], SIZES[1], SIZES[2]] : SIZES;
    for (const size of sizes) {
      for (const route of routes) {
        const { ctx, pg } = await open(browser, size, state);
        const label = `${vname} ${size[0]}x${size[1]} [${route.map((r) => r.name).join(" → ") || "start"}]`;
        try {
          for (const c of route) await clickByName(pg, c);
          await pg.waitForTimeout(600);
          if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${(vname + "_" + size[0] + "_" + (route.map((r) => r.name).join("_") || "start")).replace(/[^\wåäöÅÄÖ-]+/g, "_").slice(0, 120)}.png` });
          for (const m of await audit(pg)) add(label, m);
          // Andra passet: scrolla allt till botten, då får inget ligga bakom flikarna.
          await pg.evaluate(() => { window.__bottom = true; for (const e of document.querySelectorAll("*")) if (e.scrollHeight > e.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight; });
          await pg.waitForTimeout(300);
          if (SHOTS) await pg.screenshot({ path: `${SHOTS}/BOTTOM_${(vname + "_" + size[0] + "_" + (route.map((r) => r.name).join("_") || "start")).replace(/[^\wåäöÅÄÖ-]+/g, "_").slice(0, 120)}.png` });
          for (const m of await audit(pg)) add(label + " (längst ned)", m);
        } catch (e) { add(label, "FEL " + e.message.split("\n")[0]); }
        await ctx.close();
      }
    }
  }
  await browser.close();
  const list = [...problems.values()];
  fs.writeFileSync(process.env.OUT || "/tmp/layout-audit.txt", list.join("\n"));
  console.log(list.length ? list.slice(0, 400).join("\n") + `\n${list.length} problem` : "Inga layoutproblem.");
  process.exit(list.length ? 1 : 0);
})();

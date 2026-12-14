// Live check of everything the app depends on outside our code. Runs in CI (which has internet),
// because the unit tests and the click test use fixtures and would not notice a broken service.
// Usage: node scripts/live-check.mjs   (env: EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY)
const results = [];
const check = async (name, fn) => {
  try { const note = await fn(); results.push({ name, ok: true, note }); console.log("OK  ", name, note ?? ""); }
  catch (e) { results.push({ name, ok: false, note: String(e.message ?? e) }); console.log("FEL ", name, "-", String(e.message ?? e)); }
};
const get = (url, init) => fetch(url, { ...init, headers: { "user-agent": "WisePark-livecheck/1.0", ...(init?.headers ?? {}) }, signal: AbortSignal.timeout(20000) });

await check("Kartbild (OpenStreetMap, Stockholm z16)", async () => {
  const r = await get("https://tile.openstreetmap.org/16/36055/19277.png", { headers: { referer: "https://wisepark.app/" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  if (!/image\/png/.test(r.headers.get("content-type") ?? "")) throw new Error("inte en bild: " + r.headers.get("content-type"));
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length < 3000) throw new Error("misstänkt liten bild (" + b.length + " byte): " + b.subarray(0, 60).toString("latin1"));
  return b.length + " byte";
});

await check("Stadens parkeringsdata (ptillaten within)", async () => {
  const r = await get("https://openparking.stockholm.se/LTF-Tolken/v1/ptillaten/within?radius=60&lat=59.317790&lng=18.057230&outputFormat=json");
  if (!r.ok) throw new Error("HTTP " + r.status);
  const j = await r.json();
  if (j.type !== "FeatureCollection" || !(j.features?.length > 0)) throw new Error("inga poster");
  return j.features.length + " poster";
});
await check("Stadens servicedagar (within)", async () => {
  const r = await get("https://openparking.stockholm.se/LTF-Tolken/v1/servicedagar/within?radius=60&lat=59.317790&lng=18.057230&outputFormat=json");
  if (!r.ok) throw new Error("HTTP " + r.status);
  const j = await r.json();
  if (j.type !== "FeatureCollection") throw new Error("fel format");
  return (j.features?.length ?? 0) + " poster";
});
await check("Adresssök (Photon)", async () => {
  const r = await get("https://photon.komoot.io/api/?q=" + encodeURIComponent("Kungsgatan 1 Stockholm") + "&limit=3");
  if (!r.ok) throw new Error("HTTP " + r.status);
  const j = await r.json();
  if (!(j.features?.length > 0)) throw new Error("inga träffar");
  return j.features.length + " träffar";
});

const SU = process.env.EXPO_PUBLIC_SUPABASE_URL, SK = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (SU && SK) {
  await check("Supabase: inloggning (auth health, med nyckeln i appen)", async () => {
    const r = await get(SU + "/auth/v1/health", { headers: { apikey: SK } });
    if (!r.ok) throw new Error("HTTP " + r.status + " " + (await r.text()).slice(0, 120));
    return "HTTP " + r.status;
  });
  await check("Supabase: databas nås med nyckeln i appen", async () => {
    const r = await get(SU + "/rest/v1/", { headers: { apikey: SK } });
    if (r.status >= 500 || r.status === 401 && /invalid api key/i.test(await r.text())) throw new Error("HTTP " + r.status);
    return "HTTP " + r.status;
  });
  // As the app does: sign in anonymously, then call the function with that user's token.
  let token = null;
  await check("Supabase: anonym inloggning ger en användare (som appen gör)", async () => {
    const r = await get(SU + "/auth/v1/signup", { method: "POST", headers: { apikey: SK, "content-type": "application/json" }, body: "{}" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new Error("HTTP " + r.status + " " + JSON.stringify(j).slice(0, 160));
    token = j.access_token;
    return "HTTP " + r.status;
  });
  for (const fn of ["read-sign", "parking"]) {
    await check(`Supabase: funktionen ${fn} svarar för inloggad användare`, async () => {
      if (!token) throw new Error("ingen token");
      const r = await get(`${SU}/functions/v1/${fn}`, { method: "POST", headers: { apikey: SK, authorization: "Bearer " + token, "content-type": "application/json" }, body: "{}" });
      const body = (await r.text()).slice(0, 120);
      if (r.status === 404 || r.status === 401 || r.status >= 500) throw new Error("HTTP " + r.status + " " + body);
      return "HTTP " + r.status + " (4xx om anropet är tomt är ok: den svarar)";
    });
  }
} else console.log("HOPPAR ÖVER Supabase (ingen URL/nyckel i miljön)");

for (const [name, url] of [
  ["EasyPark App Store", "https://apps.apple.com/se/app/id449594317"],
  ["Parkster App Store", "https://apps.apple.com/se/app/id533140250"],
  ["EasyPark Play", "https://play.google.com/store/apps/details?id=net.easypark.android"],
  ["Parkster Play", "https://play.google.com/store/apps/details?id=se.parkster.client.android"],
]) await check("Butikslänk: " + name, async () => {
  const r = await get(url, { redirect: "follow" });
  if (r.status === 404) throw new Error("404: appen finns inte där");
  return "HTTP " + r.status;
});

const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} ok`);
process.exit(bad.length ? 1 : 0);

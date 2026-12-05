/**
 * read-sign: reads a photographed parking sign with Claude and returns the
 * rules as JSON (SignReading in packages/core/src/sign-read.ts).
 *
 * POST { image: base64 jpeg, lat?, lng?, fresh?: boolean }
 *  -> 200 { reading, cached, left }        left = fresh reads left this month
 *  -> 4xx/5xx { error: not_configured | unauthorized | bad_request | quota | ai_failed }
 *
 * Cost guards: a reading from the last 14 days within 12 m is reused (free,
 * not counted), monthly cap per user (secret READ_SIGN_PER_MONTH, default 30),
 * and the spend limit set in the Anthropic Console.
 */
import { SIGN_READING_SCHEMA, type SignReading } from "../_shared/sign-schema.ts";
import { AiError, askClaudeAboutPhoto, caller, cors, fail, imageTooBig, json, logRead, monthlyCap, nearbyResult, usedThisMonth } from "../_shared/claude.ts";

const FEATURE = "read-sign";
const CACHE_METRES = 12;
const CACHE_DAYS = 14;

const SYSTEM = `Du läser svenska parkeringsskyltar på foton åt parkeringsappen WisePark. Bilisten ska få veta exakt när hen får stå där, så var noggrann och gissa aldrig.

Läs alla vägmärken och tilläggstavlor i bilden som hör ihop, uppifrån och ned. Allt som står på samma stolpe gäller samtidigt. Ta bara med regler för vanliga personbilar.

Tider på tilläggstavlor:
- Tid utan parentes (svart eller vit text), t.ex. "8–18": gäller vardagar utom dag före sön- och helgdag. days = ["weekday"].
- Tid inom parentes, t.ex. "(11–17)": gäller dag före sön- och helgdag, oftast lördag. days = ["day_before_red"].
- Röd tid: gäller sön- och helgdagar. days = ["red"].
- Angiven veckodag, t.ex. "Torsd 8–16" eller "tis 0–6": bara den dagen. days = ["thu"] osv.
- Ingen tid alls: gäller alltid. days = ["all"], start "00:00", end "24:00".
- Skriv tider som "HH:MM". "8–18" blir start "08:00", end "18:00". "0–6" blir "00:00" och "06:00".

Vilken sorts regel:
- P-skylt med tavla "Avgift" och tider: kind "paid" under de tiderna. Priset står sällan på skylten: price_per_hour = null om det inte står ett pris i kr/tim.
- Tavla med tidsgräns, t.ex. "2 tim": kind "max_duration", max_minutes = 120, under angivna tider (alltid om tid saknas).
- P-skylt med bara tider (ingen avgift, ingen tidsgräns): parkering tillåten då, ingen regel behövs.
- Parkering förbjuden (rund blå skylt med röd kant och ett snedstreck) med gul tavla och tider: kind "no_parking" under tiderna, utan tider alltid.
- Stopp förbjudet (rund blå skylt med röd kant och kryss): kind "no_stopping".
- Städning, servicetid eller gatusopning: kind "service".
- Platsen är reserverad för andra (rörelsehindrade med tillstånd, laddplats, taxi, buss, lastbil, motorcykel, lastplats): kind "no_parking" med de tider som gäller för reservationen, och förklara i text.
- Boende-tavla (t.ex. "Boende Kungsholmen"), datumparkering, pilar och annat som inte är tider: skriv det i notes.

Fält:
- plates: varje skylt och tavla som den står, en rad per tavla, t.ex. "P", "Avgift", "8–18", "(11–17)".
- rules[].text: texten på tavlan som regeln kommer från, kort, t.ex. "Avgift 8–18".
- readable = false om bilden inte visar en parkeringsskylt, eller om text eller tider inte går att läsa säkert (suddig, mörk, avskuren, för långt bort). Skriv då problem på enkel svenska till bilisten, t.ex. "Bilden är suddig. Gå närmare och se till att hela skylten syns." och lämna rules tom.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("bad_request", 405);
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return fail("not_configured", 503, "ANTHROPIC_API_KEY saknas");

  const who = await caller(req);
  if (!who) return fail("unauthorized", 401);

  let body: { image?: string; lat?: number; lng?: number; fresh?: boolean };
  try {
    body = await req.json();
  } catch {
    return fail("bad_request", 400);
  }
  const image = typeof body.image === "string" ? body.image.replace(/^data:image\/\w+;base64,/, "") : "";
  if (!image || imageTooBig(image)) return fail("bad_request", 400, "Bild saknas eller är för stor");
  const lat = typeof body.lat === "number" ? body.lat : undefined;
  const lng = typeof body.lng === "number" ? body.lng : undefined;

  const cap = monthlyCap(FEATURE, 30);
  const used = await usedThisMonth(who.db, who.userId, FEATURE);

  if (!body.fresh && lat !== undefined && lng !== undefined) {
    const hit = await nearbyResult<SignReading>(who.db, FEATURE, lat, lng, CACHE_METRES, CACHE_DAYS);
    if (hit) {
      await logRead(who.db, { userId: who.userId, feature: FEATURE, lat, lng, result: hit, cached: true, usable: true });
      return json({ reading: hit, cached: true, left: Math.max(0, cap - used) });
    }
  }
  if (used >= cap) return fail("quota", 429, `Max ${cap} skyltar per månad`);

  try {
    const { result, inputTokens, outputTokens } = await askClaudeAboutPhoto<SignReading>({
      imageBase64: image,
      system: SYSTEM,
      prompt: "Läs parkeringsskylten på bilden.",
      schema: SIGN_READING_SCHEMA as unknown as Record<string, unknown>,
      effort: "medium",
    });
    if (!result.readable) result.rules = [];
    await logRead(who.db, { userId: who.userId, feature: FEATURE, lat, lng, result, cached: false, usable: result.readable, inputTokens, outputTokens });
    return json({ reading: result, cached: false, left: Math.max(0, cap - used - 1) });
  } catch (e) {
    if (e instanceof AiError && e.message === "not_configured") return fail("not_configured", 503);
    console.error("read-sign failed", e);
    return fail("ai_failed", 502);
  }
});

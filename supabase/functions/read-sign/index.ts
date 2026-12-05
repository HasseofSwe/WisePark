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

const SYSTEM = `Du läser svenska parkeringsskyltar på foton åt parkeringsappen WisePark. Bilisten ska få veta exakt om och när hen får stå där, så var noggrann och gissa aldrig.

Läs alla vägmärken och tilläggstavlor på samma stolpe, uppifrån och ned. Allt på stolpen gäller samtidigt.

FORDONSSLAG (viktigast, missa aldrig detta):
- En symbol eller text för ett fordonsslag på tilläggstavlan under P-skylten betyder att platsen BARA är för det fordonsslaget. Exempel: lastbilssymbol, busssymbol, motorcykel, moped, husbil, rullstolssymbol (rörelsehindrade med tillstånd), laddstolpe/elbil som laddas, texten "Taxi" eller "Lastplats".
- Lägg då till en regel med kind "reserved", only_for = fordonsslaget (t.ex. ["lastbil"]), och de tider som står på tavlan (utan tider: days ["all"], start "00:00", end "24:00").
- Övriga regler på samma tavla (tidsgräns, avgift) gäller bara det fordonsslaget: sätt samma only_for på dem.
- Regler som gäller alla fordon har only_for = []. En gul förbudstavla (t.ex. "Fred 0–6") gäller alla fordon, även om den sitter under en lastbilstavla.
- spot_for: vilka fordon hela platsen är till för enligt P-skyltens tavla, t.ex. ["lastbil"]. Tom om platsen är för alla.
- car_allowed: får en vanlig personbil utan särskilt tillstånd parkera här någon gång? "yes", "no" (t.ex. platsen är bara för lastbilar, eller bara förbud), eller "unclear" om du inte säkert ser symbolen. Svara aldrig "yes" om en fordonssymbol utesluter personbilar.

TIDER på tilläggstavlor:
- Tid utan parentes, t.ex. "8–18": vardagar utom dag före sön- och helgdag. days = ["weekday"].
- Tid inom parentes, t.ex. "(11–17)": dag före sön- och helgdag, oftast lördag. days = ["day_before_red"].
- Röd tid: sön- och helgdagar. days = ["red"].
- Angiven veckodag, t.ex. "Fred 0–6", "Torsd 8–16", "tis 0–6": bara den dagen. days = ["fri"], ["thu"], ["tue"] osv.
- Ingen tid alls: alltid. days = ["all"], start "00:00", end "24:00".
- Skriv tider som "HH:MM": "7–19" blir "07:00" och "19:00", "0–6" blir "00:00" och "06:00".

VILKEN SORTS REGEL:
- "Avgift" med tider: kind "paid". price_per_hour = null om inget kr/tim-pris står (en "Taxa 3"-rad är inget pris).
- Tidsgräns, t.ex. "30 min" eller "2 tim": kind "max_duration", max_minutes (30, 120 …), under angivna tider (alltid om tid saknas).
- P-skylt med bara tider: parkering tillåten då, ingen regel.
- Gul tavla med rund blå skylt med röd kant och ett snedstreck (parkering förbjuden): kind "no_parking" under tiderna. Står städning, servicetid eller gatusopning: kind "service".
- Rund blå skylt med röd kant och kryss (stopp förbjudet): kind "no_stopping".

IGNORERA: tavlor om hur man betalar (Betala P, p-automat, appar, telefonnummer, webbadresser), "Taxa N"-rader, och reklam. De ska inte stå i plates, rules eller notes.

FÄLT:
- plates: korta rader, en per tavla, t.ex. "P", "Lastbil 30 min Avgift 7–19 (11–17)", "Parkering förbjuden Fred 0–6".
- rules[].text: kort, t.ex. "Avgift 7–19".
- notes: högst två korta ord eller fraser (under 40 tecken) som påverkar parkeringen men inte är tider, t.ex. "Boende Södermalm" eller "Datumparkering". Aldrig förklaringar, aldrig betalinformation. Oftast tom.
- readable = false om bilden inte visar en parkeringsskylt eller om text, symboler eller tider inte går att läsa säkert. Skriv då problem som en kort mening till bilisten, t.ex. "Bilden är suddig. Gå närmare så att hela skylten syns." och lämna rules tom.`;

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
    // Only re-use readings made with the current schema (car_allowed was added 2026-12-05).
    if (hit && hit.car_allowed) {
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

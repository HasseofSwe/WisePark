/**
 * car-check: Claude looks at a photo of the parked car and its surroundings
 * and judges the placement (crossing, junction, bus stop, pavement,
 * driveway, driving direction). A warning, never a guarantee.
 *
 * POST { image: base64 jpeg, lat?, lng?, nearby?: [{ kind, distance_m }], lang?: "sv" | "en" }
 *   nearby = what the map (OpenStreetMap) found around the car, as a hint.
 *  -> 200 { check: CarCheck, left }       left = checks left this month
 *  -> 4xx/5xx { error: not_configured | unauthorized | bad_request | quota | ai_failed }
 *
 * Cost guards: monthly cap per user (secret CAR_CHECK_PER_MONTH, default 20)
 * and the spend limit in the Anthropic Console. No cache: every photo is a new situation.
 */
import { CAR_CHECK_SCHEMA, type CarCheck } from "../_shared/car-schema.ts";
import { AiError, askClaudeAboutPhoto, caller, cors, fail, imageTooBig, json, logRead, monthlyCap, usedThisMonth } from "../_shared/claude.ts";

const FEATURE = "car-check";

const SYSTEM = `Du hjälper bilister i Sverige att se om bilen är parkerad på en tillåten plats, åt parkeringsappen WisePark. Du får ett foto av den parkerade bilen och omgivningen. Var försiktig: ett foto ger bara ungefärliga avstånd, så gissa aldrig och säg hellre "unsure" än "ok" när du inte ser tydligt.

Regler (Trafikförordningen 3 kap.):
- Övergångsställe (vita streck på gatan, skylt med gående) och cykelpassage/cykelöverfart: inte stanna eller parkera på det eller närmare än 10 m före det. Efter övergångsstället (sett i bilens färdriktning) gäller inte förbudet.
- Korsning: inte stanna eller parkera i korsningen eller närmare än 10 m från den korsande körbanans närmaste kant.
- Busshållplats (skylt med buss, gul/vit linjemarkering): inte parkera 20 m före och 5 m efter hållplatsskylten.
- Trottoar och gångbana: inget hjul får stå på den.
- Infart: inte parkera framför en infart till en fastighet eller så att in- och utfart blir svår.
- Färdriktning: bilen ska stå på höger sida i sin färdriktning, alltså vara vänd åt samma håll som trafiken på den sidan. På enkelriktad gata går båda sidor.

Uppskatta avstånd med kända mått: en personbil är ca 4,5 m lång och 1,8 m bred, ett övergångsställes vita streck är ca 0,5 m breda med ca 0,5 m mellanrum, en gatsten ca 0,15–0,2 m.

Svara med ett objekt i items för var och en av: crossing, junction, bus_stop, kerb, driveway, direction. Lägg till "other" bara för något annat tydligt problem (t.ex. stopp förbjudet-skylt, gul sicksacklinje, laddplats, parkering på gräs).
- status: "ok" (syns och är tillåtet), "problem" (syns och bryter mot regeln), "unsure" (syns delvis eller avståndet är nära gränsen), "not_seen" (inget sådant i bilden).
- estimate_m: ditt uppskattade avstånd i meter från bilen till det (för crossing, junction, bus_stop), annars null.
- text: en kort mening på enkel svenska till bilisten, t.ex. "Ca 6 m till övergångsstället, minst 10 m krävs." eller "Alla hjul står på gatan."
- summary: en kort mening som sammanfattar, t.ex. "Flytta bilen ca 4 m bakåt, bort från övergångsstället."
- readable = false om bilden inte visar bilen och omgivningen tydligt nog (för mörk, för nära, bara en del av bilen). Skriv då i problem vad bilisten ska göra, t.ex. "Gå några meter bakåt så att hela bilen och gatan framför syns.", och lämna items tom.`;

const KINDS = new Set(["crossing", "junction", "bus_stop", "level_crossing"]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("bad_request", 405);
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return fail("not_configured", 503, "ANTHROPIC_API_KEY saknas");

  const who = await caller(req);
  if (!who) return fail("unauthorized", 401);

  let body: { image?: string; lat?: number; lng?: number; nearby?: { kind?: string; distance_m?: number }[]; lang?: string };
  try {
    body = await req.json();
  } catch {
    return fail("bad_request", 400);
  }
  const image = typeof body.image === "string" ? body.image.replace(/^data:image\/\w+;base64,/, "") : "";
  if (!image || imageTooBig(image)) return fail("bad_request", 400, "Bild saknas eller är för stor");
  const lat = typeof body.lat === "number" ? body.lat : undefined;
  const lng = typeof body.lng === "number" ? body.lng : undefined;
  const nearby = (Array.isArray(body.nearby) ? body.nearby : [])
    .filter((n) => typeof n?.kind === "string" && KINDS.has(n.kind) && typeof n.distance_m === "number")
    .slice(0, 6);

  const cap = monthlyCap(FEATURE, 20);
  const used = await usedThisMonth(who.db, who.userId, FEATURE);
  if (used >= cap) return fail("quota", 429, `Max ${cap} bilkollar per månad`);

  const hint = nearby.length
    ? `Kartan (OpenStreetMap, GPS, kan slå fel några meter) säger att detta finns nära bilen: ${nearby.map((n) => `${n.kind} ca ${Math.round(n.distance_m!)} m`).join(", ")}. Använd det som ledtråd, men bedöm det du ser i bilden.`
    : "Kartan hittade inget övergångsställe, ingen korsning eller hållplats nära bilen, men lita på bilden.";

  try {
    const { result, inputTokens, outputTokens } = await askClaudeAboutPhoto<CarCheck>({
      imageBase64: image,
      system: SYSTEM,
      prompt: `Står bilen på bilden tillåtet? ${hint}${body.lang === "en" ? " Write text, summary and problem in English." : ""}`,
      schema: CAR_CHECK_SCHEMA as unknown as Record<string, unknown>,
      effort: "medium",
    });
    if (!result.readable) result.items = [];
    await logRead(who.db, { userId: who.userId, feature: FEATURE, lat, lng, result, cached: false, usable: result.readable, inputTokens, outputTokens });
    return json({ check: result, left: Math.max(0, cap - used - 1) });
  } catch (e) {
    if (e instanceof AiError && e.message === "not_configured") return fail("not_configured", 503);
    console.error("car-check failed", e);
    return fail("ai_failed", 502);
  }
});

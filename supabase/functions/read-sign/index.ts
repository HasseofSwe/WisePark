/**
 * read-sign: reads a photographed parking sign with Claude and returns the
 * plate-by-plate transcription as JSON (SignTranscription in packages/core/src/sign-engine.ts).
 * The app's rule engine (evaluateSign) decides what it means; the AI never does.
 *
 * POST { image: base64 jpeg, lat?, lng?, fresh?: boolean }
 *  -> 200 { reading, cached, left }        left = fresh reads left this month
 *  -> 4xx/5xx { error: not_configured | unauthorized | bad_request | quota | ai_failed }
 *
 * Cost guards: a reading from the last 14 days within 12 m is reused (free,
 * not counted), account with confirmed e-mail, free 5/month + 3/day, premium 60/20, daily budget (see _shared/claude.ts LIMITS),
 * and the spend limit set in the Anthropic Console.
 */
import { SIGN_ENGINE_VERSION, SIGN_TRANSCRIPTION_SCHEMA, type SignReading, type SignTranscription } from "../_shared/sign-schema.ts";
import { AiError, askClaudeAboutPhoto, caller, cors, fail, imageTooBig, json, logRead, nearbyResult, signLimits } from "../_shared/claude.ts";

const FEATURE = "read-sign";
const CACHE_METRES = 12;
const CACHE_DAYS = 14;

const SYSTEM = `Du skriver av svenska parkeringsskyltar från foton åt parkeringsappen WisePark. Du ska BARA skriva av vad som syns, tavla för tavla, enligt katalogen nedan. Du ska INTE avgöra om man får parkera; det gör appen själv utifrån din avskrift. Gissa aldrig: kan du inte läsa något säkert, säg det.

Gå igenom stolpen uppifrån och ned. En post i plates per skylt eller tilläggstavla, i den ordningen.

type (huvudskyltar, vägmärkesförordningen):
- "parkering" (E19): blå fyrkantig skylt med vitt P.
- "parkeringsforbud" (C35): rund blå skylt med röd kant och ETT snedstreck.
- "stoppforbud" (C39): rund blå skylt med röd kant och KRYSS. Snedstreck = parkeringsforbud, kryss = stoppforbud: titta noga.
- "forbud_udda_datum" (C36) / "forbud_jamna_datum" (C37): parkeringsförbudsskylt med ett eller två vita streck.
- "datumparkering" (C38): skylten för datumparkering.
- "andamalsplats" (C40): plats för visst ändamål, t.ex. med texten "Lastplats".
- "busshallplats" (E22): busshållplats.
- "taxi" (E23): skylt med texten "Taxi".
- "zon_slut" (E21): slut på zon/område (skylt i rektangel, överstruken eller med "Slut").
- "sarskilda_villkor" (C45, E30): skylt med en inre ruta med egna villkor.
- "vandplats" (C42): vändplats, skylt med pil som vänder; "noduppstallning" (E27): nöduppställningsplats (skylt med varningstriangel/bil i nöd, "Nödplats"); "slut_plats" (C41 och C43): slut på ändamålsplats eller vändplats (överstruken symbol).
- "tillaggstavla": tavla under en skylt (blå, gul eller vit) med text, tider eller symboler (T-tavlor).
- "betalinfo": tavla om hur man betalar (Betala P, p-automat, appar, telefonnummer, webbadress, "Taxa 3", "Klass I", "Klass II"). Taxa och klass är avgiftsnivåer, INTE fordonsslag eller drivmedel.
- "annat": allt annat, även tavlor om väjningsplikt, fri bredd, nedsatt syn/hörsel, tunnelkategori och servering (T3, T4, T9, T10, T13–T15, T23, T25) (reklam, gatunamn, andra vägmärken).

zone (E20): true om huvudskylten sitter i en rektangel som områdesmärke ("ZON", områdesnamn). Annars false.

ban_symbol: en liten förbudssymbol tryckt PÅ en tilläggstavla (Stockholms gula tavla med "Fred 0–6" har en liten parkeringsförbudssymbol): "parkeringsforbud" (snedstreck) eller "stoppforbud" (kryss). Annars "none".

vehicles (T7, T8, T24): fordonssymboler eller ord på tavlan: "lastbil", "buss", "motorcykel", "moped", "husbil", "personbil" (bilsymbol), "taxi", "laddande_elbil" (laddstolpe/elbil, "Laddplats"), "rorelsehindrad" (rullstolssymbol eller "Rörelsehindrade"), "lastplats" (texten "Lastplats"). Ser du en symbol men inte säkert vilken: "okand". Inga symboler: [].
vehicles_except: true om tavlan säger "Gäller ej" eller "utom" före fordonen.

max_minutes (T18): tidsgräns på tavlan: "30 min" = 30, "2 tim" = 120, "24 tim" = 1440. Annars null.
fee (T16): true om "Avgift" står på tavlan. Tavlan "Biljett" (T20) är gratis: sätt fee false och text_kind "biljett".
price_per_hour: bara om ett pris i kr/tim är tryckt. "Taxa 3" är inget pris: null.
disc (T17): true om tavlan visar P-skiva (symbol eller text). Annars false.

times (T6): varje tidsangivelse på tavlan:
- format: "plain" för vanlig svart/vit tid, "paren" för tid inom parentes, t.ex. "(11–17)", "red" för röd tid.
- day: står en veckodag före tiden ("Mån", "Tisd", "Ons", "Tors", "Fred", "Lör", "Sön"): "mon", "tue", "wed", "thu", "fri", "sat", "sun". Annars "none".
- start/end som "HH:MM": "7–19" blir "07:00" och "19:00", "0–6" blir "00:00" och "06:00", "22–06" blir "22:00" och "06:00", "8.30–16" blir "08:30" och "16:00".
- Ingen tid på tavlan: [].

weeks: "even" om tavlan säger "jämna veckor", "odd" om den säger "udda veckor", annars "none".
date_from / date_to: en datumperiod på tavlan som "MM-DD": "1 nov–15 maj" blir "11-01" och "05-15". Annars null.
boende_area (T19): "Boende Kungsholmen" ger "Kungsholmen". Annars null.

text_kind (T22, text på tavlan):
- "utanfor_markerad_plats": texten "Utanför markerad plats" (eller "markerade platser").
- "servicetid": "Städning", "Gatusopning", "Servicetid".
- "tillstand": texten "Tillstånd erfordras" (eller liknande, t.ex. "Tillstånd krävs").
- "besokande": texten "Endast besökande ..." (t.ex. "Endast besökande Skrytetorp"). Skriv hela texten i text.
- "biljett" (T20): tavlan "Biljett" eller "Parkeringsbiljett": gratis, men biljett ska användas.
- "totalvikt" (T5): tavla med totalvikt, t.ex. "Totalvikt över 3,5 t" eller "3,5 t". Skriv hela texten i text.
- "straeckans_langd" (T1, T2): tavla med sträcka eller avstånd, t.ex. "50 m" eller pilar med mått. Skriv hela texten i text.
- "annan": någon annan text som kan ändra vem som får stå där eller när (t.ex. "Gäller ej boende", "Avgiftsfritt med …").
- "none": ingen sådan text. Tider, fordon, avgift, tidsgräns, Boende, Taxa, Klass och betalinfo räknas INTE som text_kind.

arrow (T11, T12): en pil på tavlan: "borjar" (pil åt ETT håll: åt vänster, höger eller längs vägen; skylten gäller då bara åt det hållet), "fortsatter" (dubbelpil, åt båda hållen), "slutar" (pil som visar att regleringen slutar vid stolpen). Ingen pil: "none".

En tavla om uppställningssätt (T21, t.ex. "Vinkelparkering") skrivs som "tillaggstavla" utan villkor.

legible: false om något tecken, någon symbol eller tid på tavlan inte går att läsa säkert (suddigt, skymt, avskuret, reflex). Var hellre försiktig.
text: tavlans text på en kort rad, t.ex. "P", "Lastbil 30 min Avgift 7–19 (11–17) Taxa 3", "Fred 0–6", "Utanför markerad plats".

complete: true om hela stolpen syns, från översta skylten till understa tavlan. false om något är avskuret eller skymt.
readable: false om bilden inte visar någon parkeringsskylt eller är för suddig för att läsa. Skriv då problem som en kort mening till bilisten, t.ex. "Bilden är suddig. Gå närmare så att hela skylten syns." och lämna plates tom. Annars problem = null.`;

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

  const lim = await signLimits(who, FEATURE);
  // No account (anonymous or unconfirmed e-mail): not even a cached answer, so the rule is simple and clear.
  if (lim.block?.code === "need_account") return fail(lim.block.code, lim.block.status, lim.block.message);

  if (!body.fresh && lat !== undefined && lng !== undefined) {
    const hit = await nearbyResult<SignReading>(who.db, FEATURE, lat, lng, CACHE_METRES, CACHE_DAYS);
    // Only re-use readings made with the current catalogue (schema v3, 2026-12-05 evening).
    if (hit && hit.transcription && hit.engine === SIGN_ENGINE_VERSION) {
      await logRead(who.db, { userId: who.userId, feature: FEATURE, lat, lng, result: hit, cached: true, usable: true });
      return json({ reading: hit, cached: true, left: lim.left.month, leftToday: lim.left.day });
    }
  }
  if (lim.block) return fail(lim.block.code, lim.block.status, lim.block.message);

  try {
    const { result: tr, inputTokens, outputTokens } = await askClaudeAboutPhoto<SignTranscription>({
      imageBase64: image,
      system: SYSTEM,
      prompt: "Skriv av alla skyltar och tavlor på stolpen.",
      schema: SIGN_TRANSCRIPTION_SCHEMA as unknown as Record<string, unknown>,
      effort: "medium",
      // Thinking counts against max_tokens; the plate-by-plate answer is longer than v1's.
      maxTokens: 16000,
    });
    if (!tr.readable) tr.plates = [];
    // The app's rule engine decides from `transcription`. The old fields are filled so that older
    // app versions never show green on it: car_allowed "unclear" makes them ask for a new photo.
    const result: SignReading = {
      readable: tr.readable, problem: tr.problem, plates: tr.plates.map((p) => p.text), rules: [], notes: [],
      spot_for: [], car_allowed: "unclear", transcription: tr, engine: SIGN_ENGINE_VERSION,
    };
    await logRead(who.db, { userId: who.userId, feature: FEATURE, lat, lng, result, cached: false, usable: result.readable, inputTokens, outputTokens });
    return json({ reading: result, cached: false, left: Math.max(0, lim.left.month - 1), leftToday: Math.max(0, lim.left.day - 1) });
  } catch (e) {
    if (e instanceof AiError && e.message === "not_configured") return fail("not_configured", 503);
    console.error("read-sign failed", e);
    // Short reason for the app and the logs (never the key): e.g. "400 invalid_request_error: …", "refused", "too_long".
    const status = (e as { status?: number }).status;
    const msg = e instanceof Error ? e.message : String(e);
    return fail("ai_failed", 502, `${status ? status + " " : ""}${msg}`.slice(0, 300));
  }
});

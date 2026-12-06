/**
 * read-permit: Claude reads a screenshot of a boendeparkering purchase
 * (parking app or Stockholms stad) and returns the period, code and plate.
 * The user checks the result before it is saved.
 *
 * POST { image: base64 jpeg, today: "YYYY-MM-DD" }
 *  -> 200 { read: PermitRead, left }       left = reads left this month
 *  -> 4xx/5xx { error: not_configured | unauthorized | bad_request | quota | ai_failed }
 *
 * Cost guard: monthly cap per user (secret READ_PERMIT_PER_MONTH, default 10).
 */
import { PERMIT_READ_SCHEMA, type PermitRead } from "../_shared/permit-schema.ts";
import { AiError, askClaudeAboutPhoto, caller, cors, fail, imageTooBig, json, logRead, monthlyCap, usedThisMonth } from "../_shared/claude.ts";

const FEATURE = "read-permit";

const SYSTEM = `Du läser skärmbilder åt parkeringsappen WisePark. Bilden ska visa ett köp eller en bekräftelse av boendeparkering i Stockholm (från t.ex. EasyPark, Parkster, Mobill, ePARK eller Stockholms stads e-tjänst), eller ett kvitto/mejl om det.

Skriv bara av det som står. Gissa aldrig ett datum: om start eller slut inte syns tydligt, sätt det till null.
- pay: "period30" om det är en 30-dagarsperiod (eller månad), "day" om det gäller en eller några enstaka dagar, "subscription" om det är ett abonnemang som löper tills vidare, annars null.
- from: första giltiga dag som YYYY-MM-DD. to: sista giltiga dag som YYYY-MM-DD. Om slutet anges som en tid tidigt på morgonen (t.ex. 00:00) räknas dagen innan som sista dag. Saknas årtal, använd året som gör datumet närmast dagens datum.
- code: boendekoden eller zonkoden som står, t.ex. "30". plate: registreringsnumret utan mellanslag. area: boendeområdet, t.ex. "Vasastaden".
- readable = false om bilden inte handlar om boendeparkering eller om varken start eller slut går att läsa. Skriv då i problem en kort mening på enkel svenska om vad användaren ska göra, t.ex. "Ta en skärmbild där start- och slutdatum syns."`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("bad_request", 405);
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return fail("not_configured", 503, "ANTHROPIC_API_KEY saknas");

  const who = await caller(req);
  if (!who) return fail("unauthorized", 401);

  let body: { image?: string; today?: string };
  try {
    body = await req.json();
  } catch {
    return fail("bad_request", 400);
  }
  const image = typeof body.image === "string" ? body.image.replace(/^data:image\/\w+;base64,/, "") : "";
  if (!image || imageTooBig(image)) return fail("bad_request", 400, "Bild saknas eller är för stor");
  const today = typeof body.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : new Date().toISOString().slice(0, 10);

  const cap = monthlyCap(FEATURE, 10);
  const used = await usedThisMonth(who.db, who.userId, FEATURE);
  if (used >= cap) return fail("quota", 429, `Max ${cap} kvitton per månad`);

  try {
    const { result, inputTokens, outputTokens } = await askClaudeAboutPhoto<PermitRead>({
      imageBase64: image,
      system: SYSTEM,
      prompt: `Dagens datum är ${today}. Vilken period för boendeparkering visar bilden?`,
      schema: PERMIT_READ_SCHEMA as unknown as Record<string, unknown>,
      effort: "low",
      maxTokens: 2000,
    });
    await logRead(who.db, { userId: who.userId, feature: FEATURE, result, cached: false, usable: result.readable, inputTokens, outputTokens });
    return json({ read: result, left: Math.max(0, cap - used - 1) });
  } catch (e) {
    if (e instanceof AiError && e.message === "not_configured") return fail("not_configured", 503);
    console.error("read-permit failed", e);
    return fail("ai_failed", 502);
  }
});

# Serverfunktioner (Supabase Edge Functions)

| Funktion | Vad den gör |
|---|---|
| `read-sign` | Skriver av ett foto av en parkeringsskylt med Claude (Anthropic), tavla för tavla (schema v2). Appens regelmotor (`packages/core/src/sign-engine.ts`) räknar fram svaret; AI:n bestämmer aldrig om man får stå. |
| `car-check` | Tittar på ett foto av den parkerade bilen med Claude och säger om den står för nära övergångsställe, korsning eller hållplats, på trottoaren, framför en infart eller åt fel håll. |
| `read-permit` | Läser en skärmbild av ett köp av boendeparkering (period, boendekod, bil). Användaren kollar och sparar själv. |
| `_shared/` | Gemensamt för AI-fotofunktioner: inloggning, anrop till Claude, månadstak och cache per plats. |

## Engångssteg (Windows PowerShell, från `$HOME\wisepark`)

1. **AI-nyckeln:** skapa en nyckel på platform.claude.com och lägg den i Supabase under
   Edge Functions → Secrets som `ANTHROPIC_API_KEY`.
2. **Tabellen:** klistra in `supabase/migrations/20261205000000_ai_reads.sql` i Supabase → SQL Editor och klicka Run.
3. **Publicera funktionen:**
   ```
   npx.cmd supabase login
   npx.cmd supabase functions deploy read-sign --project-ref mmeoqqcbhtilpopodttz
   npx.cmd supabase functions deploy car-check --project-ref mmeoqqcbhtilpopodttz
   npx.cmd supabase functions deploy read-permit --project-ref mmeoqqcbhtilpopodttz
   ```

Valfria hemligheter: `READ_SIGN_PER_MONTH` (antal nya skyltläsningar per användare och månad, standard 30),
`CAR_CHECK_PER_MONTH` (antal bilkollar per användare och månad, standard 20), `READ_PERMIT_PER_MONTH` (inlästa boendekvitton per användare och månad, standard 10)
och `WISEPARK_AI_MODEL` (standard `claude-sonnet-5-5`).

Utan nyckel svarar funktionen `not_configured` och appen visar stadens regler som förut.

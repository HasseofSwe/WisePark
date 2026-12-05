# Serverfunktioner (Supabase Edge Functions)

| Funktion | Vad den gör |
|---|---|
| `read-sign` | Läser ett foto av en parkeringsskylt med Claude (Anthropic) och svarar med reglerna som JSON. |
| `_shared/` | Gemensamt för AI-fotofunktioner: inloggning, anrop till Claude, månadstak och cache per plats. |

## Engångssteg (Windows PowerShell, från `$HOME\wisepark`)

1. **AI-nyckeln:** skapa en nyckel på platform.claude.com och lägg den i Supabase under
   Edge Functions → Secrets som `ANTHROPIC_API_KEY`.
2. **Tabellen:** klistra in `supabase/migrations/20261205000000_ai_reads.sql` i Supabase → SQL Editor och klicka Run.
3. **Publicera funktionen:**
   ```
   npx.cmd supabase login
   npx.cmd supabase functions deploy read-sign --project-ref mmeoqqcbhtilpopodttz
   ```

Valfria hemligheter: `READ_SIGN_PER_MONTH` (antal nya skyltläsningar per användare och månad, standard 30)
och `WISEPARK_AI_MODEL` (standard `claude-sonnet-5-5`).

Utan nyckel svarar funktionen `not_configured` och appen visar stadens regler som förut.

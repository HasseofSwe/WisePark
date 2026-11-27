# SpyPark

https://spypark.app

Parkeringsapp: upptäcker parkering, visar vilka regler som gäller där bilen står och påminner innan det blir böter. Betalning sker via en etablerad partner bakom ett eget Payment Adapter-lager.

## Struktur

| Mapp | Innehåll |
|---|---|
| `app/` | React Native-appen (Expo) |
| `packages/core/` | Regelmotor, zonmatchning, sessionsstatusar. Ren TypeScript, delas av app och backend. |
| `packages/payment-adapter/` | Gränssnitt mot betalningspartners + `MockPartner` (ingen riktig betalning) |
| `supabase/migrations/` | Postgres + PostGIS-schema |
| `supabase/functions/parking/` | Edge function: `check`, `start`, `stop` |

## Kom igång

```bash
npm install && npm test          # regelmotor + adapter, tester
cd app && npm install && npx expo start   # öppna i Expo Go
```

Utan `EXPO_PUBLIC_SUPABASE_URL`/`EXPO_PUBLIC_SUPABASE_ANON_KEY` körs appen i **demoläge**: alla positioner räknas som en påhittad gata (Hornsgatan, Taxa 3) och betalningen går mot låtsaspartnern.

Backend: `supabase start && supabase db reset` (kör migration + `seed.sql`), sedan `supabase functions serve parking`.

## Viktiga regler i koden

- En session blir `active` bara när partnern bekräftat. Ett skickat anrop är inte en betald parkering.
- Startanrop har idempotensnyckel, så dubbla tryck ger inte dubbla parkeringar.
- Osäker zonmatchning (dålig GPS, nära gräns) startar aldrig betalning automatiskt.
- Zon, regler och pris sparas på sessionen vid bekräftelse.
- SpyPark lagrar inga kortuppgifter.

## Nästa steg

1. Import av Stockholms trafikföreskrifter (LTF) till `street_segments`.
2. Inloggning och fordon mot Supabase i appen.
3. Automatisk parkeringsdetektion i bakgrunden.
4. Riktig partnermodul i `packages/payment-adapter` när avtal finns.

# WisePark

https://wisepark.app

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
- WisePark lagrar inga kortuppgifter.

## Nästa steg

1. Import av Stockholms trafikföreskrifter (LTF) till `street_segments`.
2. Inloggning och fordon mot Supabase i appen.
3. Automatisk parkeringsdetektion i bakgrunden.
4. Riktig partnermodul i `packages/payment-adapter` när avtal finns.

## Webbversion (wisepark.app/app)

Gratis, utan betalning och utan automatisk detektion. Användaren trycker "Jag har parkerat", ser reglerna och får påminnelse som webbnotis (på iPhone efter "Lägg till på hemskärmen", iOS 16.4+).

```bash
cd app && npx expo export --platform web   # → dist/, servera under /app
```

- `app/public/`: manifest, service worker (`sw.js`) och ikoner.
- Påminnelser: `supabase/functions/send-reminders` skickar Web Push. Körs varje minut via Supabase Cron. Kräver hemligheterna `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (skapa med `npx web-push generate-vapid-keys`) och `EXPO_PUBLIC_VAPID_PUBLIC_KEY` i appen.
- Inloggning: anonym Supabase-inloggning (slå på "Anonymous sign-ins" i Supabase).

## Stockholms regeldata

`scripts/import-ltf.ts` hämtar Stockholms trafikföreskrifter (LTF-Tolken) till tabellen `ltf_raw`. Kräver en gratis API-nyckel från Stockholms stad. Översättningen till regler skrivs när vi sett riktig data, eftersom API:t inte dokumenterar sina fält.

## Betala i parkeringsappen (operatörsknapp)

Användaren väljer sin parkeringsapp en gång (EasyPark, Parkster, Mobill, ePARK – de fyra Stockholm stad godkänner). I betalzon blir huvudknappen "Betala i <app> · <zon>": WisePark startar bevakning/påminnelser och öppnar användarens egen app, där hen redan är inloggad. Saknas appen öppnas App Store/Google Play. Ingen inloggning åt användaren, inga API:er, inga loggor.

Listan finns i `packages/core/src/operators.ts`. App Store-id är verifierade; URL-scheman och zonkods-förifyllning är **inte** verifierade och måste testas på riktig telefon (sätt `schemeVerified: true`). I webbversionen går knappen alltid till butikssidan (som har "Öppna" om appen finns).

## "Glömt att stoppa parkeringen?" (påminnelse när du kör iväg)

När en parkering är aktiv bevakar appen telefonens position. Kör bilen iväg skickas en push: "Du har åkt. Glöm inte att stoppa parkeringen!" med en knapp som öppnar användarens egen parkeringsapp. WisePark kan inte stoppa betalningen själv förrän vi har ett partneravtal.

- Logiken ligger i `packages/core/src/departure.ts` (testad i `departure.test.ts`). Den skiljer på att köra och att gå från bilen: två GPS-punkter i bilfart (minst 18 km/h) minst 150 m från platsen, eller ett avstånd som inte går att gå på den tiden. Bluetooth-anslutning till bilen räknas också, när det finns en native-modul för det. De första 2 minuterna efter parkering ignoreras.
- Appdelen ligger i `app/src/departure.ts` (push) och `departure.web.ts` (bara ett kort i appen).
- I demoläge finns knappen "Testa: simulera att du kör iväg". Pushen kommer efter 10 sekunder, så lås telefonen.
- Begränsningar i Expo Go: positionen bevakas bara när appen är öppen, och Bluetooth fungerar inte. Riktig bakgrundsbevakning kräver en development build med `expo-task-manager`, platsbehörighet "Alltid" och en Bluetooth-modul.

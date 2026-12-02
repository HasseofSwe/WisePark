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

Windows/PowerShell: skriv `npm.cmd` och `npx.cmd` istället för `npm`/`npx` om skript är blockerade.

### Installerbar Android-app (APK)

Bakgrundsfunktionerna ("Du har åkt", "Har du parkerat?", automatisk start på sparade platser) kräver den installerade appen, inte Expo Go.

```bash
cd app
npx eas-cli login                                  # gratis konto på expo.dev
npx eas-cli build -p android --profile preview     # svara ja på frågan om att skapa projektet
```

När bygget är klart (ca 10–20 min) får du en länk/QR-kod. Öppna den på telefonen och installera APK-filen.

Utan `EXPO_PUBLIC_SUPABASE_URL`/`EXPO_PUBLIC_SUPABASE_ANON_KEY` körs appen i **demoläge**: alla positioner räknas som en påhittad gata (Hornsgatan, Taxa 3) och betalningen går mot låtsaspartnern.

Backend: `supabase start && supabase db reset` (kör migration + `seed.sql`), sedan `supabase functions serve parking`.

## Viktiga regler i koden

- En session blir `active` bara när partnern bekräftat. Ett skickat anrop är inte en betald parkering.
- Startanrop har idempotensnyckel, så dubbla tryck ger inte dubbla parkeringar.
- Osäker zonmatchning (dålig GPS, nära gräns) startar aldrig betalning automatiskt.
- Zon, regler och pris sparas på sessionen vid bekräftelse.
- WisePark lagrar inga kortuppgifter.

## Nästa steg

1. Import av Stockholms trafikföreskrifter (LTF) till `street_segments` (kräver API-nyckel).
2. Supabase-projekt: inloggning med e-postkod, synk av bilar/platser/historik.
3. Google/Apple-inloggning.
4. Bluetooth-signal från bilen som extra signal för "Har du parkerat?".
5. Fler språk (arabiska med höger-till-vänster, m.fl.).

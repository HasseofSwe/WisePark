# WisePark

https://wisepark.app

Parkeringsapp: upptäcker parkering, visar vilka regler som gäller där bilen står och påminner innan det blir böter. Betalning sker via en etablerad partner bakom ett eget Payment Adapter-lager.

Arkitektur, regler och läge: [docs/ARKITEKTUR.md](docs/ARKITEKTUR.md).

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

Reglerna läses alltid direkt på telefonen från Stockholms öppna data (LTF). Påhittade regler bara med `EXPO_PUBLIC_DEMO_RULES=1`.

## Supabase (konto, synk, push)

Projekt: `mmeoqqcbhtilpopodttz` i Stockholm (eu-north-1). URL och publik nyckel står i `app/eas.json` (de är publika; secret/service_role-nyckeln ska aldrig in i appen eller repot).

- **Konto:** varje telefon får en anonym användare direkt. "Fortsätt med e-post" lägger till e-post på samma användare (`updateUser` + kod). Finns e-posten redan (ny telefon) loggar man in med kod och kontots data slås ihop med telefonens (`packages/core/src/account-sync.ts`).
- **Synk:** bilar (`vehicles`), inställningar och notiser (`profiles`), platser (`places`), historik (`parking_history`). Telefonen är huvudkälla; ändringar sparas 2 s efter att de gjorts (`app/src/account.ts`).
- **Push när appen är stängd:** appen sparar sin Expo-push-token (`register_push_token`) och lägger påminnelser i `scheduled_pushes`. `pg_cron` kör `send_due_pushes()` varje minut och skickar via Expos push-tjänst med `pg_net`. Ingen Edge Function behövs. Utan push-token (t.ex. Android-bygge utan Firebase) schemaläggs påminnelserna på telefonen som förut.
- **Väntelistan:** `waitlist` + `waitlist_survey` (bara insert för anon).
- **Radera konto:** `delete_my_account()` tar bort användaren och allt via cascade.

Nytt projekt: kör `supabase/setup-all.sql` i SQL Editor (byggs med `scripts/build-setup-sql.sh`). Slå på *Allow anonymous sign-ins* och lägg till `wisepark://**` under *Authentication → URL Configuration → Redirect URLs*. Inloggningsmejlet har en länk som öppnar appen (`wisepark://auth#access_token=…`, hanteras i `handleAuthLink`). Kod i mejlet (`{{ .Token }}` i mallarna) går först när egen SMTP är inställd; appen tar emot både länk och kod.

Android-push kräver Firebase: `google-services.json` i `app/` + `"googleServicesFile"` i app.json, och FCM V1-nyckeln uppladdad med `npx eas-cli credentials`.

Serverbaserade regler/betalning (`supabase/functions/parking`) slås på med `EXPO_PUBLIC_SERVER_RULES=1` när gatudata är importerad.

## Viktiga regler i koden

- En session blir `active` bara när partnern bekräftat. Ett skickat anrop är inte en betald parkering.
- Startanrop har idempotensnyckel, så dubbla tryck ger inte dubbla parkeringar.
- Osäker zonmatchning (dålig GPS, nära gräns) startar aldrig betalning automatiskt.
- Zon, regler och pris sparas på sessionen vid bekräftelse.
- WisePark lagrar inga kortuppgifter.

## Nästa steg

1. Import av Stockholms trafikföreskrifter (LTF) till `street_segments` (kräver API-nyckel).
2. Egen SMTP (t.ex. Resend) för inloggningsmejl till alla användare.
3. Google/Apple-inloggning.
4. Bluetooth-signal från bilen som extra signal för "Har du parkerat?".
5. Fler språk (arabiska med höger-till-vänster, m.fl.).

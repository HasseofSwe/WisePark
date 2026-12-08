# WisePark – arkitektur och läge

> Kopia av Claude-dokumentet [WisePark – arkitektur och läge](https://claude.ai/artifact/Lo7YrdP7qnTbnJ6YvR2Wkd) (8 dec 2026). Dokumentet är huvudkällan; den här filen uppdateras när något stort ändras.
> Ny chatt: "Läs WisePark – arkitektur och läge först: https://claude.ai/artifact/Lo7YrdP7qnTbnJ6YvR2Wkd. Uppgift: …"

WisePark är en parkeringsassistent för Stockholms stad som säger om du får stå där bilen står och påminner innan det blir böter. Version 0.9.2 finns som test-APK; målet är butikslansering 2027.

## Vad WisePark är

Personlig parkeringsassistent. När appen öppnas ser användaren direkt: var är jag, får jag stå här, vad ska jag göra nu. Appen läser stadens regler där bilen står, läser skyltar med AI, påminner innan det blir böter och öppnar användarens egen betalapp (EasyPark, Parkster m.fl.).

- **Ägare:** Hassan. Sidoverksamhet. Skriv till honom på svenska, kort och utan teknikord.
- **Säljare i butikerna:** Kashei AB i första versionen. Eget AB senare om efterfrågan finns.
- **Domän och kontakt:** wisepark.se, kontakt@wisepark.se.
- **Varumärke:** logga C "WisePark-blocket". Färger: marin #0b1726, blå #0a4ea2, gul #ffd21f, röd #d8262f. W och P alltid versaler i text.

## Mål

**2027 – lanseringsåret:** WisePark i App Store och Google Play, Stockholms stad. Väntelista först (lansering vid 100 anmälningar i Stockholm), en hel testvecka på riktiga gator före lansering.

**Lång sikt:** hela Stockholms län, sedan Sverige (RDT-data), sedan Norden. Betalning via partner, på sikt egen operatör.

## Fasta regler

**Arbetssätt**
1. Demo och funktionslista först. Inget byggs innan Hassan sagt "kör".
2. Bygg på egen gren. Inget mergas till main innan klicktestet (`app/e2e/clickthrough.js`) av alla knappar och skärmar gått igenom.
3. Trådarna mergar PR åt Hassan efter hans OK. Han bygger bara APK.
4. Inget som inte går att ångra (produktion, betalning, AI-budget, mejl utåt) utan hans uttryckliga ja.
5. Uppdatera arkitekturdokumentet när något beslutas, byggs eller mergas.

**Produkt**
1. Aldrig grönt utan data. Internt osäkert läge visas gult "Vi behöver kontrollera skylten".
2. Skylt och stadsdata säger olika: visa det, behåll det försiktiga svaret.
3. AI läser bara av skylten. Koden avgör enligt Trafikförordningen.
4. Appen visar bara det som fungerar i dag. Inga "kommer snart".
5. Uppgiftsstyrt: en ny användare ska direkt förstå vad hen ska göra.
6. Täckning: bara Stockholms stad. Säg det tydligt.
7. Svenska och engelska nu, arabiska senare.
8. Inte i 1.0: betalning i appen, P-vakt, böter-garanti, bestridande, platsbyte, valet.

## Teknik och kodkarta

| Del | Var | Vad |
| --- | --- | --- |
| App | `app/` | Expo (SDK 58). Fyra flikar: Karta, Min parkering, Kontrollera, Mina platser (`src/ui/TabBar.tsx`). |
| Skärmar | `app/src/screens/` | Home, Active, Check, Places, Sign, CarPhoto, Measure (AR), Boende, History, Notif, Account m.fl. |
| Regelmotor | `packages/core/src/` | `rules.ts`, `sign-engine.ts` + `sign-catalog.ts`, `ltf.ts`, `calendar.ts`, `reminders.ts`, `spacing.ts`, `ar-measure.ts` |
| Betalning | `packages/payment-adapter/` | Bara MockPartner. |
| Backend | `supabase/` | Postgres + PostGIS, konto, synk, push via pg_cron. Ny databas: `supabase/setup-all.sql`. |
| Edge Functions | `supabase/functions/` | read-sign, car-check, read-permit, parking, send-reminders |
| Tester | `npm test`, `app/e2e/clickthrough.js` | Vitest för motorn, Playwright-klicktest |

**Datakällor:** Stockholms stad LTF-Tolken (öppen, läses från telefonen), Transportstyrelsen RDT (gratis, SOAP-tjänst, väntar på fungerande exempel, ärende IN-0335460), OpenStreetMap, Photon.

**Hemligheter:** `ANTHROPIC_API_KEY` bara i Supabase secrets. Service_role-nyckeln aldrig i app, repo eller chatt.

## Så bygger Hassan en APK (PowerShell)

1. `cd $HOME\wisepark`
2. `git checkout main`
3. `git pull` (stoppar det på app.json: `git checkout -- app/app.json`, sedan `git pull` igen)
4. `git log -1 --oneline` och kontrollera commit
5. `cd app`
6. `npm.cmd install`
7. `npx.cmd eas-cli@28.0.0 build -p android --profile preview`
8. Öppna länken på telefonen och installera.

Läget, roadmap, beslutsloggen, risker och länkar finns i Claude-dokumentet.

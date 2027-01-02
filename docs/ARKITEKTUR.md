# WisePark – arkitektur och läge

> Kopia av Claude-dokumentet [WisePark – arkitektur och läge](https://claude.ai/artifact/Lo7YrdP7qnTbnJ6YvR2Wkd) (9 dec 2026). Dokumentet är huvudkällan; den här filen uppdateras när något stort ändras.
> Ny chatt: "Läs WisePark – arkitektur och läge först: https://claude.ai/artifact/Lo7YrdP7qnTbnJ6YvR2Wkd. Uppgift: …"

WisePark är en parkeringsassistent för hela Sverige som säger om du får stå där bilen står och påminner innan det blir böter. Skyltfoto (AI läser, regelmotorn beslutar) fungerar överallt; Stockholms stads data ger extra säkerhet där den finns. Version 0.9.2 finns som test-APK; målet är butikslansering 2027, hela Sverige från start.

## Vad WisePark är

Personlig parkeringsassistent. När appen öppnas ser användaren direkt: var är jag, får jag stå här, vad ska jag göra nu. Appen läser skyltar med AI överallt, läser kommunens regler där kommundata finns (i dag Stockholms stad), påminner innan det blir böter och öppnar användarens egen betalapp (EasyPark, Parkster m.fl.).

- **Ägare:** Hassan. Sidoverksamhet. Skriv till honom på svenska, kort och utan teknikord.
- **Säljare i butikerna:** Kashei AB i första versionen. Eget AB senare om efterfrågan finns.
- **Domän och kontakt:** wisepark.se, kontakt@wisepark.se.
- **Varumärke:** logga C "WisePark-blocket". Färger: marin #0b1726, blå #0a4ea2, gul #ffd21f, röd #d8262f. W och P alltid versaler i text.

## Mål

**2027 – lanseringsåret:** WisePark i App Store och Google Play, hela Sverige (beslut 9 dec). Skyltfoto är grunden överallt, kommundata läggs till där den finns. Väntelista först (lansering vid 100 anmälningar, gäller hela Sverige, beslut 9 dec), en hel testvecka på riktiga gator före lansering. Premium börjar på 59 kr/mån och höjs med tiden, aldrig sänkt. Tidiga användare behåller sitt pris (beslut 9 dec).

**Lång sikt:** kommundata för fler kommuner via RDT när den fungerar, sedan Norden. Betalning via partner, på sikt egen operatör.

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
6. Täckning: hela Sverige via skyltfoto. Kommundata finns bara i Stockholms stad (inte Solna, Sundbyberg); säg tydligt var den finns. Utan skyltfoto eller kommundata aldrig grönt, be användaren fota skylten.
7. Svenska och engelska nu, arabiska senare.
8. Inte i 1.0: betalning i appen, P-vakt, böter-garanti, bestridande, platsbyte, valet.

## Teknik och kodkarta

| Del | Var | Vad |
| --- | --- | --- |
| App | `app/` | Expo (SDK 58). Tre flikar: Karta, Min parkering, Fota skylt (`src/ui/TabBar.tsx`). Bara parkeringsplats + skyltfoto i v1. |
| Skärmar | `app/src/screens/` | Home, Zone, Active, Sign, Account, About, Onboarding. (Boende, Historik, Mina platser, AR, bilfoto, P-skiva, säsong, Notiser, Operator är borttagna ur v1, finns kvar i git-historiken före PR #42.) |
| Regelmotor | `packages/core/src/` | `rules.ts`, `sign-engine.ts` + `sign-catalog.ts`, `ltf.ts`, `calendar.ts`, `reminders.ts`, `spacing.ts`, `ar-measure.ts` (motorn orörd, används inte av appen i v1) |
| Stadens beslut | `packages/core/src/ltf-decision.ts`, `ltf-decisions.ts`, `scripts/rdt/` | Lastplatser och allt som stadens data utelämnar (tidsgräns, städtid, tillåtna tider), läst ur de officiella besluten. Se `docs/DATAGRANSKNING.md`. |
| Närmaste parkering | `packages/core/src/nearby.ts`, `app/src/screens/Nearby.tsx`, `app/src/nearby.ts` | Knapp "Hitta närmaste parkering" på kartan: fast radie 500 m (1 km om inget hittas), gator från Stockholms data, Solna (RDT), garage från Stockholm Parkerings öppna API. Visar var bilen får stå, aldrig om platsen är ledig. Pris/taxa/städtid där data finns, annars gult. OSM-ytor ej med (täckning ej mätt). |
| Betalning | `packages/payment-adapter/` | Bara MockPartner. |
| Backend | `supabase/` | Postgres + PostGIS, konto, synk, push via pg_cron. Ny databas: `supabase/setup-all.sql`. |
| Edge Functions | `supabase/functions/` | read-sign, car-check, read-permit, parking, send-reminders |
| Tester | `npm test`, `app/e2e/clickthrough.js` | Vitest för motorn, Playwright-klicktest |

**Datakällor:** Stockholms stad LTF-Tolken (öppen, läses från telefonen), Transportstyrelsen RDT (gratis, SOAP-tjänst och beslutssidor med text och koordinater), OpenStreetMap, Photon.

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

## Ändringar som beslutet om hela Sverige kräver (inget byggt, väntar på OK)

- Täckningstexter (om-sidan, källtext, integritetspolicy, onboarding, butik): inte längre "Stockholms stad" som enda täckning.
- `packages/core/src/area.ts` känner bara Stockholms län: behöver "har vi kommundata här" för hela landet och gult "fota skylten" när data saknas.
- Kodgranskningens fixar (AI-kvot, skyltcache) före lansering: skyltfoto blir huvudväg och kostnaden växer.
- Regelmotor och skyltkatalog (30 skyltar): granska mot skyltar utanför Stockholm. Städnatt, datumparkering, dubbdäckgator och boendeparkering är lokala.
- Boende- och betalappstexter med "Stockholms stad"/"webbappen för Stockholm" görs neutrala eller per kommun.
- Kartans reservläge är Stockholm; ska vara användarens plats.
- Testbank och testvecka även i minst två andra städer.
- 1.0-specen ("endast Stockholm") ändras. Butikstext och väntelistetext ändras till hela Sverige.

Läget, roadmap, beslutsloggen, risker och länkar finns i Claude-dokumentet.

## Beslut 2026-12-11: radikalt förenklad v1
Bara 1) var bilen står (Jag har parkerat, karta, hitta bilen) och 2) skyltfoto med svar. Allt annat borttaget ur UI och död kod (PR #42, v0.10.0); återbyggs först när användare ber om det. Kvar: en enkel "flytta bilen"-påminnelse efter "Bevaka och påminn mig". Ingen bakgrundsplats/"Always"-behörighet och ingen AR i v1.

## Beslut 2026-12-28: Starta parkering + en enda avkörningsnotis
- Startsidans knapp heter "Starta parkering" (förut "Jag har parkerat"). Från notis-/bilplats går den till Min parkering: adressen kopieras automatiskt, "Öppna <vald app>" och "Hitta till bilen" ligger där. Parkeringsappen väljs i förväg (onboarding/Profil).
- Digital P-skiva: vid tidsbegränsad gratisparkering ("Max X") visar Min parkering ankomsttid, max tid och när påminnelsen kommer (15 min före, ändras i Notiser).
- "Har du stängt av parkeringen?" skickas EN gång när man kör iväg (ingen andra påminnelse, ingen knapp, ingen bekräftelse). WiseParks egen parkering avslutas då av sig själv (headless-task `WpDriveExit` med mode=stop; app i förgrunden kollar `lastStopNotice()`), så inga fler tidspåminnelser kommer. Kod: `DriveWatch.kt`, `DriveTaskService.kt`, `src/drive-task.ts`, `ExitScreen.tsx`. Oprovat på riktig telefon.

## Beslut 2026-12-29: buntad ändring före nästa APK
- **Starta parkeringsapp:** knappen i steg 3 (Min parkering efter notis) heter "Starta parkeringsapp"; ett tryck kopierar adressen (toast "Adress kopierad"), startar WiseParks bevakning och öppnar vald app. P-skiva-kortet är dolt bakom `EXPO_PUBLIC_EXTRAS=1` (inte med i v1).
- **Avkörningsnotisen** försvinner efter 30 min eller när appen öppnas; Min parkering visar "Parkeringen i WisePark är avslutad" (`endedNotice`).
- **Skyltpaketet:** aldrig gult efter foto (blå ruta för oläsligt/fel), "Stadens svar" visas inte när det bara är allmänna regler, varningsrad när skylt och stadsdata skiljer ("visar strängaste för att skydda mot parkeringsbot"). Texten efter svaret: "Påminn mig innan jag måste flytta bilen" + förklaringsrad.
- **Gatusida:** när sidorna har olika regler (ptillaten/servicedagar, `sides` i `checkLtf`) frågar ExitScreen "På vilken gatusida parkerade bilen?"; "Jag vet inte" behåller strängaste. Gäller notisflödet (inte Zone-skärmen).
- **"Du har parkerat här N gånger":** `parkLog` på telefonen, 5 gånger inom 30 dagar och 40 m (`packages/core/src/repeat-spot.ts`), frågas en gång per plats.
- **Städdagar:** formuläret i Mina platser har dagar, veckor (jämna/ojämna, första/sista) och månader på en sida; knapp "Lägg till städdagar".
- **Konto + skydd för Fota skylt (server):** `read-sign` kräver konto med bekräftad e-post; gratis 5/månad och 3/dag (2 första dygnet), premium 60/20 (`app_metadata.premium=true`), globalt nödtak 100 kr/dygn (gratis stoppas vid 100 %, betalande vid 150 %), varningsrad i `ai_alerts` vid 70 %, daglig rapport via vyn `ai_cost_daily`. Gränserna kan ändras via secrets `SIGN_*` utan ny app. Ingen e-postvarning än (Resend saknas). Premium-köp finns inte i appen.

## Beslut 2026-12-29 (kväll): nytt flöde i Min parkering
- Fyra flikar: Min parkering (karta + parkering), Fota skylt, Mina platser, Profil. Runda profilknappen på kartan är borttagen.
- Gul "Starta parkering" och röd "Avsluta parkering" har förklaringen "(öppna parkeringsapp)" inuti knappen, i mindre text under huvudtexten. Knappen döps aldrig efter vald app (Btn har prop `sub`).
- "Avsluta parkering" öppnar parkeringsappen och avslutar WiseParks egen parkering. Då finns ingen aktiv parkering, så avkörningsnotisen skickas inte. "Redan avslutad", "Byt parkeringsapp" och "Hitta till bilen" är borta från kortet. "Hitta till bilen" är en knapp på kartan. Byt app ligger i Profil.
- "Annan app": användaren skriver appens namn (`customApp`, operatorId "other"). Vi kan inte starta okända appar direkt, så vi öppnar butikssidan (Google Play/App Store-sök) där användaren trycker Öppna. Ingen lista över installerade appar (kräver QUERY_ALL_PACKAGES).
- Gatusidefrågan visas även innan en parkering startas från kartan (Zon-flödet) när gatans två sidor har olika regler.

## Beslut 2026-12-29 (kväll, senare): Starta parkering direkt och Notiser
- Starta parkering kopierar adressen (senast kända plats) och öppnar parkeringsappen direkt. Sparande och regelkoll körs i bakgrunden (`startNow` i App.tsx). Misslyckas GPS, nätverk eller regler öppnas appen ändå och inget stoppar användaren.
- Notis "Du får inte stå här: [orsak]" skickas bara när det finns belägg för förbud (`warnIfBanned`). Ingen notis vid grönt eller saknade regler.
- Saknas regler visas blå "Regler saknas / Vi har inga regler här" (inte rött "Stå inte här än"), och Starta parkering finns alltid kvar. Rött bara vid belägg.
- Gatusidefrågan ställs efter start som kort i Min parkering (`sideAsk`).
- Profil visar en röd rad med knapp till inställningar när notiser är avstängda.
- Notiser-sidan har nytt upplägg: tre grupper (När du går ur bilen, Medan bilen står parkerad, Städning), kortare texter, ingen lång förklaring.
- Ej beslutat än: pris/taxa bort ur appen (väg 1), Profil och Mina platser utloggad, Mina bilar utloggad. Inget av det är byggt.

## Beslut 2026-12-29 (natt): tidsval, regler och varningar på Min parkering
- Städdagar: tid väljs med telefonens klocka (Från/Till), inga textfält. Regelmotorn stödjer nattregler (slut före start, t.ex. 22:00–06:00, slutar nästa morgon) med tester.
- Min parkering visar efter start: svarsruta, "Regler här" (högst tre korta rader, aldrig pris, `packages/core/src/rule-lines.ts`, sparas på parkeringen som `ruleLines`) och "Varningar" (gul rad: förbudsskyltar finns inte i stadens data, eller "inga regler här") med Fota skylt. Ersätter en separat notis för saknade förbud.

## Beslut 2026-12-30: stor bunt (PR "två sätt att avsluta m.m.")
- Min parkering: två avslutningsknappar. Röd "Avsluta parkering (öppna parkeringsapp)" och vit "Avsluta bara i WisePark" med förklaring. Båda avslutar parkeringen i WisePark (påminnelser och avkörningsnotis tas bort).
- Startkartan: rund "Tillbaka till min plats" (hämtar ny GPS och centrerar kartan, `MapZoom.center`), ny P-nål även i "Välj själv"-läget.
- Notiser: "Påminn mig automatiskt", "Hur ska bilen upptäckas?" och "För att det ska fungera" i Profil-stil, de två sista hopfällda (`FoldRow` i `ProfileKit`). Städnotiser flyttade till Mina platser (hopfälld rad). Egna städtider per sparad plats (`Place.cleanTimes`, av från början; annars gäller standarden).

## Beslut 2026-12-30: tyst parkeringsresa (Hassan, röst)
- Resan: Starta parkering → egen parkeringsapp (adress kopierad) → gå därifrån → WisePark är tyst. WisePark säger aldrig emot betalappen.
- Borttaget: notiserna "Flytta bilen" och "Tiden går snart ut" (och gatustädningens tider vid parkering), texten "Dubbelkolla i betalappen", inställningskortet "Medan bilen står parkerad". Regler visas bara inne i appen (Min parkering, Kontrollera).
- Pågående rad (Android): "Parkerad på <adress>", tyst, utan regler och tider, med knappen "Hitta till bilen". Försvinner när parkeringen avslutas.
- Kvar: "Glöm inte att parkera" vid avstigning, "Har du stängt av parkeringen?" en gång vid avkörning, "Du får inte stå här" (bara när stadens data visar förbud), städnotiser och egna tider för sparade platser.

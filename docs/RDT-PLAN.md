# RDT: läsare, lagring och täckning (förberett 2026-12-14)

## Läget
Transportstyrelsen (ärende IN-0335460) har lovat RDT-data för hela Sverige, gratis. Hassan har mejlat Åsa Furubom och väntar på ett fungerande exempel på sökfrågan (ssXml) och leveransen. **Ingen riktig RDT-data har kommit än.** Det som finns här är en läsare byggd i förväg, testad på en syntetisk fil vi byggt själva.

## Vad som är byggt (`packages/core/src/rdt/`)
| Del | Fil | Läget |
|---|---|---|
| XML-läsare utan beroenden | `xml.ts` | Testad (prefix, entiteter, CDATA, trasig XML ger fel) |
| SWEREF 99 TM <-> WGS84 | `sweref.ts` | **Verifierad mot PROJ (pyproj)** på tre orter, under 1 mm |
| Läsare av leverans (CR_ChangeTransaction, Add/Modify/Delete, FI_FeatureInstance, GM_Point/GM_Curve) | `rdt-read.ts` | Kuvertet följer den publika formatspecen. **Elementnamnen inuti en regel är gissningar** och ligger samlade i `RDT_TAGS` |
| Regel -> appens Rule-modell | `rdt-rules.ts` | Testad |

### Vad som är verifierat och vad som inte är det
- Verifierat: kuvertet (ur formatspec 2021-03-29, kap 2), koordinatomvandlingen, att okänt blir gult.
- **Ej verifierat:** namn på element inuti en föreskrift (typ, fordon, tid, maxtid, avgift), och hur taxor (taxa-id) och "Q-värden" skrivs. Den delen står inte i något publikt dokument vi nått (formatspecen är avklippt före kap 5, datakatalogen på 3,4 MB blir avklippt, och cloud-miljön når inte rdt.transportstyrelsen.se med curl). När första riktiga svaret kommer: kör det genom läsaren, se vad som blir "okänd", justera `RDT_TAGS`, lägg svaret som testfixtur.

## Principen (samma som stadsdata)
- Förbud (stoppförbud/parkeringsförbud) skapas **bara** av en regel som uttryckligen är förbud och där fordon, dag och tid är fullt läsbara.
- Okänd regeltyp, okänt fordon, oläsbar tid/dagtyp/maxtid/avgift, avgift utan belopp (taxa-id utan tabell), föreskrift utan regler: **ingen regel skapas, gatan blir gul** ("Vi behöver kontrollera skylten").
- Regler för andra fordon (lastbil, buss, motorcykel, rörelsehindrad) hoppas över för bil. Ett fordon vi inte känner igen blir gult.
- Feltolerans åt andra hållet: trasig XML eller fel rotelement **stoppar importen** i stället för att halvladda.

## Lagring och uppdatering (förslag, inget skapat i databasen än)
Tabeller i Supabase (PostGIS), importeras av en schemalagd Edge Function eller GitHub Action (cloud når inte RDT, så import körs där nätverket tillåter det, annars via Hassans dator/en server):

```
rdt_foreskrift  (uuid pk, kommun_id, beteckning, giltig_fran, giltig_till, geom geography(linestring,4326), raw jsonb, import_id, uppdaterad)
rdt_regel       (id, foreskrift_uuid fk, kind, fordon, veckodagar int[], dagtyp, start_min, slut_min, max_min, pris_per_tim, okand_orsak, raw jsonb)
rdt_import      (id, kommun_id, typ 'full'|'delta', hamtad, antal_add, antal_modify, antal_delete, antal_okanda, status)
rdt_tackning    (kommun_id pk, namn, status 'full'|'delvis'|'ingen', senast_importerad, andel_okanda)
```
- Förstagångsimport per kommun: `OmfattningAllaNuGällande=1` (max ca 200 föreskrifter per delresultat, räkna först med BeräknaAntalSökDelresultat). Därefter dagliga ändringar: `OmfattningAllaNuGällande=0` + `OmfattningFörändringarSen=<senaste import>`. Delete tar bort på uuid, Modify ersätter.
- GiST-index på geom. Fråga: regler inom 30 m från användaren, sedan samma gatumatchning som stadsdata.
- Efter varje import: räkna andelen "okänd" per kommun. Över en tröskel (förslag 10 %) markeras kommunen "delvis" och uppdateras inte tyst.
- Ändringsprov: veckovis jämförelse mot Stockholms stads öppna data (där vi redan har 20 195 poster) som kontroll på att RDT-läsningen stämmer. Det är vårt enda sätt att verifiera läsaren mot sanningen innan lansering.

## Hur appen visar var data finns (ingen UI-ändring gjord)
`rdt_tackning` är källan. Appen frågar vid användarens plats: kommunen har stadsdata, RDT-data eller ingen. Tre tillstånd, alla ärliga:
1. **Stadsdata/RDT finns och är läsbar:** svar med källa ("Enligt kommunens föreskrift 0180 2026:1") och att skyltfoto alltid är kontrollen.
2. **Delvis (gula gator):** "Vi behöver kontrollera skylten", be om skyltfoto.
3. **Ingen data för kommunen:** skyltfoto är basen ("Vi har inte kommunens regler än, fota skylten").
Förbud ska aldrig visas som grönt av att RDT-data saknas. UI-texterna beslutas av Hassan i ett eget steg.

## Fallback om RDT dröjer (kort kollat 2026-12-14)
- **Malmö:** öppen ArcGIS-tjänst `gis.malmo.se/arcgis/rest/services/FGK/Parkster/MapServer`. Lager 0 "Parkeingsavgifter" (linje: taxa, boendeområdeskod, antal platser, typ av parkering) och lager 1 "Miljöparkeringar" (tid, dag). **Inga förbud eller maxtider**, ingen licenstext angiven (fråga Malmö stad innan vi bygger på den). Tjänsten ligger under kommunens "fgkdb ltf", alltså samma LTF-data som RDT.
- **Norge:** Parkeringsregisteret (Statens vegvesen) har öppet API, men gäller inte Sverige.
- **Göteborg, Uppsala, Linköping:** inget öppet API för gatuparkering hittat i sökning. Skyltfoto är basen där.
- Slutsats: Stockholm stad (klart) + Malmö taxor (möjligt, begränsat) är det enda öppna. Allt annat kräver RDT.

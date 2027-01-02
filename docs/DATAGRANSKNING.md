# Datagranskning: stadens parkeringsdata (ptillaten)

Granskad 2026-12-11 på **hela datamängden** från Stockholms stad (`openparking.stockholm.se/LTF-Tolken/v1/ptillaten/all`, 20 195 poster, 19,6 MB, hämtad av Hassan). Stadens API har ingen fältdokumentation (hjälpsidan listar bara endpoints), så varje tolkning nedan är härledd ur datat själv och har ett bevis eller är markerad som antagande.

Koden: `packages/core/src/ltf-interpret.ts` (tolkningen), `ltf.ts` (regler per gata), `ltf-audit.ts` (granskningen). Test: `packages/core/test/ltf-fulldata.test.ts` kör alla 20 195 poster (fixture `test/fixtures/ptillaten-all-2026-12-11.json.gz`). Varje måndag hämtar GitHub Actions (`.github/workflows/ltf-audit.yml`) färsk data och kör `scripts/audit-ltf.ts`; nya taxatexter eller nya fältkombinationer får den att falla.

## Princip
Varje post får en uttrycklig tolkning eller blir **okänd**. Okänd skapar aldrig en regel; gatan blir gul ("Vi behöver kontrollera skylten") och användaren ombeds fota skylten. Inget gissas åt något håll.

## Tolkningarna (alla poster)
| Typ | Poster | Villkor | Betydelse | Bevis |
|---|---|---|---|---|
| service | 9 101 | START_WEEKDAY + tider, slut < start | Tillåtet från start till slut en vecka senare, alltså **förbjudet slut..start den veckodagen** (Servicetid) | Stadens egen text i OTHER_INFO ("Servicetid onsdag 08:00–16:00") stämmer exakt med detta i 9 885 av 9 887 poster (99,98 %). Testet kontrollerar det för alla. De 2 som inte stämmer är okända. |
| ban | 2 | Tidsreglerat parkerings-/stoppförbud, veckodag + start..slut (slut > start) | Förbjudet start..slut den dagen | Typens namn. 2 av 2 med servicetext stämmer. Få poster, hålls separat. |
| purpose | 1 558 | Platstyp 7, 17, 18, 20, 22, eller ett beslut som säger ändamålsplats | Lastplats, på-/avstigning, taxi eller skolelever: **vanliga bilar får INTE stå där under tiderna.** Exakta tider ur beslutet. | Se "Rättelsen 2027-01-02". |
| decision | 1 913 | Vanlig parkering där datan utelämnar något ur beslutet | Reglerna (tidsgräns, städtid, tillåtna tider) kommer från beslutet i stället för från datan. | Se "Rättelsen 2027-01-02". |
| window | 1 182 | Dagtyp + tid utan servicetext, på vanliga och reserverade platser | Tiden då bestämmelsen (avgift, tidsgräns, reserverad plats) gäller. **Förbjuder aldrig.** | Se "Dagtyp + tid" nedan. |
| plain | 6 352 | Inga tider | Gäller hela tiden. Priset kommer från PARKING_RATE. | – |
| unknown | 87 (0,43 %) | Se nästa tabell | Ingen regel, gatan blir gul | – |

### Okända (87 poster, flaggas gula; 194 före rättelsen 2027-01-02)
Före rättelsen: dagtyp utan tid (105), platstyp 17, 18, 20, 22 (54, nu ändamålsplatser), veckodag + tid med slut >= start utan förklaring (≈25), servicetext som inte stämmer med tiderna (2), övriga enstaka. En ny orsak får granskningen att falla.

## Fälten
| Fält | Finns i | Betydelse och användning |
|---|---|---|
| VF_PLATS_TYP | 20 002 | Platstyp. 15 kända texter, plus koderna 7 (1 495 poster), 17, 18, 20, 22 (54 poster) som är **ändamålsplatser** (rättat 2027-01-02, tidigare läst som P-avgift). Saknas i 193. |
| VEHICLE | 20 195 | fordon (16 804), rörelsehindrade, motorcykel, cykel, beskickningsfordon, buss, personbil, utryckningsfordon, moped, lastbil. Styr vilka platser en användare får använda (`vehicle.ts`). |
| PARKING_RATE | 20 195 | Fri text, **bara 11 olika** (före "Boende:"-svansen). Alla läggs in som tabell. Se nedan. |
| START_WEEKDAY, START_TIME, END_TIME | 10 115 / 13 533 | Se tabellen ovan. Tid som heltal hhmm (600 = 06:00, 2400 = 24:00). |
| DAY_TYPE | 5 256 | "vardag utom vardag före sön- och helgdag" (3 977), "vardag före sön- och helgdag" (1 183, inkl. lördag), "sön- och helgdag" (90), "vardag" (6). Läses mot svensk helgdagskalender. |
| ODD_EVEN | 397 | "jämna veckor"/"udda veckor": posten gäller bara de veckorna (ISO-veckonummer). **Antagande:** ISO-vecka, ej verifierat mot staden. Strukturen stämmer med texten "utom under tiden udda veckor 1 maj–31 oktober" (vinter: varje vecka, sommar: varannan). |
| START_MONTH/DAY, END_MONTH/DAY | 10 995 | Säsong, t.ex. 1 nov–15 maj (5 119) och 16 maj–31 okt (5 090). Gäller per datum, även över månadsskifte. |
| MAX_HOURS / MAX_MINUTES / MAX_DAYS | 321 / 155 / 4 | Tidsgräns. Alla tre läses nu (tidigare bara timmar). Gäller i postens tidsfönster. |
| VALID_FROM / VALID_TO | 20 195 / 78 | Giltighet. 78 poster slutar i framtiden (till 2027-11): de slutar gälla då. |
| OTHER_INFO | 15 445 | Fri text, nästan alltid "Servicetid …". Används som kontroll mot tiderna, inte som källa. |
| STREET_NAME | 19 939 | Gatunamn. Saknas i 256 poster (de används inte för matchning). |
| ADDRESS | 20 195 | **Alltid "<Adress saknas>"** i hela datamängden. Går inte att använda. |
| VF_METER, VF_PLATSER, EXTENT_NO, FID, CITATION, RDT_URL, PARKING_DISTRICT, CITY_DISTRICT | – | Metadata (längd, antal platser, id, beslutsnummer, länk till Transportstyrelsens beslut, områden). Används inte för regler. RDT_URL kan användas för att visa källan. |

### Taxatexter (alla 11)
taxa 1 (55 kr/tim dygnet runt), 2 (31 kr/tim vardagar 7–21, dag före helgdag och helgdag 9–19, 20 kr/tim övrig tid), 3 (20 kr/tim vardagar 7–19, 15 kr/tim dag före helgdag 11–17), 4 (10 kr/tim vardagar 7–19 och dag före helgdag 11–17), 5 (5 kr/tim vardagar 7–19), 11 (13,75 kr/tim, **tider saknas i texten, vi antar dygnet runt och flaggar gult**), 12, 13, 14, 15 (se `RATES` i `ltf-interpret.ts`) och "avgiftsfri". Allt annat blir "förstås inte" (gult).

### Dagtyp + tid (det som orsakade felet)
25,5 % av posterna (5 151) har dagtyp + tid. De tolkades förut som "man får bara stå här dessa tider", alltså förbud resten av tiden. Det stämmer inte: tiderna är de tider bestämmelsen gäller (matchar avgiftstiden i taxatexten för 95 % av typ "P Avgift, boende" och 64 % av typ 7). **Kvarstående osäkerhet:** i resten av typ 7 skiljer sig tiden från taxatexten (t.ex. fönster 7–19 mot taxa 2:s 7–21). Därför används aldrig fönstret för pris, bara för tidsgräns; priset kommer alltid från PARKING_RATE.

## Före och efter (842 slumpade gatupunkter, hela staden, 11 dec)
| | Före | Efter |
|---|---|---|
| Andel av veckan som visas förbjuden i snitt | 27,7 % | 3,9 % (sommar: 24,8 % → 1,2 %) |
| Gatupunkter som alltid visades förbjudna | 131 (15,6 %) | 0 |
| Gatupunkter där förbudssvaret ändras | – | 249 (30 %) |
| Gatupunkter där pris/avgiftstid ändras | – | 302 (36 %) |
| Gula (kan inte tolka, fota skylt) | 0 | 10 (1,2 %) |

## Vad datan inte innehåller (och hur svaret visar det)
- **Förbudsskyltar.** ptillaten visar var och när man får stå. Stoppförbud/parkeringsförbud finns bara som 13 + enstaka "tidsreglerat"-poster. Förbud finns i Transportstyrelsens RDT (vi väntar på tillgång). Svaret säger därför på varje skärm: "Stadens data visar var och när man får stå, men inte förbudsskyltar. Kontrollera alltid skyltarna på plats." Skyltfotot (AI + regelmotor) är kontrollen.
- **Adress per post** (alltid "saknas"), **sida av gatan** (bara linjegeometri), **tillfälliga skyltar** (byggarbeten, evenemang), **privata ytor**, **andra kommuner**, **boendeparkeringens områdesgränser** och vem som har tillstånd.
- **ODD_EVEN:s exakta definition** (antas vara ISO-vecka).
- **Delar av besluten** (tidsgränser, städtid, tillåtna tider): se "Rättelsen 2027-01-02".
- **Gatumatchning**: appen slår ihop poster inom 3 m från närmaste punkt, vilket kan blanda sidor/sträckor. **Inte mätt än**, nästa steg i granskningen.

## Rättelsen 2027-01-02: jämförelse mot stadens egna beslut
Hassan stod på Repslagargatan där skylten förbjuder parkering 7–19 (11–17), men appen sa ja. Platsen är en lastplats (beslut 0180 2026:03387). Därför har alla 6 758 beslut bakom de vanliga platserna i datan hämtats från Svensk trafikföreskriftssamling och jämförts med appens svar, dag för dag under ett år.

| Fel i appens svar (före rättelsen) | Beslut |
|---|---|
| Lastplatser och andra ändamålsplatser lästa som vanlig parkering (542 gator) | 1 399 |
| Tidsgräns i beslutet men inte i datan ("högst 2 tim") | 554 |
| Grönt under en städtid, ett vinterförbud eller en tid då platsen inte är tillåten | cirka 200 |
| Tidsgränsen gäller andra tider än appen sa | 110 |
| Rött när beslutet säger ja | 6 |
| Går inte att läsa maskinellt, visas gult | 12 |

Samma beslut kan ha flera fel: 735 vanliga beslut (452 gator) rättas ur tabellen. 4 562 av 6 758 beslut stämde redan. Bland "P Avgift, boende", den vanligaste typen, stämde 3 670 av 3 722.

Tabellen `packages/core/src/ltf-decisions.ts` innehåller alla ändamålsplatser och alla beslut där datan inte räcker. Övriga beslut stämmer med datan. Beslut som inte går att läsa maskinellt ger gult. Ett beslut som är nyare än tabellen ger gult när platstypen ofta saknar tidsgräns i datan, och en ny ändamålsplats är röd under sin tid och gul annars.

**GPS nära en lastplats:** när telefonens felmarginal inte kan skilja lastplatsen från platsen bredvid blir svaret gult.

**Skärmen:** vyn för pågående parkering visade grönt "Du får stå här" så fort det fanns en tid att flytta bilen, även under ett förbud. Nu följer färgen samma svar som reglerna (`parkVerdict`).

**Kvar: förbuden.** Rena parkerings- och stoppförbud finns inte i ptillaten. Ett stickprov på 269 av stadens cirka 37 400 gällande beslut gav ungefär 27 %, alltså i storleksordningen 10 000 förbud. De går att hämta från RDT:s SOAP-tjänst (`rdtws/ExternalWebservice.asmx`, 7 484 delresultat för kommunkod 0180), och varje besluts sida hos Transportstyrelsen innehåller sträckan med koordinater (SWEREF 99 TM).

## Så uppdaterar man
**Besluten (när staden har nya):**
1. `python3 scripts/rdt/hamta_beslut.py ptillaten-all.json beslut/` (hämtar bara det som saknas)
2. `python3 scripts/rdt/tolka_beslut.py beslut/ beslut.json` (skriver ut det som inte gick att läsa)
3. `npx tsx scripts/rdt/jamfor-beslut.ts ptillaten-all.json beslut.json --skriv`

**Stadens data:**
1. Hämta ny fil: `Invoke-WebRequest "https://openparking.stockholm.se/LTF-Tolken/v1/ptillaten/all?outputFormat=json" -OutFile ptillaten-all.json`
2. `npx tsx scripts/audit-ltf.ts ptillaten-all.json`
3. Nya taxatexter/kombinationer: undersök, lägg till i `ltf-interpret.ts`, uppdatera fixturen och siffrorna här.

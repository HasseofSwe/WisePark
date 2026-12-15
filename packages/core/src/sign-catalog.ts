/**
 * WisePark's sign catalogue: every sign and plate that matters for parking,
 * with its legal meaning (Vägmärkesförordningen 2007:90, Trafikförordningen
 * 1998:1276, as Transportstyrelsen describes them), how the AI writes it in the
 * transcription, and what the engine (sign-engine.ts) does with it.
 *
 * Anything not in this list cannot become an answer: the engine asks for a new
 * photo or says exactly what is missing. Tests check that every entry has bank
 * cases (test/sign-bank) and that the read-sign prompt mentions it.
 */

export type Handling =
  /** gives rules (allowed / ban / fee / limit) */
  | "regel"
  /** reserves the place for a vehicle kind or purpose */
  | "reservation"
  /** a condition on the main sign (time, fee, limit, area) */
  | "villkor"
  /** shown, changes nothing */
  | "info"
  /** the photo cannot show what decides it: the engine says exactly what is missing */
  | "saknas";

export interface CatalogEntry {
  /** Official code ("E19") or our name for plates without one. */
  code: string;
  name: string;
  /** Legal meaning, short Swedish. */
  meaning: string;
  /** What WisePark answers. */
  handling: Handling;
  /** How the AI transcribes it (field = value), also checked against the read-sign prompt. */
  ai: string;
}

export const CATALOG: CatalogEntry[] = [
  // ---- main signs
  { code: "E19", name: "Parkering", handling: "regel", ai: 'type "parkering"',
    meaning: "Parkering är tillåten. Tilläggstavlor anger tider, avgift, tidsgräns och för vilka fordon. Högst 24 timmar i följd på vardagar (gäller även allmän väg) om inget annat anges." },
  { code: "E20", name: "Områdesmärke (zon)", handling: "villkor", ai: "zone true",
    meaning: "Skylten i rektangeln gäller i hela området tills märket Slut på område." },
  { code: "E21", name: "Slut på område", handling: "info", ai: 'type "zon_slut"',
    meaning: "Zonens bestämmelser upphör." },
  { code: "E22", name: "Busshållplats", handling: "regel", ai: 'type "busshallplats"',
    meaning: "Hållplats för linjetrafik. Där får man inte parkera (TrF 3 kap. 53 §)." },
  { code: "E23", name: "Taxi", handling: "reservation", ai: 'type "taxi"',
    meaning: "Uppställningsplats för taxi. Andra fordon får inte parkera där." },
  { code: "C35", name: "Förbud mot att parkera fordon", handling: "regel", ai: 'type "parkeringsforbud"',
    meaning: "Rund blå skylt, röd kant, ett snedstreck. Parkering förbjuden, stannande tillåtet." },
  { code: "C36", name: "Förbud mot att parkera fordon på dag med udda datum", handling: "regel", ai: 'type "forbud_udda_datum"',
    meaning: "Parkeringsförbud på udda datum. Samma regler som C35." },
  { code: "C37", name: "Förbud mot att parkera fordon på dag med jämnt datum", handling: "regel", ai: 'type "forbud_jamna_datum"',
    meaning: "Parkeringsförbud på jämna datum. Samma regler som C35." },
  { code: "C38", name: "Datumparkering", handling: "saknas", ai: 'type "datumparkering"',
    meaning: "Jämna datum förbud på sidan med jämna husnummer, udda datum på sidan med udda. Svaret beror på gatusidan, som inte syns på bilden." },
  { code: "C39", name: "Förbud mot att stanna och parkera fordon", handling: "regel", ai: 'type "stoppforbud"',
    meaning: "Rund blå skylt, röd kant, kryss. Förbjudet att stanna och parkera." },
  { code: "C40", name: "Plats för visst ändamål", handling: "reservation", ai: 'type "andamalsplats"',
    meaning: "Platsen får bara användas för ändamålet på tavlan, t.ex. Lastplats (på- och avlastning av gods)." },
  { code: "C45", name: "Särskilda bestämmelser för stannande och parkering", handling: "saknas", ai: 'type "sarskilda_villkor"',
    meaning: "Skylt med egna villkor i en inre ruta. Svaret beror på villkoren; okända villkor ger inget svar." },
  { code: "E30", name: "Särskilda bestämmelser för parkering", handling: "saknas", ai: 'type "sarskilda_villkor"',
    meaning: "P-skylt med egna villkor i en inre ruta. Okända villkor ger inget svar." },
  { code: "C41", name: "Slut på ändamålsplats", handling: "info", ai: 'type "slut_plats"',
    meaning: "Ändamålsplatsen (C40) upphör. Märket ger ingen egen regel." },
  { code: "C42", name: "Vändplats", handling: "regel", ai: 'type "vandplats"',
    meaning: "Plats avsedd för vändning. Parkering är förbjuden; är C39 infogat är även stannande förbjudet." },
  { code: "C43", name: "Slut på vändplats", handling: "info", ai: 'type "slut_plats"',
    meaning: "Vändplatsen (C42) upphör. Märket ger ingen egen regel." },
  { code: "E27", name: "Nöduppställningsplats", handling: "regel", ai: 'type "noduppstallning"',
    meaning: "Plats där fordon får ställas upp vid haveri eller motorstopp. Andra får inte parkera där." },
  // ---- plates
  { code: "T1", name: "Vägsträckas längd", handling: "saknas", ai: 'text_kind "straeckans_langd"',
    meaning: "Skylten gäller bara en viss sträcka (t.ex. 50 m) från stolpen. Bilden visar inte var du står: svaret blir gult." },
  { code: "T2", name: "Avstånd", handling: "saknas", ai: 'text_kind "straeckans_langd"',
    meaning: "Avståndet från tavlan till det skylten avser. Bilden visar inte var du står: svaret blir gult." },
  { code: "T5", name: "Totalvikt", handling: "saknas", ai: 'text_kind "totalvikt"',
    meaning: "Skylten gäller bara fordon över angiven totalvikt. WisePark vet inte bilens vikt: svaret blir gult." },
  { code: "T-OVRIGA", name: "Tavlor utan parkeringsbetydelse (T3, T4, T9, T10, T13–T15, T23, T25)", handling: "info", ai: 'type "annat"',
    meaning: "Tavlor om väjningsplikt, fri bredd, nedsatt syn/hörsel, tunnelkategori och servering. De påverkar inte parkering och ignoreras." },
  { code: "T6", name: "Tidsangivelse", handling: "villkor", ai: "times (plain/paren/red, day)",
    meaning: "Svart tid vardagar utom dag före sön- och helgdag, (tid) dag före sön- och helgdag, röd tid sön- och helgdagar. Tid över midnatt: delen efter midnatt hör till startdagen. Tiderna gäller skylten och villkoren på tavlan." },
  { code: "T6-dag", name: "Tidsangivelse med veckodag", handling: "villkor", ai: 'times day "mon".."sun"',
    meaning: "\"Fred 0–6\": gäller den veckodagen, även om den är helgdag." },
  { code: "T6-datum", name: "Datumperiod", handling: "villkor", ai: "date_from / date_to",
    meaning: "\"1 nov–15 maj\": gäller bara under perioden." },
  { code: "T7", name: "Rörelsehindrade med särskilt tillstånd", handling: "reservation", ai: 'vehicles "rorelsehindrad"',
    meaning: "Platsen är bara för fordon med parkeringstillstånd för rörelsehindrade." },
  { code: "T8", name: "Fordonstyp (symboltavla)", handling: "reservation", ai: 'vehicles "lastbil"/"buss"/"motorcykel"/"moped"/"husbil"/"personbil"',
    meaning: "Under P: platsen är bara för den fordonstypen. Under förbud: förbudet gäller bara den fordonstypen." },
  { code: "T8-undantag", name: "Gäller ej / utom", handling: "villkor", ai: "vehicles_except true",
    meaning: "Fordonen på tavlan är undantagna från skylten." },
  { code: "T11", name: "Utsträckning (pil)", handling: "villkor", ai: 'arrow "borjar"/"fortsatter"/"slutar"',
    meaning: "Dubbelpil: gäller åt båda hållen. Pil nedåt: slutar vid stolpen. Pil åt ett håll: gäller bara åt det hållet. Enkelpil och slutpil ger gult svar eftersom bilden inte visar var du står." },
  { code: "T16", name: "Avgift", handling: "villkor", ai: "fee true",
    meaning: "Avgift ska betalas när skylten gäller." },
  { code: "T17", name: "P-skiva", handling: "villkor", ai: "disc true",
    meaning: "P-skiva ska användas. Tidsgränsen räknas från ankomsttiden på skivan." },
  { code: "T18", name: "Tidsbegränsning", handling: "villkor", ai: "max_minutes",
    meaning: "Högsta tillåtna parkeringstid, t.ex. 2 tim." },
  { code: "T19", name: "Boende", handling: "info", ai: "boende_area",
    meaning: "Boende med tillstånd för området får parkera på särskilda villkor. Andra följer skylten." },
  { code: "T20", name: "Parkeringsbiljett", handling: "villkor", ai: 'text_kind "biljett"',
    meaning: "Parkeringen är avgiftsfri, men en parkeringsbiljett ska användas. Visas som not, inte som avgift." },
  { code: "T21", name: "Uppställningssätt", handling: "info", ai: 'type "tillaggstavla" utan villkor',
    meaning: "Hur fordonet ska ställas (vinkel, längs kanten). Ändrar inte om man får stå." },
  { code: "T22", name: "Text", handling: "villkor", ai: 'text_kind "utanfor_markerad_plats"/"servicetid"/"annan"',
    meaning: "Fri text. Kända texter: Utanför markerad plats (förbudet gäller bara utanför rutorna), Städning/Servicetid. Okänd text som kan ändra svaret ger inget svar." },
  { code: "TILLSTAND", name: "Tillstånd erfordras", handling: "saknas", ai: 'text_kind "tillstand"',
    meaning: "Bara den som har tillstånd får parkera. WisePark kan inte se om du har det: svaret blir gult, aldrig grönt, med tavlans övriga villkor som gäller om du har tillstånd." },
  { code: "BESOKANDE", name: "Endast besökande (ort/fastighet)", handling: "saknas", ai: 'text_kind "besokande"',
    meaning: "Platsen är bara för besökare till angiven ort eller fastighet. Svaret blir gult, aldrig grönt." },
  { code: "T24", name: "Laddplats", handling: "reservation", ai: 'vehicles "laddande_elbil"',
    meaning: "Bara fordon som laddas från ett externt uttag får parkera, och bara medan de laddas." },
  { code: "LASTPLATS", name: "Lastplats (text)", handling: "reservation", ai: 'vehicles "lastplats"',
    meaning: "Bara för på- och avlastning av gods när tavlan säger." },
  { code: "GUL-FORBUD", name: "Gul tavla med förbudssymbol (Stockholm)", handling: "regel", ai: 'ban_symbol "parkeringsforbud"/"stoppforbud"',
    meaning: "Stockholms gula tavla under P, t.ex. \"Fred 0–6\": ett eget förbud för alla fordon de tiderna (oftast städning)." },
  { code: "BETALINFO", name: "Betalningsinformation", handling: "info", ai: 'type "betalinfo"',
    meaning: "Betala P, p-automat, Taxa 3, Klass I, telefonnummer. Ingen regel; avgiften kommer från tavlan Avgift." },
];

/** Short coverage line for Hassan / the app ("29 skyltar och tavlor"). */
export function catalogSummary(): string {
  const n = CATALOG.length;
  const byHandling = CATALOG.reduce<Record<string, number>>((a, e) => ((a[e.handling] = (a[e.handling] ?? 0) + 1), a), {});
  return `${n} skyltar och tavlor (${Object.entries(byHandling).map(([k, v]) => `${v} ${k}`).join(", ")})`;
}

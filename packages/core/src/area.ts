/**
 * Which municipality a place is in, from the phone's reverse geocoder (city / postal town).
 * Our street rules only cover Stockholm stad (LTF-Tolken), so when there is no data and the
 * place is clearly in another municipality we say so instead of "no street parking here".
 */

/** Other municipalities in Stockholm county and their common postal towns -> municipality. */
const OTHER: Record<string, string> = {
  "solna": "Solna", "bromma flygplats": "Solna", "sundbyberg": "Sundbyberg", "lidingö": "Lidingö",
  "nacka": "Nacka", "saltsjö-boo": "Nacka", "nacka strand": "Nacka", "saltsjöbaden": "Nacka", "älta": "Nacka",
  "danderyd": "Danderyd", "djursholm": "Danderyd", "stocksund": "Danderyd", "täby": "Täby",
  "huddinge": "Huddinge", "segeltorp": "Huddinge", "kungens kurva": "Huddinge", "trångsund": "Huddinge", "skogås": "Huddinge",
  "botkyrka": "Botkyrka", "tumba": "Botkyrka", "tullinge": "Botkyrka", "norsborg": "Botkyrka", "hallunda": "Botkyrka",
  "södertälje": "Södertälje", "järfälla": "Järfälla", "jakobsberg": "Järfälla", "järfälla kommun": "Järfälla",
  "sollentuna": "Sollentuna", "upplands väsby": "Upplands Väsby", "vallentuna": "Vallentuna",
  "österåker": "Österåker", "åkersberga": "Österåker", "värmdö": "Värmdö", "gustavsberg": "Värmdö",
  "tyresö": "Tyresö", "haninge": "Haninge", "handen": "Haninge", "västerhaninge": "Haninge", "nynäshamn": "Nynäshamn",
  "ekerö": "Ekerö", "norrtälje": "Norrtälje", "sigtuna": "Sigtuna", "märsta": "Sigtuna", "salem": "Salem",
  "rönninge": "Salem", "nykvarn": "Nykvarn", "upplands-bro": "Upplands-Bro", "kungsängen": "Upplands-Bro", "vaxholm": "Vaxholm",
};

/**
 * The municipality name if the place is clearly outside Stockholm stad, else null
 * (inside Stockholm, or unknown). Pass the geocoder's city and sub-region.
 */
export function outsideStockholm(city?: string | null, subregion?: string | null): string | null {
  for (const raw of [city, subregion]) {
    const k = (raw ?? "").toLowerCase().replace(/s? kommun$/, "").trim();
    if (!k) continue;
    if (k === "stockholm" || k === "stockholms") return null;
    if (OTHER[k]) return OTHER[k];
  }
  return null;
}

/**
 * Integritetspolicy and användarvillkor shown in the app (Konto → Om WisePark).
 * Plain facts about what the app does today. Have a lawyer read them before
 * the public launch, and keep them in step with the code when features change.
 */
import type { Lang } from "./i18n";

/** Who is responsible for the data (personuppgiftsansvarig). */
export const COMPANY = "Kashei AB";
/** Contact address shown in the texts; null = only the in-app form. */
export const SUPPORT_EMAIL: string | null = "kontakt@wisepark.se";
export const LEGAL_UPDATED = "2026-12-06";

export type LegalDoc = { title: string; sections: { h: string; p: string[] }[] };

const contactSv = SUPPORT_EMAIL ? `Mejla ${SUPPORT_EMAIL} eller använd "Skicka feedback" under Konto → Om WisePark.` : `Använd "Skicka feedback" under Konto → Om WisePark.`;
const contactEn = SUPPORT_EMAIL ? `Email ${SUPPORT_EMAIL} or use "Send feedback" under Account → About WisePark.` : `Use "Send feedback" under Account → About WisePark.`;

const privacySv: LegalDoc = {
  title: "Integritetspolicy",
  sections: [
    { h: "Vem ansvarar", p: [`WisePark drivs av ${COMPANY}, som är personuppgiftsansvarig för uppgifterna nedan.`, contactSv] },
    { h: "Vad vi sparar", p: [
      "Registreringsnummer, fordonstyp och tillstånd (t.ex. boendeparkering, PRH) som du lägger in.",
      "Dina sparade platser, inställningar och dina parkeringar (gata, tid, plats och vad appen svarade).",
      "E-postadress om du loggar in. Utan inloggning får telefonen ett anonymt konto.",
      "Den här informationen sparas på telefonen och säkerhetskopieras i vår databas hos Supabase i Stockholm (EU), så att du får tillbaka den om du byter telefon.",
      "Foton av skyltar sparas bara på telefonen.",
      "Om appen kraschar sparas en felrapport (feltext, skärm, appversion och telefonmodell) så att vi kan rätta felet.",
      "Om du skickar feedback sparas meddelandet och, om du skriver den, din e-post för svar.",
    ] },
    { h: "Din plats", p: [
      "Appen använder din plats för att visa reglerna där du står, för att se när du kör iväg och, om du slagit på det, för att märka när du parkerat.",
      "Platsen i bakgrunden används bara på telefonen. Platsen för en parkering sparas i din historik.",
    ] },
    { h: "Tjänster vi använder", p: [
      "Stockholms stads öppna parkeringsdata (regler för gatan där du står). Telefonen frågar direkt med platsen.",
      "OpenStreetMap (karta, avstånd till övergångsställen) och Photon/Komoot (adressök). De får platsen eller adressen du söker på.",
      "Anthropic (USA): när du fotar en skylt eller ett tillstånd skickas bilden dit för att läsa texten. Bilden sparas inte hos oss, bara vad som lästes ut.",
      "Expo (USA) för att leverera notiser till telefonen.",
      "Din parkeringsapp (t.ex. EasyPark eller Parkster) öppnas när du väljer att betala. Vi skickar inga uppgifter dit och ser aldrig dina betalningar.",
    ] },
    { h: "Hur länge", p: [
      "Parkeringar sparas i två år och tas sedan bort automatiskt. Allt annat sparas tills du tar bort det eller raderar kontot.",
    ] },
    { h: "Dina rättigheter", p: [
      "Du kan när som helst ladda ner dina uppgifter (Konto → Ladda ner mina uppgifter), ändra eller ta bort dem i appen, och radera allt (Konto → Radera).",
      "Du kan också klaga hos Integritetsskyddsmyndigheten (IMY).",
    ] },
    { h: "Det vi inte gör", p: ["Vi säljer inte dina uppgifter, visar ingen reklam och sparar inga kortuppgifter."] },
  ],
};

const privacyEn: LegalDoc = {
  title: "Privacy policy",
  sections: [
    { h: "Who is responsible", p: [`WisePark is run by ${COMPANY}, the data controller for the data below.`, contactEn] },
    { h: "What we keep", p: [
      "Licence plates, vehicle type and permits (e.g. residents' parking, disabled permit) that you enter.",
      "Your saved places, settings and your parkings (street, time, place and what the app answered).",
      "Your email if you sign in. Without signing in, the phone gets an anonymous account.",
      "This is stored on the phone and backed up in our database at Supabase in Stockholm (EU), so you get it back if you change phones.",
      "Sign photos stay on the phone.",
      "If the app crashes, an error report (error text, screen, app version and phone model) is saved so we can fix it.",
      "If you send feedback, the message is saved and, if you enter it, your email for a reply.",
    ] },
    { h: "Your location", p: [
      "The app uses your location to show the rules where you are, to notice when you drive off and, if you turn it on, to notice when you have parked.",
      "Background location is only used on the phone. The place of a parking is saved in your history.",
    ] },
    { h: "Services we use", p: [
      "Stockholm city's open parking data (rules for the street you are on). The phone asks directly with the location.",
      "OpenStreetMap (map, distance to crossings) and Photon/Komoot (address search). They get the location or the address you search for.",
      "Anthropic (USA): when you photograph a sign or a permit, the photo is sent there to read the text. We do not keep the photo, only what was read.",
      "Expo (USA) to deliver notifications to the phone.",
      "Your parking app (e.g. EasyPark or Parkster) opens when you choose to pay. We send no data there and never see your payments.",
    ] },
    { h: "How long", p: ["Parkings are kept for two years and then removed automatically. Everything else is kept until you remove it or delete the account."] },
    { h: "Your rights", p: [
      "You can download your data at any time (Account → Download my data), change or remove it in the app, and delete everything (Account → Delete).",
      "You can also complain to the Swedish Authority for Privacy Protection (IMY).",
    ] },
    { h: "What we don't do", p: ["We do not sell your data, show ads or store card details."] },
  ],
};

const termsSv: LegalDoc = {
  title: "Användarvillkor",
  sections: [
    { h: "Tjänsten", p: [`WisePark (${COMPANY}) visar parkeringsregler, räknar ut när du måste flytta bilen och påminner dig. Appen är gratis under testperioden.`] },
    { h: "Skyltarna gäller alltid", p: [
      "Svaren bygger på Stockholms stads data, dina egna inställningar och, om du fotar en skylt, vad appen läser på skylten. Skyltarna på plats gäller alltid före appen.",
      "Kontrollera alltid skyltarna innan du lämnar bilen. Du ansvarar själv för var och hur du parkerar.",
    ] },
    { h: "Betalning", p: ["WisePark tar inte betalt för parkering. Du betalar i din egen parkeringsapp, enligt dess villkor."] },
    { h: "Ansvar", p: [
      `${COMPANY} ansvarar inte för parkeringsavgifter, felparkeringsavgifter eller andra kostnader, om inte annat sägs uttryckligen i appen.`,
      "Påminnelser kan utebli om telefonen är avstängd, saknar nät eller om notiser eller plats är avstängda.",
    ] },
    { h: "Ditt konto", p: ["Du kan använda appen utan att logga in. Du kan radera ditt konto och alla uppgifter när du vill under Konto."] },
    { h: "Ändringar", p: ["Vi kan ändra villkoren. Större ändringar visas i appen innan de gäller."] },
    { h: "Kontakt", p: [contactSv] },
  ],
};

const termsEn: LegalDoc = {
  title: "Terms of use",
  sections: [
    { h: "The service", p: [`WisePark (${COMPANY}) shows parking rules, works out when you must move the car and reminds you. The app is free during the test period.`] },
    { h: "The signs always apply", p: [
      "Answers are based on Stockholm city's data, your own settings and, if you photograph a sign, what the app reads on it. The signs on site always take precedence over the app.",
      "Always check the signs before you leave the car. You are responsible for where and how you park.",
    ] },
    { h: "Payment", p: ["WisePark does not charge for parking. You pay in your own parking app, under its terms."] },
    { h: "Liability", p: [
      `${COMPANY} is not liable for parking fees, parking fines or other costs, unless the app expressly says otherwise.`,
      "Reminders may not arrive if the phone is off, has no network, or if notifications or location are turned off.",
    ] },
    { h: "Your account", p: ["You can use the app without signing in. You can delete your account and all data at any time under Account."] },
    { h: "Changes", p: ["We may change these terms. Larger changes are shown in the app before they apply."] },
    { h: "Contact", p: [contactEn] },
  ],
};

export function legalDoc(kind: "privacy" | "terms", lang: Lang): LegalDoc {
  return kind === "privacy" ? (lang === "sv" ? privacySv : privacyEn) : lang === "sv" ? termsSv : termsEn;
}

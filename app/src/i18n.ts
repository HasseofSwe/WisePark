/**
 * Translations. Add a language by adding a dictionary with the same keys.
 * Arabic (right-to-left) is planned: keep layouts free of hard left/right.
 */
import { createContext, useContext } from "react";
import { getLocales } from "expo-localization";

export type Lang = "sv" | "en";
export const LANGS: { id: Lang; label: string }[] = [
  { id: "sv", label: "Svenska" },
  { id: "en", label: "English" },
];

const sv = {
  "tab.home": "Karta",
  "tab.active": "Pågående",
  "tab.places": "Platser",
  "tab.account": "Konto",
  "common.cancel": "Avbryt",
  "common.back": "Tillbaka",
  "common.save": "Spara",
  "common.close": "Stäng",
  "common.demo": "Demoläge: påhittade regler",
  "common.checkSigns": "Kontrollera alltid skyltarna på plats.",
  "status.watching": "Bevakar",
  "status.idle": "Redo",

  "home.youAreAt": "Du står vid",
  "home.locating": "Letar efter din plats …",
  "home.noLocation": "Tillåt plats för att se reglerna där du står.",
  "home.allowLocation": "Tillåt plats",
  "home.iParked": "Jag har parkerat",
  "home.freeNow": "Gratis just nu",
  "home.paidNow": "Avgift {price} kr/tim just nu",
  "home.notAllowed": "Parkering inte tillåten nu",
  "home.uncertain": "Osäker plats. Läs skylten.",
  "home.pdisc": "Digital P-skiva",
  "home.pdiscSub": "Rätt tid att ställa in och påminnelse",
  "home.seasonal": "Säsongsvarningar",
  "home.refresh": "Uppdatera",
  "home.atPlace": "Du är vid {place}",
  "home.dayRed": "Idag gäller röda tider (söndag/helgdag).",
  "home.dayBeforeRed": "Idag gäller tider inom parentes (dag före helgdag).",

  "zone.mayPark": "Du får stå här",
  "zone.mayNotPark": "Du får inte stå här nu",
  "zone.free": "Gratis just nu.",
  "zone.paid": "{zone}: {price} kr/tim · 1 tim ≈ {cost} kr",
  "zone.paidStarts": "Avgift börjar om {in}",
  "zone.deadline": "{reason} om {in}",
  "zone.moveBy": "Flytta senast {time} · {reason}",
  "zone.pay": "Betala i {app} · {zone}",
  "zone.payPick": "Betala i din parkeringsapp",
  "zone.payHint": "Öppnar {app} och påminner dig innan tiden går ut.",
  "zone.yourApp": "din app",
  "zone.changeApp": "Byt app",
  "zone.watchOnly": "Bara bevaka och påminn mig",
  "zone.watch": "Bevaka och påminn mig",
  "zone.demoPay": "Testa låtsasbetalning",
  "zone.reminders": "Påminnelser",
  "zone.retry": "Försök igen",
  "zone.uncertainBody": "Vi startar ingen betalning när vi är osäkra. Läs skylten på plats.",

  "active.title": "Pågående parkering",
  "active.none": "Ingen pågående parkering",
  "active.noneSub": "Tryck på \"Jag har parkerat\" på kartan när du ställt bilen.",
  "active.left": "kvar till {time}",
  "active.since": "sedan {time}",
  "active.paidIn": "Betald i {app}",
  "active.watching": "Bevakas",
  "active.remind": "Vi påminner dig",
  "active.remindNone": "Inga tider att påminna om just nu.",
  "active.notifOff": "Påminnelser är avstängda. Tillåt notiser för att få dem.",
  "active.extend": "Öppna {app}",
  "active.stop": "Avsluta parkering",
  "active.simulate": "Testa: simulera att du kör iväg",
  "active.simulated": "Lås telefonen. Pushen kommer om 10 sekunder.",
  "active.departedTitle": "Du har åkt. Glöm inte att stoppa parkeringen!",
  "active.departedBody": "Det verkar som att du har lämnat {street}. Stoppa parkeringen så att du inte betalar i onödan.",
  "active.iStopped": "Jag har stoppat",
  "active.stillHere": "Jag står kvar",
  "active.ended": "Parkeringen avslutad.",
  "active.endedCost": "Parkeringen avslutad. Kostnad: {cost} kr.",
  "active.bgHint": "Om du kör iväg påminner vi dig om att stoppa parkeringen.",

  "pdisc.title": "Digital P-skiva",
  "pdisc.max": "Hur länge får du stå?",
  "pdisc.arrival": "Ankomst",
  "pdisc.setTo": "Ställ skivan på",
  "pdisc.rounded": "Avrundat till närmaste hel- eller halvtimme efter ankomst",
  "pdisc.leaveBy": "Du måste flytta senast",
  "pdisc.remindAt": "Påminnelse kl {time}",
  "pdisc.note": "Den fysiska P-skivan måste fortfarande ligga i rutan. Gäller t.ex. Solna, Sundbyberg, Danmark och Finland.",
  "pdisc.start": "Klart, skivan ligger i rutan",
  "pdisc.started": "Vi påminner dig kl {time}.",
  "pdisc.hours": "{h} tim",

  "season.title": "Säsongsvarningar",
  "season.studdedTitle": "Dubbdäcksförbud",
  "season.studdedBody": "Du har dubbdäck. Kör inte på {streets}. Böter 1 000 kr.",
  "season.dateTitle": "Datumparkering",
  "season.dateBody": "Gäller gator med skylt om datumparkering. I natt (mot {parity} datum) är det förbjudet att stå på sidan med {parity} husnummer.",
  "season.odd": "udda",
  "season.even": "jämnt",
  "season.holidayTitle": "{name} om {days} dagar",
  "season.holidayToday": "{name} idag",
  "season.holidayBody": "Röda tider gäller på helgdagen och tider inom parentes dagen före. Vi räknar med det automatiskt.",
  "season.nowChip": "Gäller nu",
  "season.winterChip": "Vinter",
  "season.soonChip": "Snart",

  "places.title": "Mina platser",
  "places.intro": "När du stannar på en sparad plats frågar WisePark om bevakningen ska starta och öppnar din parkeringsapp.",
  "places.empty": "Inga sparade platser än.",
  "places.add": "+ Spara platsen där jag står",
  "places.name": "Namn, t.ex. Jobbet",
  "places.auto": "Starta automatiskt",
  "places.manual": "Bara på begäran",
  "places.remove": "Ta bort",
  "places.bgNote": "Automatisk start när appen är stängd fungerar i den installerade appen, inte i Expo Go.",

  "account.title": "Konto",
  "account.loginTitle": "Spara allt i ditt konto",
  "account.loginBody": "Du kan använda WisePark utan konto. Logga in för att behålla bilar, platser och historik om du byter telefon.",
  "account.google": "Fortsätt med Google",
  "account.apple": "Fortsätt med Apple",
  "account.email": "Fortsätt med e-post",
  "account.emailHint": "Med e-post får du en kod i mejlet. Inget lösenord.",
  "account.emailPlaceholder": "din@epost.se",
  "account.codePlaceholder": "Kod från mejlet",
  "account.sendCode": "Skicka kod",
  "account.verify": "Logga in",
  "account.loggedIn": "Inloggad som {email}",
  "account.logout": "Logga ut",
  "account.soon": "Kommer snart",
  "account.noServer": "Inloggning slås på när WisePark-servern är uppsatt. Allt sparas på telefonen så länge.",
  "account.cars": "Mina bilar",
  "account.addCar": "+ Lägg till bil",
  "account.platePlaceholder": "ABC123",
  "account.selected": "Vald",
  "account.settings": "Inställningar",
  "account.language": "Språk / Language",
  "account.operator": "Parkeringsapp",
  "account.operatorNone": "Inte vald",
  "account.studded": "Jag har dubbdäck",
  "account.studdedSub": "Styr säsongsvarningar",
  "account.detect": "Känn av när jag parkerar",
  "account.detectSub": "Frågar \"Har du parkerat?\" när bilen stannat",
  "account.history": "Senaste parkeringar",
  "account.historyEmpty": "Inga parkeringar än.",
  "account.delete": "Radera mitt konto",
  "account.deleteConfirm": "Bilar, platser och historik tas bort för gott.",
  "account.deleted": "Allt är raderat.",

  "op.title": "Vilken parkeringsapp använder du?",
  "op.body": "Vi öppnar din app, där du redan är inloggad. WisePark loggar aldrig in åt dig och tar aldrig betalt.",

  "err.location": "WisePark behöver din plats för att hitta parkeringsreglerna.",
  "err.plate": "Ange ett giltigt registreringsnummer.",
  "err.openApp": "Kunde inte öppna {app}.",
  "err.needCar": "Lägg till din bil under Konto först.",

  "rem.moveTitle": "Flytta bilen snart",
  "rem.moveBody": "Flytta senast {time} på {street} ({reason}).",
  "rem.paidTitle": "Avgift börjar gälla",
  "rem.paidBody": "Parkeringen på {street} blir avgiftsbelagd om {in}.",
  "rem.pdiscTitle": "P-skivan går ut om 15 min",
  "rem.pdiscBody": "Flytta bilen senast {time}.",
  "push.stopIn": "Stoppa i {app}",
  "push.openApp": "Öppna parkeringsappen",
  "push.parkedTitle": "Har du parkerat?",
  "push.parkedBody": "Bilen har stannat. Öppna WisePark så kollar vi reglerna och påminner dig.",
  "push.placeTitle": "Du är vid {place}",
  "push.placeBody": "Tryck för att starta bevakningen och öppna din parkeringsapp.",
};

type Dict = typeof sv;
export type Key = keyof Dict;

const en: Dict = {
  "tab.home": "Map",
  "tab.active": "Active",
  "tab.places": "Places",
  "tab.account": "Account",
  "common.cancel": "Cancel",
  "common.back": "Back",
  "common.save": "Save",
  "common.close": "Close",
  "common.demo": "Demo mode: made-up rules",
  "common.checkSigns": "Always check the signs on site.",
  "status.watching": "Watching",
  "status.idle": "Ready",

  "home.youAreAt": "You are at",
  "home.locating": "Finding your location …",
  "home.noLocation": "Allow location to see the rules where you are.",
  "home.allowLocation": "Allow location",
  "home.iParked": "I've parked",
  "home.freeNow": "Free right now",
  "home.paidNow": "Fee {price} SEK/h right now",
  "home.notAllowed": "No parking right now",
  "home.uncertain": "Uncertain location. Read the sign.",
  "home.pdisc": "Digital parking disc",
  "home.pdiscSub": "The right time to set and a reminder",
  "home.seasonal": "Seasonal warnings",
  "home.refresh": "Refresh",
  "home.atPlace": "You are at {place}",
  "home.dayRed": "Today the red times apply (Sunday/holiday).",
  "home.dayBeforeRed": "Today the times in brackets apply (day before a holiday).",

  "zone.mayPark": "You may park here",
  "zone.mayNotPark": "You may not park here now",
  "zone.free": "Free right now.",
  "zone.paid": "{zone}: {price} SEK/h · 1 h ≈ {cost} SEK",
  "zone.paidStarts": "Fee starts in {in}",
  "zone.deadline": "{reason} in {in}",
  "zone.moveBy": "Move by {time} · {reason}",
  "zone.pay": "Pay in {app} · {zone}",
  "zone.payPick": "Pay in your parking app",
  "zone.payHint": "Opens {app} and reminds you before time runs out.",
  "zone.yourApp": "your app",
  "zone.changeApp": "Change app",
  "zone.watchOnly": "Just watch and remind me",
  "zone.watch": "Watch and remind me",
  "zone.demoPay": "Try a pretend payment",
  "zone.reminders": "Reminders",
  "zone.retry": "Try again",
  "zone.uncertainBody": "We never start a payment when we're unsure. Read the sign on site.",

  "active.title": "Active parking",
  "active.none": "No active parking",
  "active.noneSub": "Tap \"I've parked\" on the map when you've left the car.",
  "active.left": "left until {time}",
  "active.since": "since {time}",
  "active.paidIn": "Paid in {app}",
  "active.watching": "Watching",
  "active.remind": "We'll remind you",
  "active.remindNone": "Nothing to remind you about right now.",
  "active.notifOff": "Reminders are off. Allow notifications to get them.",
  "active.extend": "Open {app}",
  "active.stop": "End parking",
  "active.simulate": "Test: pretend you drive away",
  "active.simulated": "Lock the phone. The push arrives in 10 seconds.",
  "active.departedTitle": "You've left. Don't forget to stop the parking!",
  "active.departedBody": "It looks like you've left {street}. Stop the parking so you don't pay for nothing.",
  "active.iStopped": "I've stopped it",
  "active.stillHere": "I'm still here",
  "active.ended": "Parking ended.",
  "active.endedCost": "Parking ended. Cost: {cost} SEK.",
  "active.bgHint": "If you drive away we'll remind you to stop the parking.",

  "pdisc.title": "Digital parking disc",
  "pdisc.max": "How long may you park?",
  "pdisc.arrival": "Arrival",
  "pdisc.setTo": "Set the disc to",
  "pdisc.rounded": "Rounded up to the next full or half hour after arrival",
  "pdisc.leaveBy": "You must move by",
  "pdisc.remindAt": "Reminder at {time}",
  "pdisc.note": "The physical disc must still be on the dashboard. Used e.g. in Solna, Sundbyberg, Denmark and Finland.",
  "pdisc.start": "Done, the disc is in place",
  "pdisc.started": "We'll remind you at {time}.",
  "pdisc.hours": "{h} h",

  "season.title": "Seasonal warnings",
  "season.studdedTitle": "Studded tyre ban",
  "season.studdedBody": "You have studded tyres. Don't drive on {streets}. Fine 1,000 SEK.",
  "season.dateTitle": "Date parking",
  "season.dateBody": "Applies on streets signed for date parking. Tonight (before an {parity} date) you may not park on the side with {parity} house numbers.",
  "season.odd": "odd",
  "season.even": "even",
  "season.holidayTitle": "{name} in {days} days",
  "season.holidayToday": "{name} today",
  "season.holidayBody": "Red times apply on the holiday and bracketed times the day before. We take that into account automatically.",
  "season.nowChip": "Now",
  "season.winterChip": "Winter",
  "season.soonChip": "Soon",

  "places.title": "My places",
  "places.intro": "When you stop at a saved place, WisePark asks to start watching and opens your parking app.",
  "places.empty": "No saved places yet.",
  "places.add": "+ Save the place where I am",
  "places.name": "Name, e.g. Work",
  "places.auto": "Start automatically",
  "places.manual": "Only when I ask",
  "places.remove": "Remove",
  "places.bgNote": "Automatic start while the app is closed works in the installed app, not in Expo Go.",

  "account.title": "Account",
  "account.loginTitle": "Keep everything in your account",
  "account.loginBody": "You can use WisePark without an account. Sign in to keep cars, places and history if you change phones.",
  "account.google": "Continue with Google",
  "account.apple": "Continue with Apple",
  "account.email": "Continue with email",
  "account.emailHint": "With email you get a code. No password.",
  "account.emailPlaceholder": "you@email.com",
  "account.codePlaceholder": "Code from the email",
  "account.sendCode": "Send code",
  "account.verify": "Sign in",
  "account.loggedIn": "Signed in as {email}",
  "account.logout": "Sign out",
  "account.soon": "Coming soon",
  "account.noServer": "Sign-in is switched on once the WisePark server is set up. Until then everything is saved on the phone.",
  "account.cars": "My cars",
  "account.addCar": "+ Add car",
  "account.platePlaceholder": "ABC123",
  "account.selected": "Selected",
  "account.settings": "Settings",
  "account.language": "Språk / Language",
  "account.operator": "Parking app",
  "account.operatorNone": "Not chosen",
  "account.studded": "I have studded tyres",
  "account.studdedSub": "Controls seasonal warnings",
  "account.detect": "Detect when I park",
  "account.detectSub": "Asks \"Have you parked?\" when the car stops",
  "account.history": "Recent parkings",
  "account.historyEmpty": "No parkings yet.",
  "account.delete": "Delete my account",
  "account.deleteConfirm": "Cars, places and history are deleted for good.",
  "account.deleted": "Everything is deleted.",

  "op.title": "Which parking app do you use?",
  "op.body": "We open your app, where you're already signed in. WisePark never signs in for you and never takes payment.",

  "err.location": "WisePark needs your location to find the parking rules.",
  "err.plate": "Enter a valid registration number.",
  "err.openApp": "Couldn't open {app}.",
  "err.needCar": "Add your car under Account first.",

  "rem.moveTitle": "Move the car soon",
  "rem.moveBody": "Move by {time} on {street} ({reason}).",
  "rem.paidTitle": "Fee starts soon",
  "rem.paidBody": "Parking on {street} will cost money in {in}.",
  "rem.pdiscTitle": "Parking disc runs out in 15 min",
  "rem.pdiscBody": "Move the car by {time}.",
  "push.stopIn": "Stop in {app}",
  "push.openApp": "Open parking app",
  "push.parkedTitle": "Have you parked?",
  "push.parkedBody": "The car has stopped. Open WisePark and we'll check the rules and remind you.",
  "push.placeTitle": "You are at {place}",
  "push.placeBody": "Tap to start watching and open your parking app.",
};

const DICTS: Record<Lang, Dict> = { sv, en };

export function deviceLang(): Lang {
  const code = getLocales()[0]?.languageCode ?? "sv";
  return code === "sv" ? "sv" : "en";
}

export function translate(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  let s: string = DICTS[lang][key] ?? sv[key];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export type T = (key: Key, vars?: Record<string, string | number>) => string;
export const LangContext = createContext<{ lang: Lang; t: T; setLang: (l: Lang) => void }>({
  lang: "sv",
  t: (k, v) => translate("sv", k, v),
  setLang: () => {},
});
export const useT = () => useContext(LangContext);

/** "1 tim 30 min" / "1 h 30 min" */
export function duration(lang: Lang, minutes: number): string {
  const h = Math.floor(minutes / 60), m = Math.round(minutes % 60);
  const hu = lang === "sv" ? "tim" : "h";
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} ${hu}` : `${h} ${hu} ${m} min`;
}

/** Core rule reasons are Swedish; translate the known ones. */
export function reasonText(lang: Lang, reason: string): string {
  if (lang === "sv") return reason;
  if (reason.startsWith("Servicedag (")) return "Street cleaning";
  if (reason.startsWith("Servicedag")) return "Street cleaning starts";
  if (reason.startsWith("Parkeringsförbud")) return "No-parking starts";
  if (reason.startsWith("Max ")) return reason.split("tim").join("h");
  if (reason.startsWith("Gatusopning")) return "Street cleaning";
  if (reason.startsWith("Parkering förbjuden")) return "No parking";
  return reason;
}

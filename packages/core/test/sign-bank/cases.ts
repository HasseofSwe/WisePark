/**
 * Test bank (facit) for the sign rule engine.
 *
 * Each case is a transcription exactly as the AI should produce it for a sign
 * (plus the photo when we have one, in ./photos), and checks: at a given
 * Stockholm date/time, for a given driver, what the answer must be.
 *
 * Add a case for every real sign that gave a wrong answer. The engine must
 * pass all of them in CI.
 *
 * Calendar used (December 2026): Mon 7, Tue 8, Wed 9, Thu 10, Fri 11, Sat 12,
 * Sun 13. Wed 23 = day before julafton, Thu 24 julafton (red day).
 */
import type { Plate, PlateTime, SignTranscription } from "../../src/sign-engine.ts";
import type { SignUser } from "../../src/sign-read.ts";

export interface Check {
  /** "2026-12-08 10:00" Stockholm local */
  at: string;
  user?: SignUser;
  allowed?: boolean;
  paid?: boolean;
  /** minutes until the driver must act (time limit, ban starts) */
  deadline?: number | null;
  /** not allowed now: minutes until allowed again */
  blockedUntil?: number | null;
  /** paid now: minutes until the fee stops */
  paidUntil?: number | null;
  /** a blocker text that must be shown */
  reason?: string;
}

export interface BankCase {
  id: string;
  title: string;
  photo?: string;
  transcription: SignTranscription;
  /** The engine must ask for a new photo (and never answer). */
  retake?: boolean;
  /** The engine must say exactly what is missing (and never answer): regex on title + detail. */
  missing?: RegExp;
  /** Catalogue codes (sign-catalog.ts) this case tests. */
  covers?: string[];
  notes?: string[];
  checks: Check[];
}

// ---- builders
const plate = (p: Partial<Plate>): Plate => ({
  type: "tillaggstavla", ban_symbol: "none", vehicles: [], vehicles_except: false, max_minutes: null, fee: false,
  price_per_hour: null, disc: false, zone: false, text_kind: "none", arrow: "none", times: [], date_from: null, date_to: null, weeks: "none", boende_area: null, legible: true, text: "", ...p,
});
const t = (start: string, end: string, format: PlateTime["format"] = "plain", day: PlateTime["day"] = null): PlateTime => ({ format, day, start, end });
const P = plate({ type: "parkering", text: "P" });
const PF = plate({ type: "parkeringsforbud", text: "Parkering förbjuden" });
const SF = plate({ type: "stoppforbud", text: "Stopp förbjudet" });
const PAY = plate({ type: "betalinfo", text: "Betala via Betala P eller i p-automat" });
const sign = (...plates: Plate[]): SignTranscription => ({ readable: true, problem: null, complete: true, plates });

export const CAR: SignUser = { vehicle: "personbil", permits: [] };
export const LORRY: SignUser = { vehicle: "lastbil", permits: [] };
export const MC: SignUser = { vehicle: "motorcykel", permits: [] };
export const PRH: SignUser = { vehicle: "personbil", permits: ["rorelsehindrad"] };
export const EV: SignUser = { vehicle: "personbil", permits: ["laddande_elbil"] };

const lastbilSign = sign(
  P,
  plate({ vehicles: ["lastbil"], max_minutes: 30, fee: true, times: [t("07:00", "19:00"), t("11:00", "17:00", "paren")], text: "Lastbil 30 min Avgift 7–19 (11–17) Taxa 3" }),
  plate({ ban_symbol: "parkeringsforbud", times: [t("00:00", "06:00", "plain", "fri")], text: "Fred 0–6" }),
  PAY,
);

export const CASES: BankCase[] = [
  {
    id: "01-lastbil-fred-0-6",
    title: "Lastbilsplats 30 min, avgift 7–19 (11–17), förbud fredag 0–6 (Hassans första test, gav felaktigt grönt)",
    photo: "photos/01-lastbil-fred-0-6.jpg",
    transcription: lastbilSign,
    covers: ["E19", "T8", "T18", "T16", "T6", "GUL-FORBUD", "BETALINFO"],
    // T6: the times on the lorry plate say when the P sign and its conditions apply (Transportstyrelsen:
    // "Används klockslag i kombination med andra villkor anger tavlan även när dessa villkor gäller").
    // Outside 7–19 (11–17) the lorry reservation does not apply and a car may park, except Friday 0–6.
    checks: [
      { at: "2026-12-08 10:00", user: CAR, allowed: false, blockedUntil: 540, reason: "Bara för lastbilar" },
      { at: "2026-12-05 13:09", user: CAR, allowed: false, reason: "Bara för lastbilar" },
      { at: "2026-12-08 20:00", user: CAR, allowed: true, paid: false, deadline: 660 },
      { at: "2026-12-13 03:00", user: CAR, allowed: true, paid: false, deadline: 1680 },
      { at: "2026-12-11 03:00", user: CAR, allowed: false, blockedUntil: 180, reason: "Parkeringsförbud fredag 00–06" },
      { at: "2026-12-08 10:00", user: LORRY, allowed: true, paid: true, deadline: 30 },
      { at: "2026-12-12 12:00", user: LORRY, allowed: true, paid: true, deadline: 30 },
      { at: "2026-12-11 03:00", user: LORRY, allowed: false, blockedUntil: 180, reason: "Parkeringsförbud fredag 00–06" },
      { at: "2026-12-10 23:30", user: LORRY, allowed: true, paid: false, deadline: 30 },
      { at: "2026-12-13 12:00", user: LORRY, allowed: true, paid: false, deadline: 6480 },
    ],
  },
  {
    id: "02-avgift-8-18-11-17",
    covers: ["E19", "T16", "T6"],
    title: "P Avgift 8–18 (11–17)",
    transcription: sign(P, plate({ fee: true, times: [t("08:00", "18:00"), t("11:00", "17:00", "paren")], text: "Avgift 8–18 (11–17)" })),
    checks: [
      { at: "2026-12-08 10:00", allowed: true, paid: true, paidUntil: 480 },
      { at: "2026-12-12 12:00", allowed: true, paid: true, paidUntil: 300 },
      { at: "2026-12-12 10:00", allowed: true, paid: false },
      { at: "2026-12-13 12:00", allowed: true, paid: false },
      { at: "2026-12-08 19:00", allowed: true, paid: false, deadline: null },
    ],
  },
  {
    id: "03-helgdagsafton",
    covers: ["E19", "T16", "T6"],
    title: "Avgift 9–18 (9–15) runt julafton: onsdag 23/12 räknas som dag före helgdag, julafton som helgdag",
    transcription: sign(P, plate({ fee: true, times: [t("09:00", "18:00"), t("09:00", "15:00", "paren")], text: "Avgift 9–18 (9–15)" })),
    checks: [
      { at: "2026-12-23 12:00", allowed: true, paid: true, paidUntil: 180 },
      { at: "2026-12-23 16:00", allowed: true, paid: false },
      { at: "2026-12-24 12:00", allowed: true, paid: false },
      { at: "2026-12-22 16:00", allowed: true, paid: true, paidUntil: 120 },
    ],
  },
  {
    id: "04-max-2-tim",
    covers: ["E19", "T18", "T6"],
    title: "P 2 tim 8–18",
    transcription: sign(P, plate({ max_minutes: 120, times: [t("08:00", "18:00")], text: "2 tim 8–18" })),
    checks: [
      { at: "2026-12-08 10:00", allowed: true, paid: false, deadline: 120 },
      { at: "2026-12-08 20:00", allowed: true, deadline: null },
      { at: "2026-12-13 10:00", allowed: true, deadline: null },
    ],
  },
  {
    id: "05-stadnatt-tisdag",
    covers: ["E19", "GUL-FORBUD", "T6-dag"],
    title: "P med gul tavla, förbud tisdag 0–6 (städnatt)",
    transcription: sign(P, plate({ ban_symbol: "parkeringsforbud", times: [t("00:00", "06:00", "plain", "tue")], text: "Tisd 0–6" })),
    checks: [
      { at: "2026-12-07 22:00", allowed: true, deadline: 120 },
      { at: "2026-12-08 03:00", allowed: false, blockedUntil: 180, reason: "tisdag 00–06" },
      { at: "2026-12-08 06:00", allowed: true },
    ],
  },
  {
    id: "06-stoppforbud",
    covers: ["C39"],
    title: "Stoppförbud utan tavla: alltid",
    transcription: sign(SF),
    checks: [
      { at: "2026-12-08 10:00", allowed: false, reason: "Stoppförbud" },
      { at: "2026-12-13 03:00", allowed: false, reason: "Stoppförbud" },
      { at: "2026-12-08 10:00", user: LORRY, allowed: false },
    ],
  },
  {
    id: "07-parkeringsforbud-8-18",
    covers: ["C35", "T6"],
    title: "Parkeringsförbud 8–18 (svart tid = vardagar utom dag före helgdag)",
    transcription: sign(PF, plate({ times: [t("08:00", "18:00")], text: "8–18" })),
    checks: [
      { at: "2026-12-08 10:00", allowed: false, blockedUntil: 480 },
      { at: "2026-12-08 19:00", allowed: true },
      { at: "2026-12-12 10:00", allowed: true },
      { at: "2026-12-13 10:00", allowed: true },
      { at: "2026-12-08 07:00", allowed: true, deadline: 60 },
    ],
  },
  {
    id: "08-forbud-svart-parentes-rod",
    covers: ["C35", "T6"],
    title: "Parkeringsförbud 8–18 (8–14) röd 10–14",
    transcription: sign(PF, plate({ times: [t("08:00", "18:00"), t("08:00", "14:00", "paren"), t("10:00", "14:00", "red")], text: "8–18 (8–14) 10–14" })),
    checks: [
      { at: "2026-12-12 10:00", allowed: false, blockedUntil: 240 },
      { at: "2026-12-12 15:00", allowed: true },
      { at: "2026-12-13 12:00", allowed: false },
      { at: "2026-12-13 15:00", allowed: true },
    ],
  },
  {
    id: "09-rorelsehindrad",
    covers: ["E19", "T7"],
    title: "P för rörelsehindrade med tillstånd",
    transcription: sign(P, plate({ vehicles: ["rorelsehindrad"], text: "Rörelsehindrade med särskilt tillstånd" })),
    checks: [
      { at: "2026-12-08 10:00", user: CAR, allowed: false, reason: "rörelsehindrade" },
      { at: "2026-12-08 10:00", user: PRH, allowed: true },
    ],
  },
  {
    id: "10-lastplats",
    covers: ["E19", "LASTPLATS", "T6"],
    title: "P Lastplats 6–11: bara lastning/lossning då, annars vanlig gata",
    transcription: sign(P, plate({ vehicles: ["lastplats"], times: [t("06:00", "11:00")], text: "Lastplats 6–11" })),
    checks: [
      { at: "2026-12-08 08:00", user: CAR, allowed: false, blockedUntil: 180, reason: "lastning och lossning" },
      { at: "2026-12-08 13:00", user: CAR, allowed: true },
      { at: "2026-12-07 22:00", user: CAR, allowed: true, deadline: 480 },
      { at: "2026-12-13 08:00", user: CAR, allowed: true },
    ],
  },
  {
    id: "11-motorcykel",
    covers: ["E19", "T8"],
    title: "P för motorcykel",
    transcription: sign(P, plate({ vehicles: ["motorcykel"], text: "MC" })),
    checks: [
      { at: "2026-12-08 10:00", user: CAR, allowed: false, reason: "motorcyklar" },
      { at: "2026-12-08 10:00", user: MC, allowed: true },
    ],
  },
  {
    id: "12-buss",
    covers: ["E19", "T8"],
    title: "P för buss",
    transcription: sign(P, plate({ vehicles: ["buss"], text: "Buss" })),
    checks: [{ at: "2026-12-08 10:00", user: CAR, allowed: false, reason: "bussar" }],
  },
  {
    id: "13-laddplats",
    covers: ["E19", "T24"],
    title: "P laddplats för elbil som laddas",
    transcription: sign(P, plate({ vehicles: ["laddande_elbil"], text: "Laddplats" })),
    checks: [
      { at: "2026-12-08 10:00", user: CAR, allowed: false, reason: "elbilar som laddar" },
      { at: "2026-12-08 10:00", user: EV, allowed: true },
    ],
  },
  {
    id: "14-udda-datum",
    covers: ["C36"],
    title: "Förbud att parkera på udda datum",
    transcription: sign(plate({ type: "forbud_udda_datum", text: "Parkering förbjuden udda datum" })),
    checks: [
      { at: "2026-12-08 10:00", allowed: true, deadline: 840 },
      { at: "2026-12-09 10:00", allowed: false, blockedUntil: 840, reason: "udda datum" },
    ],
  },
  {
    id: "15-sasong-vinter",
    covers: ["GUL-FORBUD", "T6-datum"],
    title: "Städning onsdag 8–16 bara 1 nov–15 maj (gäller i december)",
    transcription: sign(P, plate({ ban_symbol: "parkeringsforbud", times: [t("08:00", "16:00", "plain", "wed")], date_from: "11-01", date_to: "05-15", text: "Städning Ons 8–16 1 nov–15 maj" })),
    checks: [
      { at: "2026-12-09 10:00", allowed: false, blockedUntil: 360, reason: "Städning" },
      { at: "2026-12-08 20:00", allowed: true, deadline: 720 },
    ],
  },
  {
    id: "16-sasong-sommar",
    covers: ["T6-datum"],
    title: "Förbud onsdag 8–16 bara 16 maj–31 okt (gäller inte i december)",
    transcription: sign(P, plate({ ban_symbol: "parkeringsforbud", times: [t("08:00", "16:00", "plain", "wed")], date_from: "05-16", date_to: "10-31", text: "Ons 8–16 16 maj–31 okt" })),
    checks: [{ at: "2026-12-09 10:00", allowed: true, deadline: null }],
  },
  {
    id: "17-forbud-bara-lastbil",
    covers: ["C35", "T8"],
    title: "Parkeringsförbud med lastbilstavla: gäller bara lastbilar",
    transcription: sign(PF, plate({ vehicles: ["lastbil"], text: "Lastbil" })),
    checks: [
      { at: "2026-12-08 10:00", user: CAR, allowed: true },
      { at: "2026-12-08 10:00", user: LORRY, allowed: false },
    ],
  },
  {
    id: "18-forbud-galler-ej-prh",
    covers: ["C35", "T8-undantag"],
    title: "Parkeringsförbud, gäller ej rörelsehindrade med tillstånd",
    transcription: sign(PF, plate({ vehicles: ["rorelsehindrad"], vehicles_except: true, text: "Gäller ej rörelsehindrade med tillstånd" })),
    checks: [
      { at: "2026-12-08 10:00", user: CAR, allowed: false },
      { at: "2026-12-08 10:00", user: PRH, allowed: true },
    ],
  },
  {
    id: "19-separat-tidtavla",
    covers: ["E19", "T16", "T6"],
    title: "P, tavla 'Avgift' och separat tavla '9–17'",
    transcription: sign(P, plate({ fee: true, text: "Avgift" }), plate({ times: [t("09:00", "17:00")], text: "9–17" })),
    checks: [
      { at: "2026-12-08 10:00", allowed: true, paid: true, paidUntil: 420 },
      { at: "2026-12-08 18:00", allowed: true, paid: false },
    ],
  },
  {
    id: "20-boende",
    covers: ["T19"],
    title: "P Avgift 7–19 (11–17) Boende Kungsholmen",
    transcription: sign(P, plate({ fee: true, times: [t("07:00", "19:00"), t("11:00", "17:00", "paren")], text: "Avgift 7–19 (11–17)" }), plate({ boende_area: "Kungsholmen", text: "Boende Kungsholmen" })),
    notes: ["Boende Kungsholmen"],
    checks: [{ at: "2026-12-08 10:00", allowed: true, paid: true, paidUntil: 540 }],
  },
  {
    id: "21-fred-natt-overgang",
    covers: ["T6-dag"],
    title: "Förbud natt mot fredag: torsdag 23:30 får man stå 30 min",
    transcription: sign(P, plate({ ban_symbol: "parkeringsforbud", times: [t("00:00", "06:00", "plain", "fri")], text: "Fred 0–6" })),
    checks: [{ at: "2026-12-10 23:30", allowed: true, deadline: 30 }],
  },
  {
    id: "14b-jamna-datum",
    title: "Förbud att parkera på jämna datum",
    covers: ["C37"],
    transcription: sign(plate({ type: "forbud_jamna_datum", text: "Parkering förbjuden jämna datum" })),
    checks: [
      { at: "2026-12-08 10:00", allowed: false, reason: "jämna datum" },
      { at: "2026-12-09 10:00", allowed: true, deadline: 840 },
    ],
  },
  {
    id: "22-urvadersgrand",
    title: "Urvädersgränd (MKB): P, Avgift, personbil Klass I 22–06 (22–06) röd 22–06, Utanför markerad plats (gav felaktigt Stoppförbud hela dygnet)",
    photo: "photos/22-urvadersgrand-klass1-22-06.jpg",
    covers: ["E19", "T16", "T8", "T6", "T22", "GUL-FORBUD", "BETALINFO"],
    transcription: sign(
      P,
      plate({ fee: true, text: "Avgift" }),
      plate({ vehicles: ["personbil"], times: [t("22:00", "06:00"), t("22:00", "06:00", "paren"), t("22:00", "06:00", "red")], text: "Klass I 22–06 (22–06) 22–06" }),
      plate({ ban_symbol: "parkeringsforbud", text_kind: "utanfor_markerad_plats", text: "Utanför markerad plats" }),
      plate({ type: "betalinfo", text: "Securitas 0771-767000" }),
      plate({ type: "betalinfo", text: "Mobill MKB Kampen zon 801" }),
      plate({ type: "betalinfo", text: "ePark zon 801" }),
    ),
    notes: ["Stå bara i en markerad ruta"],
    checks: [
      { at: "2026-12-05 21:00", allowed: true, paid: false },
      { at: "2026-12-05 23:00", allowed: true, paid: true, paidUntil: 420 },
      { at: "2026-12-08 10:00", allowed: true, paid: false },
      { at: "2026-12-08 23:00", allowed: true, paid: true, paidUntil: 420 },
      { at: "2026-12-09 03:00", allowed: true, paid: true, paidUntil: 180 },
      { at: "2026-12-13 23:00", allowed: true, paid: true },
      { at: "2026-12-08 23:00", user: LORRY, allowed: false, reason: "personbilar" },
      { at: "2026-12-08 12:00", user: LORRY, allowed: true },
    ],
  },
  {
    id: "23-zon",
    title: "P-zon (områdesmärke) Avgift 9–17",
    covers: ["E20", "E19", "T16"],
    transcription: sign(plate({ type: "parkering", zone: true, text: "P ZON" }), plate({ fee: true, times: [t("09:00", "17:00")], text: "Avgift 9–17" })),
    checks: [
      { at: "2026-12-08 10:00", allowed: true, paid: true, paidUntil: 420 },
      { at: "2026-12-08 18:00", allowed: true, paid: false },
    ],
  },
  {
    id: "24-zon-slut-och-forbud",
    title: "Slut på zon, sedan parkeringsförbud 8–18",
    covers: ["E21", "C35"],
    transcription: sign(plate({ type: "zon_slut", text: "Slut P ZON" }), PF, plate({ times: [t("08:00", "18:00")], text: "8–18" })),
    checks: [
      { at: "2026-12-08 10:00", allowed: false },
      { at: "2026-12-08 19:00", allowed: true },
    ],
  },
  {
    id: "25-busshallplats",
    title: "Busshållplats: parkering förbjuden",
    covers: ["E22"],
    transcription: sign(plate({ type: "busshallplats", text: "Busshållplats" })),
    checks: [
      { at: "2026-12-08 10:00", allowed: false, reason: "Busshållplats" },
      { at: "2026-12-13 03:00", user: LORRY, allowed: false, reason: "Busshållplats" },
    ],
  },
  {
    id: "26-taxi",
    title: "Taxi: bara taxi",
    covers: ["E23"],
    transcription: sign(plate({ type: "taxi", text: "Taxi" })),
    checks: [{ at: "2026-12-08 10:00", allowed: false, reason: "taxi" }],
  },
  {
    id: "27-andamalsplats-lastplats",
    title: "Plats för visst ändamål: Lastplats 7–16",
    covers: ["C40", "LASTPLATS"],
    transcription: sign(plate({ type: "andamalsplats", text: "Ändamålsplats" }), plate({ vehicles: ["lastplats"], times: [t("07:00", "16:00")], text: "Lastplats 7–16" })),
    checks: [
      { at: "2026-12-08 08:00", allowed: false, reason: "lastning och lossning" },
      { at: "2026-12-08 17:00", allowed: true },
    ],
  },
  {
    id: "28-gul-tavla-pa-juldagen",
    title: "Fred 0–6 gäller även när fredagen är juldagen (veckodag gäller oavsett helgdag)",
    covers: ["T6-dag", "GUL-FORBUD"],
    transcription: sign(P, plate({ ban_symbol: "parkeringsforbud", times: [t("00:00", "06:00", "plain", "fri")], text: "Fred 0–6" })),
    checks: [{ at: "2026-12-25 03:00", allowed: false, blockedUntil: 180 }],
  },
  {
    id: "29-p-skiva",
    title: "P 2 tim 8–18 med P-skiva",
    covers: ["T17", "T18"],
    transcription: sign(P, plate({ disc: true, max_minutes: 120, times: [t("08:00", "18:00")], text: "P-skiva 2 tim 8–18" })),
    notes: ["P-skiva krävs"],
    checks: [{ at: "2026-12-08 10:00", allowed: true, deadline: 120 }],
  },
  {
    id: "30-biljett",
    title: "P Biljett 8–18 (gratis, men biljett ska användas)",
    covers: ["T20"],
    transcription: sign(P, plate({ text_kind: "biljett", times: [t("08:00", "18:00")], text: "Biljett 8–18" })),
    checks: [{ at: "2026-12-08 10:00", allowed: true, paid: false }],
  },
  {
    id: "31-uppstallning",
    title: "P med tavla om uppställningssätt (ändrar inget)",
    covers: ["T21"],
    transcription: sign(P, plate({ text: "Vinkelparkering" })),
    checks: [{ at: "2026-12-08 10:00", allowed: true, paid: false, deadline: null }],
  },
  {
    id: "32-stadning-text",
    title: "Parkeringsförbud Städning tisdag 0–6",
    covers: ["C35", "T22", "T6-dag"],
    transcription: sign(PF, plate({ text_kind: "servicetid", times: [t("00:00", "06:00", "plain", "tue")], text: "Städning Tisd 0–6" })),
    checks: [{ at: "2026-12-08 03:00", allowed: false, reason: "Städning" }, { at: "2026-12-08 07:00", allowed: true }],
  },
  {
    id: "33-natt-over-midnatt",
    title: "Parkeringsförbud 22–06 (svart): natten efter en vardag, inte natten efter lördag",
    covers: ["C35", "T6"],
    transcription: sign(PF, plate({ times: [t("22:00", "06:00")], text: "22–06" })),
    checks: [
      { at: "2026-12-11 23:00", allowed: false, blockedUntil: 420 },
      { at: "2026-12-12 03:00", allowed: false, blockedUntil: 180 },
      { at: "2026-12-12 23:00", allowed: true },
      { at: "2026-12-13 03:00", allowed: true },
      { at: "2027-01-01 03:00", allowed: true },
    ],
  },
  {
    id: "34-nyarsnatt-rod",
    title: "Parkeringsförbud röd 22–06: natten efter nyårsafton räknas som helgdagsnatt",
    covers: ["C35", "T6"],
    transcription: sign(PF, plate({ times: [t("22:00", "06:00", "red")], text: "22–06 (röd)" })),
    checks: [
      { at: "2027-01-01 03:00", allowed: false, blockedUntil: 180 },
      { at: "2026-12-13 23:00", allowed: false },
      { at: "2026-12-08 23:00", allowed: true },
    ],
  },
  {
    id: "35-laddplats-elbil",
    title: "Laddplats: elbil får stå (medan den laddar)",
    covers: ["T24"],
    transcription: sign(P, plate({ vehicles: ["laddande_elbil"], text: "Laddplats" })),
    checks: [{ at: "2026-12-08 10:00", user: EV, allowed: true }],
  },
  // ---- the photo is fine but something decisive is missing: say exactly what, never answer
  { id: "M1-datumparkering", title: "Datumparkering: gatusidan syns inte", covers: ["C38"], missing: /udda husnummer/, transcription: sign(plate({ type: "datumparkering", text: "Datumparkering" })), checks: [] },
  { id: "M2-okand-text", title: "Okänd text på tavla", covers: ["T22"], missing: /Endast besökande/, transcription: sign(P, plate({ text_kind: "annan", text: "Endast besökande" })), checks: [] },
  { id: "M2b-annan-text", title: "Annan okänd text", covers: ["T22"], missing: /inte känner till/, transcription: sign(P, plate({ text_kind: "annan", text: "Avgiftsfritt med kort" })), checks: [] },
  { id: "M3-sarskilda-villkor", title: "Skylt med egna villkor (C45)", covers: ["C45", "E30"], missing: /särskilda villkor/, transcription: sign(plate({ type: "sarskilda_villkor", text: "Särskilda bestämmelser" })), checks: [] },
  { id: "M4-pil-slutar", title: "Pil: regleringen slutar vid stolpen", covers: ["T11"], missing: /slutar gälla/, transcription: sign(PF, plate({ arrow: "slutar", text: "↓" })), checks: [] },
  { id: "M5-andamal-utan-tavla", title: "Ändamålsplats utan tavla om ändamålet", covers: ["C40"], missing: /ändamål/, transcription: sign(plate({ type: "andamalsplats", text: "Ändamålsplats" })), checks: [] },
  { id: "M6-tillstand-besokande", title: "Skrytetorp: P-skiva 6 tim 08-22, Övrig tid 24 tim, Tillstånd erfordras, Endast besökande", covers: ["TILLSTAND", "BESOKANDE"], missing: /(?=[\s\S]*tillstånd)(?=[\s\S]*Endast besökande: Endast besökande Skrytetorp)(?=[\s\S]*P-skiva 6 tim)(?=[\s\S]*24 tim)/i,
    transcription: sign(P, plate({ vehicles: ["personbil"], text: "Personbil" }), plate({ disc: true, max_minutes: 360, times: [t("08:00", "22:00")], text: "P-skiva 6 tim 08-22" }),
      plate({ text_kind: "tillstand", text: "Tillstånd erfordras" }), plate({ max_minutes: 1440, text: "Övrig tid P 24 tim" }), plate({ text_kind: "besokande", arrow: "fortsatter", text: "Endast besökande Skrytetorp" })), checks: [] },
  { id: "M7-totalvikt", title: "Förbud med tavlan Totalvikt över 3,5 t", covers: ["T5"], missing: /tyngre|totalvikt/i, transcription: sign(PF, plate({ text_kind: "totalvikt", text: "Totalvikt över 3,5 t" })), checks: [] },
  { id: "M8-strackans-langd", title: "P med tavlan 50 m", covers: ["T1", "T2"], missing: /sträcka/i, transcription: sign(P, plate({ text_kind: "straeckans_langd", text: "50 m" })), checks: [] },
  { id: "M9-totalvikt-under-p", title: "P med tavlan Totalvikt 3,5 t", covers: ["T5"], missing: /tyngre|totalvikt/i, transcription: sign(P, plate({ text_kind: "totalvikt", text: "3,5 t" })), checks: [] },
  { id: "V1-vandplats", title: "C42 Vändplats: parkering förbjuden", covers: ["C42"], transcription: sign(plate({ type: "vandplats", text: "Vändplats" })),
    checks: [{ at: "2026-12-08 10:00", user: CAR, allowed: false, reason: "Vändplats" }] },
  { id: "V2-noduppstallning", title: "E27 Nöduppställningsplats", covers: ["E27"], transcription: sign(plate({ type: "noduppstallning", text: "Nödplats" })),
    checks: [{ at: "2026-12-08 10:00", user: CAR, allowed: false, reason: "haveri" }] },
  { id: "V3-slut-andamalsplats", title: "C41 slut på ändamålsplats ovanför P", covers: ["C41", "C43"], transcription: sign(plate({ type: "slut_plats", text: "Slut ändamålsplats" }), P),
    checks: [{ at: "2026-12-08 10:00", user: CAR, allowed: true }] },
  { id: "V4-slut-ensam", title: "Bara C43 slut på vändplats", covers: ["C43"], retake: true, transcription: sign(plate({ type: "slut_plats", text: "Slut vändplats" })), checks: [] },
  { id: "V5-irrelevant-tavla", title: "P med irrelevant tavla (T9 nedsatt syn)", covers: ["T-OVRIGA"], transcription: sign(P, plate({ type: "annat", text: "Nedsatt syn" })),
    checks: [{ at: "2026-12-08 10:00", user: CAR, allowed: true }] },
  { id: "M10-enkelpil", title: "P med pil åt ett håll", covers: ["T11"], missing: /ett håll|åt det håll/i, transcription: sign(P, plate({ arrow: "borjar", fee: true, text: "Avgift →" })), checks: [] },
  { id: "V6-dubbelpil", title: "P med dubbelpil: gäller åt båda hållen", covers: ["T11"], transcription: sign(P, plate({ arrow: "fortsatter", text: "↔" })),
    checks: [{ at: "2026-12-08 10:00", user: CAR, allowed: true }] },
  // ---- must ask for a new photo, never answer
  { id: "R1-oläsbar", title: "AI: inte läsbar", retake: true, transcription: { readable: false, problem: "Bilden är suddig.", complete: false, plates: [] }, checks: [] },
  { id: "R2-otydlig-tavla", title: "En tavla otydlig", retake: true, transcription: sign(P, plate({ fee: true, legible: false, text: "Avgift ?–19" })), checks: [] },
  { id: "R3-bara-betalinfo", title: "Bara betalinfo på bilden", retake: true, transcription: sign(PAY), checks: [] },
  { id: "R4-tavla-utan-skylt", title: "Tilläggstavla utan skylt ovanför (avskuren bild)", retake: true, transcription: sign(plate({ fee: true, times: [t("08:00", "18:00")], text: "Avgift 8–18" })), checks: [] },
  { id: "R5-okand-symbol", title: "Okänd fordonssymbol", retake: true, transcription: sign(P, plate({ vehicles: ["okand"], text: "?" })), checks: [] },
  { id: "R6-ofullstandig", title: "Stolpen syns inte hela", retake: true, transcription: { ...sign(P, plate({ fee: true, times: [t("08:00", "18:00")], text: "Avgift 8–18" })), complete: false }, checks: [] },
  { id: "R8-bara-zon-slut", title: "Bara Slut på zon", retake: true, transcription: sign(plate({ type: "zon_slut", text: "Slut P ZON" })), checks: [] },
  { id: "R7-trasig-tid", title: "Tid som inte går att tolka", retake: true, transcription: sign(P, plate({ fee: true, times: [t("07:00", "l9")], text: "Avgift 7–l9" })), checks: [] },
];

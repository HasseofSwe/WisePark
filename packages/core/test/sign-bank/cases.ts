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
  notes?: string[];
  checks: Check[];
}

// ---- builders
const plate = (p: Partial<Plate>): Plate => ({
  type: "tillaggstavla", ban_symbol: "none", vehicles: [], vehicles_except: false, max_minutes: null, fee: false,
  price_per_hour: null, times: [], date_from: null, date_to: null, boende_area: null, legible: true, text: "", ...p,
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
    checks: [
      { at: "2026-12-08 10:00", user: CAR, allowed: false, reason: "Bara för lastbilar" },
      { at: "2026-12-13 03:00", user: CAR, allowed: false, reason: "Bara för lastbilar" },
      { at: "2026-12-05 13:09", user: CAR, allowed: false, reason: "Bara för lastbilar" },
      { at: "2026-12-08 10:00", user: LORRY, allowed: true, paid: true, deadline: 30 },
      { at: "2026-12-12 12:00", user: LORRY, allowed: true, paid: true, deadline: 30 },
      { at: "2026-12-11 03:00", user: LORRY, allowed: false, blockedUntil: 180, reason: "Parkeringsförbud fredag 00–06" },
      { at: "2026-12-10 23:30", user: LORRY, allowed: true, paid: false, deadline: 30 },
      { at: "2026-12-13 12:00", user: LORRY, allowed: true, paid: false, deadline: 6480 },
    ],
  },
  {
    id: "02-avgift-8-18-11-17",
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
    title: "P för rörelsehindrade med tillstånd",
    transcription: sign(P, plate({ vehicles: ["rorelsehindrad"], text: "Rörelsehindrade med särskilt tillstånd" })),
    checks: [
      { at: "2026-12-08 10:00", user: CAR, allowed: false, reason: "rörelsehindrade" },
      { at: "2026-12-08 10:00", user: PRH, allowed: true },
    ],
  },
  {
    id: "10-lastplats",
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
    title: "P för motorcykel",
    transcription: sign(P, plate({ vehicles: ["motorcykel"], text: "MC" })),
    checks: [
      { at: "2026-12-08 10:00", user: CAR, allowed: false, reason: "motorcyklar" },
      { at: "2026-12-08 10:00", user: MC, allowed: true },
    ],
  },
  {
    id: "12-buss",
    title: "P för buss",
    transcription: sign(P, plate({ vehicles: ["buss"], text: "Buss" })),
    checks: [{ at: "2026-12-08 10:00", user: CAR, allowed: false, reason: "bussar" }],
  },
  {
    id: "13-laddplats",
    title: "P laddplats för elbil som laddas",
    transcription: sign(P, plate({ vehicles: ["laddande_elbil"], text: "Laddplats" })),
    checks: [
      { at: "2026-12-08 10:00", user: CAR, allowed: false, reason: "elbilar som laddar" },
      { at: "2026-12-08 10:00", user: EV, allowed: true },
    ],
  },
  {
    id: "14-udda-datum",
    title: "Förbud att parkera på udda datum",
    transcription: sign(plate({ type: "forbud_udda_datum", text: "Parkering förbjuden udda datum" })),
    checks: [
      { at: "2026-12-08 10:00", allowed: true, deadline: 840 },
      { at: "2026-12-09 10:00", allowed: false, blockedUntil: 840, reason: "udda datum" },
    ],
  },
  {
    id: "15-sasong-vinter",
    title: "Städning onsdag 8–16 bara 1 nov–15 maj (gäller i december)",
    transcription: sign(P, plate({ ban_symbol: "parkeringsforbud", times: [t("08:00", "16:00", "plain", "wed")], date_from: "11-01", date_to: "05-15", text: "Städning Ons 8–16 1 nov–15 maj" })),
    checks: [
      { at: "2026-12-09 10:00", allowed: false, blockedUntil: 360, reason: "Städning" },
      { at: "2026-12-08 20:00", allowed: true, deadline: 720 },
    ],
  },
  {
    id: "16-sasong-sommar",
    title: "Förbud onsdag 8–16 bara 16 maj–31 okt (gäller inte i december)",
    transcription: sign(P, plate({ ban_symbol: "parkeringsforbud", times: [t("08:00", "16:00", "plain", "wed")], date_from: "05-16", date_to: "10-31", text: "Ons 8–16 16 maj–31 okt" })),
    checks: [{ at: "2026-12-09 10:00", allowed: true, deadline: null }],
  },
  {
    id: "17-forbud-bara-lastbil",
    title: "Parkeringsförbud med lastbilstavla: gäller bara lastbilar",
    transcription: sign(PF, plate({ vehicles: ["lastbil"], text: "Lastbil" })),
    checks: [
      { at: "2026-12-08 10:00", user: CAR, allowed: true },
      { at: "2026-12-08 10:00", user: LORRY, allowed: false },
    ],
  },
  {
    id: "18-forbud-galler-ej-prh",
    title: "Parkeringsförbud, gäller ej rörelsehindrade med tillstånd",
    transcription: sign(PF, plate({ vehicles: ["rorelsehindrad"], vehicles_except: true, text: "Gäller ej rörelsehindrade med tillstånd" })),
    checks: [
      { at: "2026-12-08 10:00", user: CAR, allowed: false },
      { at: "2026-12-08 10:00", user: PRH, allowed: true },
    ],
  },
  {
    id: "19-separat-tidtavla",
    title: "P, tavla 'Avgift' och separat tavla '9–17'",
    transcription: sign(P, plate({ fee: true, text: "Avgift" }), plate({ times: [t("09:00", "17:00")], text: "9–17" })),
    checks: [
      { at: "2026-12-08 10:00", allowed: true, paid: true, paidUntil: 420 },
      { at: "2026-12-08 18:00", allowed: true, paid: false },
    ],
  },
  {
    id: "20-boende",
    title: "P Avgift 7–19 (11–17) Boende Kungsholmen",
    transcription: sign(P, plate({ fee: true, times: [t("07:00", "19:00"), t("11:00", "17:00", "paren")], text: "Avgift 7–19 (11–17)" }), plate({ boende_area: "Kungsholmen", text: "Boende Kungsholmen" })),
    notes: ["Boende Kungsholmen"],
    checks: [{ at: "2026-12-08 10:00", allowed: true, paid: true, paidUntil: 540 }],
  },
  {
    id: "21-fred-natt-overgang",
    title: "Förbud natt mot fredag: torsdag 23:30 får man stå 30 min",
    transcription: sign(P, plate({ ban_symbol: "parkeringsforbud", times: [t("00:00", "06:00", "plain", "fri")], text: "Fred 0–6" })),
    checks: [{ at: "2026-12-10 23:30", allowed: true, deadline: 30 }],
  },
  // ---- must ask for a new photo, never answer
  { id: "R1-oläsbar", title: "AI: inte läsbar", retake: true, transcription: { readable: false, problem: "Bilden är suddig.", complete: false, plates: [] }, checks: [] },
  { id: "R2-otydlig-tavla", title: "En tavla otydlig", retake: true, transcription: sign(P, plate({ fee: true, legible: false, text: "Avgift ?–19" })), checks: [] },
  { id: "R3-bara-betalinfo", title: "Bara betalinfo på bilden", retake: true, transcription: sign(PAY), checks: [] },
  { id: "R4-tavla-utan-skylt", title: "Tilläggstavla utan skylt ovanför (avskuren bild)", retake: true, transcription: sign(plate({ fee: true, times: [t("08:00", "18:00")], text: "Avgift 8–18" })), checks: [] },
  { id: "R5-okand-symbol", title: "Okänd fordonssymbol", retake: true, transcription: sign(P, plate({ vehicles: ["okand"], text: "?" })), checks: [] },
  { id: "R6-ofullstandig", title: "Stolpen syns inte hela", retake: true, transcription: { ...sign(P, plate({ fee: true, times: [t("08:00", "18:00")], text: "Avgift 8–18" })), complete: false }, checks: [] },
  { id: "R7-trasig-tid", title: "Tid som inte går att tolka", retake: true, transcription: sign(P, plate({ fee: true, times: [t("07:00", "l9")], text: "Avgift 7–l9" })), checks: [] },
];

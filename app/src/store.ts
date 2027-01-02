/**
 * Everything the app remembers, saved on the phone. When sign-in is on,
 * this is what gets synced to the account.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { boendePaidOn, boendeState, pruneHistory, stockholmDate, type BoendePeriod, type HistoryDetails, type LatLng, type PlaceRule, type Rule, type SessionStatus, type VehicleKind, type VehicleProfile } from "../../packages/core/src/index.ts";
import type { Lang } from "./i18n";
import type { SideInfo } from "./api";

export interface Car {
  plate: string;
  note?: string;
  /** Personbil (default), elbil, lastbil or motorcykel. Unset = not asked yet (treated as personbil). */
  vehicle?: VehicleKind;
  /** Parkeringstillstånd för rörelsehindrade. */
  prh?: boolean;
  /** Boendeparkering: area name, e.g. "Södermalm". */
  boende?: string | null;
  /** Boendekod to type in the parking app, e.g. "30". */
  boendeCode?: string | null;
  /** The paid period (30 days, day or subscription). Unset = not tracked. */
  boendePeriod?: BoendePeriod | null;
}

/** The car the user drives now (vehicle type + permits for the answer). */
export function currentCar(st: Pick<AppState, "cars" | "selectedPlate">): Car | null {
  return st.cars.find((c) => c.plate === st.selectedPlate) ?? st.cars[0] ?? null;
}
export type VehicleInfo = Pick<Car, "vehicle" | "prh" | "boende"> & Partial<Pick<Car, "boendePeriod">>;
/** Boende counts only with a subscription or a saved period covering today. Expired, not started or not saved: the fee applies. */
export function carProfile(c: VehicleInfo | null | undefined, now = new Date()): VehicleProfile {
  const today = stockholmDate(now);
  const paid = boendePaidOn(c?.boendePeriod, today);
  const noPeriod = !paid && boendeState(c?.boendePeriod, today).kind === "none";
  const area = c?.boende || null;
  return { vehicle: c?.vehicle ?? "personbil", prh: !!c?.prh, boende: paid ? area : null, boendeUnpaid: paid || noPeriod ? null : area, boendeNoPeriod: noPeriod ? area : null };
}
/** Vehicle type and permits for the answer: the chosen car, or what the intro asked if no car is saved. */
export function userProfile(st: Pick<AppState, "cars" | "selectedPlate" | "vehicleDefault">): VehicleProfile {
  return carProfile(currentCar(st) ?? st.vehicleDefault);
}
export interface Place {
  id: string; name: string; lat: number; lng: number;
  /** Ask "start watching?" when the car stops here. */
  auto: boolean;
  /** "Dalagatan 34" */
  address?: string;
  /** The user's own no-parking times here (street cleaning etc). */
  rules?: PlaceRule[];
  /** Rules were prefilled from Stockholm's data. */
  fromCity?: boolean;
  /** Remind before every cleaning day here (evening before + one hour before). */
  cleanRemind?: boolean;
  /** Own cleaning reminder times for this place; missing = the standard from Mina platser. */
  cleanTimes?: { eveMin: number | null; aheadMin: number; beforeMin: number };
  /** Scheduled reminder ids, so they can be replaced. */
  cleanIds?: string[];
}
export interface SignPhoto { id: string; uri: string; at: number; lat?: number; lng?: number; street?: string; sessionId?: string }
export interface NotifSettings {
  /** "Har du parkerat?" and saved places */
  parked: boolean;
  /** Time running out / fee starts */
  soon: boolean;
  /** Street cleaning / no-parking starts */
  move: boolean;
  /** "Du har åkt" */
  departure: boolean;
  pdisc: boolean;
  /** Day before a holiday */
  seasonal: boolean;
  soonMinutes: number;
  /** Seconds after you leave the car until the "start the parking?" notice. 0 = at once. */
  exitDelaySec: number;
  /** Minimum minutes between two "left the car" notices (0 = no limit). */
  exitGapMin?: number;
  /** Minutes until a second "don't forget to start parking" reminder if the first notice was left alone (0 = off). */
  reminderMin?: number;
  /** Street-cleaning reminders: time of day the evening before (minutes after midnight, null = off) and minutes before the cleaning (null/0 = off). */
  cleanEveMin?: number | null;
  cleanBeforeMin?: number | null;
  cleanAheadMin?: number | null;
  /** Android: keep the quiet "Parkerad på …" row in the notification bar while parking is active (default on). */
  ongoingShow?: boolean;
  /** Mina platser: remind 24 / 12 / 2 hours before the ban where the car stands. */
  place24: boolean;
  place12: boolean;
  place2: boolean;
  /** Boendeparkering: 3 days before, 1 day before (18:00) and the morning of the last day. */
  boende3: boolean;
  boende1: boolean;
  boende0: boolean;
}
export const defaultNotif: NotifSettings = { parked: true, soon: true, move: true, departure: true, pdisc: true, seasonal: true, soonMinutes: 15, exitDelaySec: 60, exitGapMin: 5, reminderMin: 15, cleanEveMin: 1200, cleanBeforeMin: 60, place24: true, place12: true, place2: false, boende3: true, boende1: true, boende0: true, ongoingShow: true };
/** A sign photo kept with a parking (proof). Stays on the phone. */
export interface HistoryPhoto { id: string; uri: string; at: number; lat?: number; lng?: number }
export interface HistoryItem {
  street: string; zone: string | null; start: number; end: number;
  /** Receipt from the payment partner, or our estimate (details.costEstimated). */
  costSek?: number; lat?: number; lng?: number;
  details?: HistoryDetails;
  photos?: HistoryPhoto[];
}
export interface ActiveParking {
  sessionId: string;
  partnerSessionId?: string;
  status: SessionStatus;
  paid: boolean;
  startedAt: number;
  /** When the user must act (move/pay), epoch ms; null if no limit known. */
  deadlineAt: number | null;
  deadlineReason: string | null;
  reminderIds: string[];
  reminders: { at: number; title: string; body: string; kind?: "end" | "move" | "paid" }[];
  /** End time the user chose (paid time in their app). Null = until the rules say move. */
  endAt?: number | null;
  street: string;
  zoneCode: string | null;
  parkedAt: LatLng;
  watchSince: number;
  departed: boolean;
  departureNoticeId?: string | null;
  /** For the history: what the app answered, the car, payment app and the rules for the fee estimate. */
  answer?: HistoryDetails["answer"];
  plate?: string;
  operatorId?: string | null;
  customApp?: string | null;
  accuracy?: number;
  paidRules?: Rule[];
  /** "Regler här" on Min parkering (max 3 short lines, no prices) and what the warning row says. */
  ruleLines?: string[];
  ruleWarn?: "city" | "none";
  /** The answer when the parking started: allowed, forbidden, or the sign must be checked. Missing in parkings from older versions. */
  verdict?: "ok" | "no" | "check";
  /** Why it is forbidden ("Lastplats"), and when the ban ends (epoch ms). */
  banReason?: string | null;
  banUntil?: number | null;
  /** Residents' permit applies: no fee. */
  noFee?: boolean;
}

/** Where the car stood when "you left the car" fired (saved by the closed app). */
export interface ExitSpot { lat: number; lng: number; at: number; street: string; zoneCode: string | null }
export function recentExit(st: Pick<AppState, "lastExit" | "active">, now = Date.now()): ExitSpot | null {
  const e = st.lastExit;
  return e && !st.active && now - e.at < 12 * 3600_000 ? e : null;
}

export interface AppState {
  /** Latest spot saved at "you left the car"; shown as the car until a parking starts. */
  lastExit?: ExitSpot | null;
  /** WisePark ended the parking by itself when you drove off: shown once on Min parkering. */
  /** Where the car was parked (last 30 days, on the phone only): for "Du har parkerat här flera gånger". */
  parkLog?: { lat: number; lng: number; at: number }[];
  /** Spots where the user said "Inte nu" to saving. */
  repeatDismissed?: { lat: number; lng: number }[];
  /** Street sides with different rules, asked after the parking has started (a card in Min parkering). */
  sideAsk?: { lat: number; lng: number; accuracy: number; sides: [SideInfo, SideInfo] } | null;
  /** Sign reads left (from the last answer from the server). */
  signLeft?: { month: number; day: number; at: number } | null;
  endedNotice?: { street: string; at: number } | null;
  lang: Lang | null;
  cars: Car[];
  selectedPlate: string | null;
  /** "Vad kör du?" answered before any car was saved; new cars start with it. */
  vehicleDefault?: VehicleInfo | null;
  operatorId: string | null;
  customApp?: string | null;
  studded: boolean;
  /** Speak "Dubbdäck förbjudet på Hornsgatan" while driving (needs studded). */
  studVoice: boolean;
  detectParking: boolean;
  places: Place[];
  history: HistoryItem[];
  /** Start times of parkings the user deleted (removed from the account on next sync). */
  historyRemoved?: number[];
  active: ActiveParking | null;
  email: string | null;
  /** The account has a password (set in the app): Konto shows "Byt lösenord" instead of "Skapa lösenord". */
  hasPassword?: boolean;
  /** Opened from the reset-password link: Konto asks for a new password. */
  askNewPassword?: boolean;
  /** Light/dark look. Unset = follow the phone. */
  theme?: "system" | "light" | "dark";
  signPhotos: SignPhoto[];
  onboarded: boolean;
  notif: NotifSettings;
  seasonalNoticeId: string | null;
  /** Scheduled boendeparkering reminders, and what they were planned for. */
  boendeNoticeIds?: string[];
  boendeKey?: string;
  /**
   * What was last saved to the account (syncKey). If the app closed before a
   * change reached the account, the phone's copy must win over the account's
   * older copy on the next start.
   */
  syncedKey?: string;
}

export const initialState: AppState = {
  lang: null,
  cars: [],
  selectedPlate: null,
  operatorId: null,
  studded: false,
  studVoice: true,
  detectParking: false,
  places: [],
  history: [],
  active: null,
  email: null,
  signPhotos: [],
  onboarded: false,
  notif: defaultNotif,
  seasonalNoticeId: null,
};

const KEY = "wp.state.v1";

export async function loadState(): Promise<AppState> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const s = { ...initialState, ...JSON.parse(raw) };
      return { ...s, notif: { ...defaultNotif, ...s.notif }, history: pruneHistory(s.history ?? [], Date.now()) };
    }
    // Migrate from the first skeleton version.
    const [plate, op] = await Promise.all([AsyncStorage.getItem("sp.plate"), AsyncStorage.getItem("wp.operator")]);
    return { ...initialState, cars: plate ? [{ plate }] : [], selectedPlate: plate, operatorId: op };
  } catch {
    return initialState;
  }
}

export async function saveState(s: AppState): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(s));
}

export async function clearState(): Promise<void> {
  await AsyncStorage.multiRemove([KEY, "sp.plate", "wp.operator", "wp.bg"]);
}

export const newId = () => Math.random().toString(36).slice(2, 10);

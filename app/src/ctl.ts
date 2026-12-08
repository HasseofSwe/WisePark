import type { HazardKind, Operator } from "../../packages/core/src/index.ts";
import type { SpacingCheck } from "./spacing";
import type { CheckResult } from "./api";
import type { AppState, Place } from "./store";
import type { CarPlace } from "./place-alerts";

export type Fix = { lat: number; lng: number; accuracy: number };
export type Overlay = "zone" | "pdisc" | "season" | "operator" | "spacing" | "measure" | "carphoto" | "boende" | null;

/** What screens can read and do. Implemented in App.tsx. */
export interface Ctl {
  st: AppState;
  operator: Operator | null;
  busy: boolean;
  error: string | null;
  message: string | null;
  /** Latest check for where the user is (start screen). */
  here: { fix: Fix; check: CheckResult } | null;
  hereStatus: "idle" | "locating" | "denied" | "ok" | "error";
  /** Where to centre the map before the first answer (last known position), or null. */
  mapPos: { lat: number; lng: number } | null;
  /** After a sign-in: shows it at once, fetches and merges the account in the background. after(hadData) runs when that is done. */
  signedIn: (email: string, patch: Partial<AppState>, after?: (hadData: boolean) => void) => void;
  /** Check shown on the zone screen (after "Jag har parkerat"). */
  parkCheck: { fix: Fix; check: CheckResult } | null;
  /** Looking for the position ("gps", best fix so far) or the rules for it ("rules").
   *  "park" = after "Jag har parkerat", "here" = the start screen. */
  seek: { for: "park" | "here"; stage: "gps" | "rules"; fix: Fix | null } | null;
  /** Fetch the city's rules again for the same position (after a network error). */
  retryRules: () => Promise<void>;
  /** Leave the "Jag har parkerat" view while it is still looking. */
  cancelSeek: () => void;
  /** Counts requests to pick the place on the map (the start screen opens the picker). */
  pickReq: number;
  requestPick: () => void;
  bgRunning: boolean;
  /** Distance to crossings, junctions and bus stops where the car is. */
  spacing: { status: "idle" | "checking" | "done" | "error"; check: SpacingCheck | null };
  recheckSpacing: () => Promise<void>;
  /** What the camera measures to. */
  measureKind: HazardKind;
  setMeasureKind: (k: HazardKind) => void;
  update: (patch: Partial<AppState>) => void;
  go: (o: Overlay) => void;
  /** Open a page. Pages under a tab (Fota skylt, Historik, Konto…) remember where they were opened from. */
  showTab: (t: import("./ui/kit").Tab) => void;
  /** Back from a page under a tab: to where it was opened from. */
  back: () => void;
  locateHere: (ask: boolean) => Promise<void>;
  iParked: () => Promise<void>;
  confirm: (opts: { pay: boolean; openOperator: boolean; minutes?: number | null; paidIn?: string | null }) => Promise<void>;
  /** Counts requests to open "Förläng" on Min parkering (from the map). */
  extendReq: number;
  requestExtend: () => void;
  extend: (minutes: number, openApp: boolean) => Promise<void>;
  /** Use a place picked on the map instead of GPS. */
  setManualPlace: (lat: number, lng: number) => Promise<void>;
  manualPlace: boolean;
  stop: () => Promise<void>;
  openOperator: (zone: string | null) => Promise<void>;
  pickOperator: (op: Operator) => void;
  simulateDeparture: () => Promise<void>;
  stillParked: () => void;
  /** GPS position now (asks for permission), or null. */
  fixNow: () => Promise<Fix | null>;
  /** Add (new id) or replace a saved place. */
  savePlace: (p: Place) => void;
  setPlace: (id: string, patch: Partial<Place> | null) => void;
  /** Which saved place the car stands at, and the next ban there. */
  carPlace: CarPlace;
  /** The car stands at this place (null = none): reminders before the ban there. */
  setCarAt: (placeId: string | null, place?: Place) => Promise<void>;
  /** Two places very close: ask which one. */
  askPlaces: [string, string] | null;
  answerAsk: (placeId: string | null) => Promise<void>;
  /** Hours before a ban to remind (from Notiser). */
  placeHours: number[];
  startPDisc: (leaveBy: number, remindAt: number) => Promise<void>;
  deleteAll: () => Promise<void>;
  /** Saves the photo and returns the rules where it was taken. */
  /** Saves the photo with place; returns the city rules there and the place. */
  parkWithCheck: (check: CheckResult, place?: { lat: number; lng: number }) => Promise<void>;
  addSignPhoto: (uri: string) => Promise<{ check: CheckResult | null; place?: { lat: number; lng: number } }>;
  clearMessages: () => void;
}

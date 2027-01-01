import type { CheckResult } from "./api";
import type { AppState } from "./store";

export type Fix = { lat: number; lng: number; accuracy: number };
export type Overlay = "zone" | "car" | "nearby" | null;

/** What screens can read and do. Implemented in App.tsx. */
export interface Ctl {
  st: AppState;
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
  update: (patch: Partial<AppState>) => void;
  go: (o: Overlay) => void;
  /** Open a page. Pages under a tab (Konto, Om…) remember where they were opened from. */
  showTab: (t: import("./ui/kit").Tab) => void;
  /** Back from a page under a tab: to where it was opened from. */
  back: () => void;
  locateHere: (ask: boolean) => Promise<void>;
  iParked: () => Promise<void>;
  /** "Starta parkering": copies the address, opens the parking app at once, then saves the parking and checks the rules in the background. */
  startNow: (noOpen?: boolean) => Promise<void>;
  /** Used by the street-side card: tell the user at once when the chosen side is banned. */
  warnIfBanned: (check: CheckResult) => void;
  /** Start the parking (after the answer is shown). */
  confirm: (minutes?: number, override?: { fix: Fix; check: CheckResult }) => Promise<void>;
  /** Lengthen the chosen parking time by this many minutes (capped at the rules' deadline). */
  extend: (minutes: number) => Promise<void>;
  /** Set the parking time to this many minutes from now (null = until the rules say move), capped at the rules' deadline, and re-plan the reminder. */
  setDuration: (minutes: number | null) => Promise<void>;
  /** Use a place picked on the map instead of GPS. */
  setManualPlace: (lat: number, lng: number) => Promise<void>;
  manualPlace: boolean;
  stop: () => Promise<void>;
  /** GPS position now (asks for permission), or null. */
  fixNow: () => Promise<Fix | null>;
  deleteAll: () => Promise<void>;
  /** Saves the photo with place; returns the city rules there and the place. */
  parkWithCheck: (check: CheckResult, place?: { lat: number; lng: number }) => Promise<void>;
  addSignPhoto: (uri: string) => Promise<{ check: CheckResult | null; place?: { lat: number; lng: number } }>;
  clearMessages: () => void;
  /** A short message at the top that disappears by itself (like a phone toast). */
  toast: (text: string) => void;
}

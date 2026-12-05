import type { HazardKind, Operator } from "../../packages/core/src/index.ts";
import type { SpacingCheck } from "./spacing";
import type { CheckResult } from "./api";
import type { AppState, Place } from "./store";

export type Fix = { lat: number; lng: number; accuracy: number };
export type Overlay = "zone" | "pdisc" | "season" | "operator" | "spacing" | "measure" | "carphoto" | null;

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
  /** Check shown on the zone screen (after "Jag har parkerat"). */
  parkCheck: { fix: Fix; check: CheckResult } | null;
  bgRunning: boolean;
  /** Distance to crossings, junctions and bus stops where the car is. */
  spacing: { status: "idle" | "checking" | "done" | "error"; check: SpacingCheck | null };
  recheckSpacing: () => Promise<void>;
  /** What the camera measures to. */
  measureKind: HazardKind;
  setMeasureKind: (k: HazardKind) => void;
  update: (patch: Partial<AppState>) => void;
  go: (o: Overlay) => void;
  openMenu: () => void;
  showTab: (t: import("./ui/kit").Tab) => void;
  locateHere: (ask: boolean) => Promise<void>;
  iParked: () => Promise<void>;
  confirm: (opts: { pay: boolean; openOperator: boolean; minutes?: number | null }) => Promise<void>;
  extend: (minutes: number, openApp: boolean) => Promise<void>;
  /** Use a place picked on the map instead of GPS. */
  setManualPlace: (lat: number, lng: number) => Promise<void>;
  manualPlace: boolean;
  stop: () => Promise<void>;
  openOperator: (zone: string | null) => Promise<void>;
  pickOperator: (op: Operator) => void;
  simulateDeparture: () => Promise<void>;
  stillParked: () => void;
  addPlaceHere: (name: string) => Promise<void>;
  setPlace: (id: string, patch: Partial<Place> | null) => void;
  startPDisc: (leaveBy: number, remindAt: number) => Promise<void>;
  deleteAll: () => Promise<void>;
  /** Saves the photo and returns the rules where it was taken. */
  /** Saves the photo with place; returns the city rules there and the place. */
  parkWithCheck: (check: CheckResult, place?: { lat: number; lng: number }) => Promise<void>;
  addSignPhoto: (uri: string) => Promise<{ check: CheckResult | null; place?: { lat: number; lng: number } }>;
  clearMessages: () => void;
}

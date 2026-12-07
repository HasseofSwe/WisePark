/**
 * Account sync: what the app keeps on the phone <-> rows in Supabase.
 * Pure functions, so they can be tested without a server.
 */
import { HISTORY_CAP } from "./history.ts";

export interface SyncCar { plate: string; note?: string }
export interface SyncPlace { id: string; name: string; lat: number; lng: number; auto: boolean }
export interface SyncHistory {
  street: string; zone: string | null; start: number; end: number; costSek?: number; lat?: number; lng?: number;
  /** Extra details (car, payment app, the app's answer, proof id). Kept in one jsonb column. */
  details?: HistoryDetails;
}
/** What else is remembered about a parking. Sign photos stay on the phone. */
export interface HistoryDetails {
  plate?: string;
  operatorId?: string | null;
  /** Started with "Betala i …" */
  paid?: boolean;
  /** The fee is our estimate from the rules, not a receipt. */
  costEstimated?: boolean;
  /** GPS accuracy in metres when parking. */
  accuracy?: number;
  /** What the app answered when parking started. */
  answer?: { tone: "ok" | "warn" | "no" | "info"; label: string; big: string; sub: string };
  proofId?: string;
}
export interface SyncSettings {
  lang: string | null;
  operatorId: string | null;
  selectedPlate: string | null;
  studded: boolean;
  detectParking: boolean;
  notif: Record<string, unknown>;
}
export interface AccountData {
  cars: SyncCar[];
  places: SyncPlace[];
  history: SyncHistory[];
  /** null = the account has no settings saved yet. */
  settings: SyncSettings | null;
}

export const HISTORY_MAX = HISTORY_CAP;

// ---- rows (table columns) ----
export interface ProfileRow { user_id: string; lang: string | null; operator_id: string | null; selected_plate: string | null; studded: boolean; detect_parking: boolean; notif: Record<string, unknown> }
export interface VehicleRow { user_id: string; license_plate: string; nickname: string | null }
export interface PlaceRow { user_id: string; id: string; name: string; lat: number; lng: number; auto: boolean }
export interface HistoryRow { user_id: string; started_at: string; ended_at: string; street: string; zone_code: string | null; cost_sek: number | null; lat: number | null; lng: number | null; details?: HistoryDetails | null }

export function toRows(userId: string, d: AccountData) {
  const s = d.settings;
  return {
    profile: s ? {
      user_id: userId, lang: s.lang, operator_id: s.operatorId, selected_plate: s.selectedPlate,
      studded: s.studded, detect_parking: s.detectParking, notif: s.notif,
    } satisfies ProfileRow : null,
    vehicles: d.cars.map((c): VehicleRow => ({ user_id: userId, license_plate: c.plate, nickname: c.note ?? null })),
    places: d.places.map((p): PlaceRow => ({ user_id: userId, id: p.id, name: p.name.slice(0, 60), lat: p.lat, lng: p.lng, auto: p.auto })),
    history: d.history.slice(0, HISTORY_MAX).map((h): HistoryRow => ({
      user_id: userId,
      started_at: new Date(h.start).toISOString(),
      ended_at: new Date(Math.max(h.end, h.start)).toISOString(),
      street: h.street.slice(0, 120),
      zone_code: h.zone,
      cost_sek: h.costSek ?? null,
      lat: h.lat ?? null,
      lng: h.lng ?? null,
      details: h.details ?? null,
    })),
  };
}

export function fromRows(r: { profile: ProfileRow | null; vehicles: VehicleRow[]; places: PlaceRow[]; history: HistoryRow[] }): AccountData {
  return {
    settings: r.profile ? {
      lang: r.profile.lang, operatorId: r.profile.operator_id, selectedPlate: r.profile.selected_plate,
      studded: r.profile.studded, detectParking: r.profile.detect_parking, notif: r.profile.notif ?? {},
    } : null,
    cars: r.vehicles.map((v) => (v.nickname ? { plate: v.license_plate, note: v.nickname } : { plate: v.license_plate })),
    places: r.places.map((p) => ({ id: p.id, name: p.name, lat: p.lat, lng: p.lng, auto: p.auto })),
    history: r.history
      .map((h) => {
        const item: SyncHistory = { street: h.street, zone: h.zone_code, start: Date.parse(h.started_at), end: Date.parse(h.ended_at) };
        if (h.cost_sek !== null) item.costSek = Number(h.cost_sek);
        if (h.lat !== null && h.lng !== null) { item.lat = h.lat; item.lng = h.lng; }
        if (h.details) item.details = h.details;
        return item;
      })
      .sort((a, b) => b.start - a.start),
  };
}

/**
 * Signing in to an existing account on a phone that already has data:
 * keep everything from both, the account's settings win.
 */
export function mergeAccount(local: AccountData, remote: AccountData, removedStarts: number[] = []): AccountData {
  const cars = [...remote.cars];
  for (const c of local.cars) if (!cars.some((x) => x.plate === c.plate)) cars.push(c);

  const places = [...remote.places];
  for (const p of local.places) if (!places.some((x) => x.id === p.id)) places.push(p);

  const byStart = new Map<number, SyncHistory>();
  // Remote first, so the phone's copy (which has the photos) wins; removed on the phone stays removed.
  for (const h of [...remote.history, ...local.history]) byStart.set(h.start, { ...byStart.get(h.start), ...h });
  for (const s of removedStarts) byStart.delete(s);
  const history = [...byStart.values()].sort((a, b) => b.start - a.start).slice(0, HISTORY_MAX);

  const base = remote.settings ?? local.settings;
  let settings = base;
  if (base) {
    const plates = cars.map((c) => c.plate);
    const pick = [base.selectedPlate, local.settings?.selectedPlate].find((p) => p && plates.includes(p)) ?? plates[0] ?? null;
    settings = { ...base, selectedPlate: pick, notif: { ...(local.settings?.notif ?? {}), ...base.notif } };
  }
  return { cars, places, history, settings };
}

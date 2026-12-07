/**
 * Account + sync with Supabase.
 *
 * Every phone gets an anonymous user, so cars, places, history and settings
 * are backed up from the start. Adding an email turns that same user into a
 * permanent account. Signing in with an email that already has an account
 * (new phone) fetches its data and merges it with what is on the phone.
 */
import { AppState as RNAppState, Platform } from "react-native";
import { HISTORY_KEEP_DAYS, HISTORY_MAX, fromRows, mergeAccount, toRows, type AccountData, type HistoryRow, type PlaceRow, type ProfileRow, type VehicleRow } from "../../packages/core/src/index.ts";
import { BACKEND, supabase } from "./api";
import type { AppState, Car, Place } from "./store";

// Keep the session fresh only while the app is in front (Supabase's advice for React Native).
if (BACKEND && Platform.OS !== "web") {
  RNAppState.addEventListener("change", (s) => {
    if (s === "active") supabase!.auth.startAutoRefresh();
    else supabase!.auth.stopAutoRefresh();
  });
}

let signingIn: Promise<string | null> | null = null;

/** Id of the signed-in user; signs in anonymously if needed. Null without backend or network. */
export function ensureUser(): Promise<string | null> {
  if (!BACKEND) return Promise.resolve(null);
  signingIn ??= (async () => {
    try {
      const { data } = await supabase!.auth.getSession();
      if (data.session) return data.session.user.id;
      const { data: anon, error } = await supabase!.auth.signInAnonymously();
      if (error) throw error;
      return anon.user?.id ?? null;
    } catch (e) {
      console.warn("[account] sign-in failed", e);
      return null;
    } finally {
      signingIn = null;
    }
  })();
  return signingIn;
}

export function accountData(st: AppState): AccountData {
  return {
    cars: st.cars.map((c) => (c.note ? { plate: c.plate, note: c.note } : { plate: c.plate })),
    places: st.places,
    // Sign photos stay on the phone; the rest of each parking is backed up.
    history: st.history.map(({ photos: _photos, ...h }) => h),
    settings: {
      lang: st.lang, operatorId: st.operatorId, selectedPlate: st.selectedPlate,
      studded: st.studded, detectParking: st.detectParking,
      // Kept in the settings blob so no database change is needed:
      // the voice setting and each place's own rules and address.
      notif: { ...st.notif, studVoice: st.studVoice, placeExtra: placeExtra(st.places), carExtra: carExtra(st.cars) },
    },
  };
}

type CarExtra = Record<string, Pick<Car, "vehicle" | "prh" | "boende" | "boendeCode" | "boendePeriod">>;
/** Vehicle type and permits per car (kept in the settings blob, no database change). */
function carExtra(cars: Car[]): CarExtra {
  const out: CarExtra = {};
  for (const c of cars) if (c.vehicle || c.prh || c.boende) out[c.plate] = { vehicle: c.vehicle, prh: c.prh, boende: c.boende, boendeCode: c.boendeCode, boendePeriod: c.boendePeriod };
  return out;
}

type PlaceExtra = Record<string, Pick<Place, "address" | "rules" | "fromCity">>;
function placeExtra(places: Place[]): PlaceExtra {
  const out: PlaceExtra = {};
  for (const p of places) if (p.rules?.length || p.address) out[p.id] = { address: p.address, rules: p.rules, fromCity: p.fromCity };
  return out;
}

/** The part of the app state that is synced; changes to it trigger a push. */
export const syncKey = (st: AppState) => JSON.stringify(accountData(st));

const inList = (xs: string[]) => `(${xs.map((x) => `"${x.replace(/"/g, "")}"`).join(",")})`;
let lastPushed = "";
/** After a sign-in: push everything again to the (maybe new) user. */
export const resetSyncMark = () => { lastPushed = ""; };
/**
 * The user the phone's data was last saved to or fetched from in this run.
 * If the signed-in user changes without a fetch (e.g. a save fires right
 * after logging in to an existing account, or the fetch failed), the phone's
 * list is not the account's list: add to the account, but never delete
 * cars or places there that the phone simply has not fetched yet.
 */
let syncedUid: string | null = null;

/** Saves the phone's data to the account. Returns false if it could not (offline etc.). */
export async function pushAccount(st: AppState, onSaved?: (key: string) => void): Promise<boolean> {
  const key = syncKey(st);
  if (key === lastPushed) { onSaved?.(key); return true; }
  const uid = await ensureUser();
  if (!uid) return false;
  const sb = supabase!;
  const rows = toRows(uid, accountData(st));
  const mayDelete = syncedUid === null || syncedUid === uid;
  try {
    const results = await Promise.all([
      rows.profile ? sb.from("profiles").upsert({ ...rows.profile, updated_at: new Date().toISOString() }) : null,
      rows.vehicles.length ? sb.from("vehicles").upsert(rows.vehicles, { onConflict: "user_id,license_plate" }) : null,
      rows.places.length ? sb.from("places").upsert(rows.places.map((p) => ({ ...p, updated_at: new Date().toISOString() })), { onConflict: "user_id,id" }) : null,
      rows.history.length ? upsertHistory(rows.history) : null,
    ]);
    // Removed on the phone → remove in the account.
    const plates = rows.vehicles.map((v) => v.license_plate);
    const placeIds = rows.places.map((p) => p.id);
    const gone = (st.historyRemoved ?? []).map((ms) => new Date(ms).toISOString());
    const cutoff = new Date(Date.now() - HISTORY_KEEP_DAYS * 86_400_000).toISOString();
    const removes = !mayDelete ? [] : await Promise.all([
      gone.length ? sb.from("parking_history").delete().eq("user_id", uid).in("started_at", gone) : null,
      // Kept for two years, then removed from the account too.
      sb.from("parking_history").delete().eq("user_id", uid).lt("started_at", cutoff),
      plates.length ? sb.from("vehicles").delete().eq("user_id", uid).not("license_plate", "in", inList(plates)) : sb.from("vehicles").delete().eq("user_id", uid),
      placeIds.length ? sb.from("places").delete().eq("user_id", uid).not("id", "in", inList(placeIds)) : sb.from("places").delete().eq("user_id", uid),
    ]);
    const failed = [...results, ...removes].find((r) => r?.error);
    if (failed?.error) throw failed.error;
    lastPushed = key;
    syncedUid = uid;
    onSaved?.(key);
    return true;
  } catch (e) {
    console.warn("[account] sync failed", e);
    return false;
  }
}

let historyDetailsColumn = true;
/** History rows; without the "details" column (SQL not run yet) the rest is still saved. */
async function upsertHistory(rows: HistoryRow[]) {
  const sb = supabase!;
  if (historyDetailsColumn) {
    const r = await sb.from("parking_history").upsert(rows, { onConflict: "user_id,started_at" });
    if (!r.error || !/details/i.test(r.error.message ?? "")) return r;
    historyDetailsColumn = false;
  }
  return sb.from("parking_history").upsert(rows.map(({ details: _d, ...r }) => r), { onConflict: "user_id,started_at" });
}

/** Everything saved in the signed-in account. */
export async function pullAccount(): Promise<AccountData | null> {
  const uid = await ensureUser();
  if (!uid) return null;
  const sb = supabase!;
  const [p, v, pl, h] = await Promise.all([
    sb.from("profiles").select("*").eq("user_id", uid).maybeSingle(),
    sb.from("vehicles").select("user_id, license_plate, nickname").eq("user_id", uid).order("created_at"),
    sb.from("places").select("user_id, id, name, lat, lng, auto").eq("user_id", uid),
    sb.from("parking_history").select("*").eq("user_id", uid).order("started_at", { ascending: false }).limit(HISTORY_MAX),
  ]);
  const err = p.error ?? v.error ?? pl.error ?? h.error;
  if (err) throw err;
  syncedUid = uid;
  return fromRows({
    profile: p.data as ProfileRow | null,
    vehicles: (v.data ?? []) as VehicleRow[],
    places: (pl.data ?? []) as PlaceRow[],
    history: (h.data ?? []) as HistoryRow[],
  });
}

/**
 * Everything saved in the account, if this phone is signed in with an email
 * (not an anonymous user). Run when the app starts, before the first save,
 * so places, cars and history saved on another phone or before a reinstall
 * come back. Null if anonymous, offline or no backend.
 */
export async function pullIfSignedIn(): Promise<AccountData | null> {
  if (!BACKEND) return null;
  const { data: s } = await supabase!.auth.getSession();
  if (!s.session || s.session.user.is_anonymous) return null;
  return pullAccount();
}

/** The phone has changes that never reached the account (app closed, offline). */
export const hasUnsavedChanges = (st: AppState) => !!st.syncedKey && st.syncedKey !== syncKey(st);

/**
 * Patch for the app state after signing in to an existing account.
 * phoneWins: the phone's own changes are newer than the account's (see
 * hasUnsavedChanges), so its places, cars and settings win; anything only in
 * the account is still added.
 */
export function mergedState(st: AppState, remote: AccountData, phoneWins = false): Partial<AppState> {
  const mine = accountData(st);
  const m = phoneWins ? mergeAccount(remote, mine, st.historyRemoved ?? []) : mergeAccount(mine, remote, st.historyRemoved ?? []);
  const localHistory = new Map(st.history.map((h) => [h.start, h]));
  const s = m.settings!;
  const { studVoice, placeExtra: extra, carExtra: cextra, ...notif } = s.notif as Partial<AppState["notif"]> & { studVoice?: boolean; placeExtra?: PlaceExtra; carExtra?: CarExtra };
  const localCars = new Map(st.cars.map((c) => [c.plate, c]));
  const local = new Map(st.places.map((p) => [p.id, p]));
  return {
    cars: m.cars.map((c) => ({ ...localCars.get(c.plate), ...c, ...(cextra?.[c.plate] ?? {}) })),
    places: m.places.map((p) => ({ ...local.get(p.id), ...p, ...(extra?.[p.id] ?? {}) })),
    ...(typeof studVoice === "boolean" ? { studVoice } : {}),
    // Sign photos are only on this phone: keep them with their parking.
    history: m.history.map((h) => ({ ...h, ...(localHistory.get(h.start)?.photos ? { photos: localHistory.get(h.start)!.photos } : {}) })),
    selectedPlate: s.selectedPlate,
    operatorId: s.operatorId,
    studded: s.studded,
    detectParking: s.detectParking,
    notif: { ...st.notif, ...notif },
    ...(s.lang === "sv" || s.lang === "en" ? { lang: s.lang } : {}),
  };
}

// ---- email: a link (or a one-time code if the email template has one) ----

/** Where the link in the email leads back to. Must be in Supabase → Authentication → URL Configuration → Redirect URLs. */
export const AUTH_REDIRECT = "wisepark://auth";

/** "link" = add the email to this phone's user. "login" = the email already has an account. */
export type EmailMode = "link" | "login";

const exists = (e: { code?: string; message?: string }) =>
  e.code === "email_exists" || e.code === "user_already_exists" || /already (been )?registered|already exists/i.test(e.message ?? "");

/**
 * The email this phone's user has confirmed on the server, or null.
 * Catches a link tapped somewhere else (e.g. on a computer): the server confirmed it, but the app never opened.
 */
export async function confirmedEmail(): Promise<string | null> {
  if (!BACKEND) return null;
  const { data: s } = await supabase!.auth.getSession();
  if (!s.session) return null;
  const { data, error } = await supabase!.auth.getUser();
  if (error || !data.user?.email || data.user.is_anonymous) return null;
  return data.user.email;
}

/** lang is saved on the user (user_metadata.lang) so the email templates can pick Swedish or English. */
export async function sendEmailCode(email: string, lang: "sv" | "en" = "sv"): Promise<EmailMode> {
  if (!BACKEND) throw new Error("no-server");
  await ensureUser();
  const { data } = await supabase!.auth.getUser();
  if (data.user?.is_anonymous) {
    const { error } = await supabase!.auth.updateUser({ email, data: { lang } }, { emailRedirectTo: AUTH_REDIRECT });
    if (!error) return "link";
    if (!exists(error)) throw error;
  }
  const { error } = await supabase!.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: AUTH_REDIRECT, data: { lang } } });
  if (error) throw error;
  return "login";
}

export async function verifyEmailCode(email: string, token: string, mode: EmailMode): Promise<string> {
  if (!BACKEND) throw new Error("no-server");
  const { data, error } = await supabase!.auth.verifyOtp({ email, token, type: mode === "link" ? "email_change" : "email" });
  if (error) throw error;
  lastPushed = "";
  return data.user?.email ?? email;
}

/**
 * The user tapped the link in the email and the app opened with
 * wisepark://auth#access_token=…&refresh_token=… (or ?error_description=…).
 * Returns the signed-in email, and whether it is another user than before
 * (an existing account: its data should be merged in). Null if not an auth link.
 */
export async function handleAuthLink(url: string): Promise<{ email: string | null; switched: boolean; error?: string; reset?: boolean } | null> {
  if (!BACKEND || !url.startsWith(AUTH_REDIRECT)) return null;
  const params = new URLSearchParams([url.split("?")[1]?.split("#")[0], url.split("#")[1]].filter(Boolean).join("&"));
  const error = params.get("error_description") ?? params.get("error");
  if (error) return { email: null, switched: false, error: error.replace(/\+/g, " ") };
  const before = (await supabase!.auth.getSession()).data.session?.user.id ?? null;
  const access_token = params.get("access_token");
  const refresh_token = params.get("refresh_token");
  if (access_token && refresh_token) {
    const { error: e } = await supabase!.auth.setSession({ access_token, refresh_token });
    if (e) return { email: null, switched: false, error: e.message };
  }
  // Email change on the same user may come back without tokens: just reload the user.
  await supabase!.auth.refreshSession().catch(() => null);
  const { data } = await supabase!.auth.getUser();
  lastPushed = "";
  // Link from "Återställ lösenord": signed in, now a new password must be chosen.
  const reset = params.get("type") === "recovery" || params.get("reset") === "1";
  return { email: data.user?.email ?? null, switched: !!before && !!data.user && data.user.id !== before, reset };
}

/** Sign out. The phone keeps its data and continues as a new anonymous user. */
export async function signOut(): Promise<void> {
  if (!BACKEND) return;
  await supabase!.auth.signOut().catch(() => {});
  lastPushed = "";
}

/** Removes the user and everything saved in the account. */
export async function deleteAccount(): Promise<void> {
  if (!BACKEND) return;
  const { data } = await supabase!.auth.getSession();
  if (data.session) {
    const { error } = await supabase!.rpc("delete_my_account");
    if (error) throw error;
  }
  await signOut();
}

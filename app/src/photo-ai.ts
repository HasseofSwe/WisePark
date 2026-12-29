/**
 * AI photo functions on our Supabase server (read-sign, car-check …).
 * The photo is made smaller on the phone first (max 1600 px, JPEG), which keeps
 * uploads quick on mobile data and the AI cost low.
 */
import { FunctionsHttpError } from "@supabase/supabase-js";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { BACKEND, supabase } from "./api";
import { normalizeReading, stockholmDate, type SignReading } from "../../packages/core/src/index.ts";

const MAX_SIDE = 1600;

/** Photo -> base64 JPEG, longest side at most 1600 px. */
export async function prepPhoto(uri: string, width?: number, height?: number): Promise<string> {
  const ctx = ImageManipulator.manipulate(uri);
  if (width && height && Math.max(width, height) > MAX_SIDE) ctx.resize(width >= height ? { width: MAX_SIDE } : { height: MAX_SIDE });
  else if (!width || !height) ctx.resize({ width: MAX_SIDE });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ compress: 0.7, format: SaveFormat.JPEG, base64: true });
  if (!out.base64) throw new Error("no base64");
  return out.base64;
}

/** not_configured | unauthorized | bad_request | quota | ai_failed (server) or offline (no answer). */
export type PhotoAiError = "not_configured" | "unauthorized" | "bad_request" | "quota" | "ai_failed" | "offline" | "need_account" | "daily_limit" | "paused";
export type PhotoAiResult<T> = { ok: true; data: T } | { ok: false; error: PhotoAiError; detail?: string };

export async function callPhotoAi<T>(fn: string, body: Record<string, unknown>): Promise<PhotoAiResult<T>> {
  if (!BACKEND || !supabase) return { ok: false, error: "not_configured" };
  try {
    const { data, error } = await supabase.functions.invoke(fn, { body });
    if (!error) return { ok: true, data: data as T };
    if (error instanceof FunctionsHttpError) {
      try {
        const j = await error.context.json();
        return { ok: false, error: (j?.error as PhotoAiError) ?? "ai_failed", detail: typeof j?.message === "string" ? j.message : undefined };
      } catch {
        return { ok: false, error: "ai_failed" };
      }
    }
    return { ok: false, error: "offline" };
  } catch {
    return { ok: false, error: "offline" };
  }
}

export interface SignReadResponse {
  reading: SignReading;
  /** Re-used from an earlier photo at the same place (free). */
  cached: boolean;
  /** Fresh reads left this month. */
  left: number;
  /** ... and today. */
  leftToday?: number;
}

export async function readSign(photo: { uri: string; width?: number; height?: number }, place?: { lat: number; lng: number }, fresh = false): Promise<PhotoAiResult<SignReadResponse>> {
  let image: string;
  try {
    image = await prepPhoto(photo.uri, photo.width, photo.height);
  } catch {
    return { ok: false, error: "bad_request" };
  }
  const res = await callPhotoAi<SignReadResponse>("read-sign", { image, lat: place?.lat, lng: place?.lng, fresh });
  // The rule engine decides: a transcription it cannot use becomes "take a clearer photo".
  if (res.ok && res.data.reading) res.data.reading = normalizeReading(res.data.reading, stockholmDate(new Date()));
  return res;
}

export interface CarCheckResponse {
  check: import("../../packages/core/src/index.ts").CarCheck;
  /** Checks left this month. */
  left: number;
}

/** "Fota bilen": the map's nearby hazards go along as a hint. */
export async function checkCar(photo: { uri: string; width?: number; height?: number }, place?: { lat: number; lng: number }, nearby: { kind: string; distanceM: number }[] = [], lang: "sv" | "en" = "sv"): Promise<PhotoAiResult<CarCheckResponse>> {
  let image: string;
  try {
    image = await prepPhoto(photo.uri, photo.width, photo.height);
  } catch {
    return { ok: false, error: "bad_request" };
  }
  return callPhotoAi<CarCheckResponse>("car-check", { image, lat: place?.lat, lng: place?.lng, nearby: nearby.map((n) => ({ kind: n.kind, distance_m: n.distanceM })), lang });
}

export interface PermitReadResponse {
  read: import("../../packages/core/src/index.ts").PermitRead;
  /** Reads left this month. */
  left: number;
}

/** Screenshot of a boendeparkering purchase -> period, code and plate (the user confirms before saving). */
export async function readPermit(photo: { uri: string; width?: number; height?: number }, today: string): Promise<PhotoAiResult<PermitReadResponse>> {
  let image: string;
  try {
    image = await prepPhoto(photo.uri, photo.width, photo.height);
  } catch {
    return { ok: false, error: "bad_request" };
  }
  return callPhotoAi<PermitReadResponse>("read-permit", { image, today });
}

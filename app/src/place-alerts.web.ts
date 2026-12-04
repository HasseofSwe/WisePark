/** Web: no scheduled notifications for places; only remembers where the car is. */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { nextPlaceBan } from "../../packages/core/src/index.ts";
import type { Lang } from "./i18n";
import type { ArmPlace, CarPlace } from "./place-alerts";

const KEY = "wp.carplace";
const EMPTY: CarPlace = { placeId: null, banStart: null, banEnd: null, ids: [] };

export async function readCarPlace(): Promise<CarPlace> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v: CarPlace = raw ? { ...EMPTY, ...JSON.parse(raw) } : EMPTY;
    if (v.placeId && v.banEnd !== null && v.banEnd < Date.now()) return EMPTY;
    return v;
  } catch {
    return EMPTY;
  }
}

export async function armCarPlace(place: ArmPlace | null, _hours: number[], _lang: Lang): Promise<CarPlace> {
  const ban = place?.rules?.length ? nextPlaceBan(place.rules, Date.now()) : null;
  const next: CarPlace = { placeId: place?.id ?? null, banStart: ban?.start ?? null, banEnd: ban?.end ?? null, ids: [] };
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

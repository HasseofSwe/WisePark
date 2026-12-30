/** Städpåminnelse för sparade platser: schemalägger notiser för kommande städdagar och ersätter gamla vid varje start. */
import { placeCleaningReminders, type Assessment, type PlaceRule } from "../../packages/core/src/index.ts";
import type { NotifSettings, Place } from "./store";
import { checkLocation, placeInfoAt } from "./api";
import { cancelReminders, scheduleAt } from "./reminders";

const hm = (ms: number, lang: string) => new Date(ms).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" });

/** Weekly cleaning windows read from an assessment (the nearest street data), used when the service-day data has nothing. */
export function serviceRulesFromAssessment(a: Assessment | null | undefined): PlaceRule[] {
  const out: PlaceRule[] = [];
  for (const u of a?.upcoming ?? []) {
    const r = u.rule;
    if (r.kind !== "service_day") continue;
    out.push({ days: r.window.days as PlaceRule["days"], weeks: "all", start: r.window.start, end: r.window.end });
  }
  return out;
}

/** Rules for a place: the city's service days plus the user's own times. */
export async function rulesFor(place: Place): Promise<PlaceRule[]> {
  const city = await placeInfoAt(place.lat, place.lng).then((x) => x.rules).catch(() => [] as PlaceRule[]);
  const own = place.rules ?? [];
  if (city.length || own.length) return [...city, ...own];
  const chk = await checkLocation(place.lat, place.lng, 10).catch(() => null);
  return serviceRulesFromAssessment(chk?.assessment);
}

/** Cancels the place's old reminders and schedules new ones (when switched on). Returns the new ids. */
export async function syncPlaceCleaning(place: Place, notif: Pick<NotifSettings, "cleanEveMin" | "cleanBeforeMin" | "cleanAheadMin">, t: (k: string, v?: Record<string, string | number>) => string, lang: string, now = Date.now()): Promise<string[]> {
  if (place.cleanIds?.length) await cancelReminders(place.cleanIds, "").catch(() => {});
  if (!place.cleanRemind) return [];
  const rules = await rulesFor(place);
  const name = place.name;
  const where = place.address || name;
  const ids: string[] = [];
  const ct = place.cleanTimes;
  const plan = placeCleaningReminders(rules, now, ct ? { eveningMin: ct.eveMin, beforeMin: ct.beforeMin, aheadMin: ct.aheadMin } : { eveningMin: notif.cleanEveMin, beforeMin: notif.cleanBeforeMin, aheadMin: notif.cleanAheadMin });
  for (const r of plan) {
    const evening = r.kind !== "hour";
    const id = await scheduleAt(r.at, t(r.kind === "ahead" ? "pc.ahTitle" : evening ? "pc.evTitle" : "pc.hrTitle", { name }), t(r.kind === "ahead" ? "pc.ahBody" : evening ? "pc.evBody" : "pc.hrBody", { place: where, time: hm(r.banStart, lang) }), { kind: "place-clean", placeId: place.id }).catch(() => null);
    if (id) ids.push(id);
  }
  return ids;
}

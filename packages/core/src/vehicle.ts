/**
 * What the user drives and which permits they have. The answer depends on it:
 * a lorry spot is forbidden for a car, a spot for disabled drivers is fine
 * with a PRH permit, a "boende" street is free with a residents' permit for that area.
 */
import type { LtfFeature } from "./ltf.ts";
import type { Rule } from "./rules.ts";
import type { SignUser, SignVehicle } from "./sign-read.ts";

export type VehicleKind = "personbil" | "elbil" | "lastbil" | "motorcykel";
export const VEHICLE_KINDS: VehicleKind[] = ["personbil", "elbil", "lastbil", "motorcykel"];

export interface VehicleProfile {
  vehicle?: VehicleKind;
  /** Parkeringstillstånd för rörelsehindrade. */
  prh?: boolean;
  /** Boendeparkering: the area name (e.g. "Södermalm"), or empty. */
  boende?: string | null;
  /** The boende area when its saved period is not paid right now (expired or not started). */
  boendeUnpaid?: string | null;
  /** The user has a permit for this area but saved no period: we can't tell it is paid, so the fee applies. */
  boendeNoPeriod?: string | null;
}

/** The profile as the sign and city rules see it. */
export function signUserFor(p: VehicleProfile | null | undefined): SignUser {
  const v = p?.vehicle ?? "personbil";
  const permits: SignVehicle[] = [];
  if (v === "elbil") permits.push("laddande_elbil");
  if (p?.prh) permits.push("rorelsehindrad");
  return { vehicle: v === "elbil" ? "personbil" : v, permits };
}

/** Does a spot (or rule) for `kinds` let this user park? Empty = for everyone. */
export function fitsUser(kinds: SignVehicle[] | null | undefined, user: SignUser): boolean {
  if (!kinds || !kinds.length) return true;
  return kinds.includes(user.vehicle) || (user.permits ?? []).some((k) => kinds.includes(k));
}

const SPOT_KINDS: [RegExp, SignVehicle][] = [
  [/lastbil/i, "lastbil"],
  [/buss/i, "buss"],
  [/taxi/i, "taxi"],
  [/rörelsehindrad|prh/i, "rorelsehindrad"],
  [/motorcykel|\bmc\b/i, "motorcykel"],
  [/laddplats|laddning|elbil/i, "laddande_elbil"],
  [/husbil/i, "husbil"],
  [/lastplats|lastzon/i, "lastplats"],
  [/moped/i, "moped"],
];

/**
 * Who a city-data spot is for, from VF_PLATS_TYP / VEHICLE ("Reserverad p-plats lastbil").
 * null = an ordinary spot for all vehicles. [] = reserved for something no user drives (bicycles, other).
 */
export function spotKinds(f: LtfFeature): SignVehicle[] | null {
  const typ = String(f.properties.VF_PLATS_TYP ?? "");
  const veh = String(f.properties.VEHICLE ?? "");
  const found = SPOT_KINDS.filter(([re]) => re.test(typ) || re.test(veh)).map(([, k]) => k);
  if (found.length) return [...new Set(found)];
  if (/cykel/i.test(veh) || /cykel|reserverad/i.test(typ)) return [];
  return /fordon/i.test(veh) || !veh ? null : [];
}

const norm = (s: string) => s.toLowerCase().normalize("NFC").replace(/\s+/g, " ").trim();

/** Residents' parking applies on this street: a boende street in the user's own area. */
export function boendeApplies(features: LtfFeature[], rateText: string, p: VehicleProfile | null | undefined): boolean {
  const area = norm(p?.boende ?? "");
  if (!area) return false;
  const boendeStreet = /boende/i.test(rateText) || features.some((f) => /boende/i.test(String(f.properties.VF_PLATS_TYP ?? "")));
  if (!boendeStreet) return false;
  return features.some((f) => {
    const d = norm(String(f.properties.PARKING_DISTRICT ?? f.properties.CITY_DISTRICT ?? ""));
    return !!d && (d === area || d.startsWith(area) || area.startsWith(d));
  });
}

/** With a residents' permit the hourly fee does not apply (the permit is paid per day/month). */
export function withBoende(rules: Rule[]): Rule[] {
  return rules.filter((r) => r.kind !== "paid");
}

/** Boendeområden in Stockholm's data (PARKING_DISTRICT), for the picker. */
export const BOENDE_AREAS = ["Norrmalm", "Vasastaden", "Östermalm", "Kungsholmen", "Södermalm", "Gamla stan", "Djurgården", "Hjorthagen", "Gärdet", "Essingeöarna", "Hammarby sjöstad", "Liljeholmen", "Bromma", "Hägersten", "Årsta", "Johanneshov", "Enskede", "Hammarbyhöjden", "Midsommarkransen", "Aspudden", "Telefonplan"];

/** Cities for the boende picker. hasData = we have residents' rules there; others are saved as free text. */
export const BOENDE_CITIES: { id: string; name: string; hasData: boolean; areas: string[] }[] = [
  { id: "stockholm", name: "Stockholm", hasData: true, areas: BOENDE_AREAS },
  { id: "solna", name: "Solna", hasData: false, areas: [] },
  { id: "sundbyberg", name: "Sundbyberg", hasData: false, areas: [] },
  { id: "nacka", name: "Nacka", hasData: false, areas: [] },
  { id: "lidingo", name: "Lidingö", hasData: false, areas: [] },
  { id: "other", name: "Annan stad", hasData: false, areas: [] },
];

/** Which picker city a saved boende value belongs to. */
export function boendeCityOf(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  if (BOENDE_AREAS.includes(v)) return "stockholm";
  const c = BOENDE_CITIES.find((x) => x.id !== "stockholm" && x.id !== "other" && v.toLowerCase().startsWith(x.name.toLowerCase()));
  return c ? c.id : "other";
}

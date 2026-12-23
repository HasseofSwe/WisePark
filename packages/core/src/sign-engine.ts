/**
 * Sign rule engine (schema v3, 2026-12-05): the AI only TRANSCRIBES what is on
 * the post, plate by plate, into the catalogue in sign-catalog.ts. This file
 * decides what it means for the user, with Trafikförordningen (1998:1276) and
 * Vägmärkesförordningen (2007:90). The AI never says allowed or forbidden.
 *
 * Hassan's five layers: 1) place (city data, combineSignAndCity), 2) each sign
 * and plate read separately (the transcription), 3) the vehicle (SignUser),
 * 4) this engine: vehicle, place, time, fee and exceptions checked one by one,
 * 5) the decision plus an explanation (`explain`).
 *
 * Principles (Hassan, 2026-12-05, "1. vi kör det"):
 *  - Never "osäkert, läs skylten", no yellow level. The engine answers "ok"
 *    (rules), "retake" (the photo is the problem: say how to take a better one)
 *    or "missing" (the photo is fine but one thing we need is not on it, or a
 *    plate is not in the catalogue: say exactly what).
 *  - Never red without a clearly identified rule: every ban comes from one
 *    named sign or plate, and the explanation says which.
 *  - Never green on missing data: unknown plates and unreadable details never
 *    become "allowed".
 *
 * Time tavla T6 (Transportstyrelsen): plain time = vardagar utom dag före sön-
 * och helgdag; (parentheses) = dag före sön- och helgdag; red = sön- och
 * helgdagar; a named weekday applies that day; a time over midnight: the part
 * after midnight belongs to the start day. "Används klockslag i kombination med
 * andra villkor anger tavlan även när dessa villkor gäller": times on a plate
 * bind the main sign and every condition on that plate. Outside the times the
 * sign does not apply and the general rules do (the city data covers those).
 */
import { addDays, isoWeekNumber, signDayType, weekdayOf, type CalDate } from "./calendar.ts";
import type { Rule, TimeWindow, Weekday } from "./rules.ts";
import { DEFAULT_SIGN_USER, reservedText, type SignUser, type SignVehicle } from "./sign-read.ts";

// ---------------------------------------------------------------- schema

/** Main signs (see CATALOG in sign-catalog.ts for the legal meaning of each). */
export type MainSign =
  /** E19 P */
  | "parkering"
  /** C35 one diagonal */
  | "parkeringsforbud"
  /** C39 cross */
  | "stoppforbud"
  /** C36 / C37 */
  | "forbud_udda_datum"
  | "forbud_jamna_datum"
  /** C38 datumparkering */
  | "datumparkering"
  /** C40 plats för visst ändamål ("Lastplats") */
  | "andamalsplats"
  /** E22 busshållplats */
  | "busshallplats"
  /** E23 taxi */
  | "taxi"
  /** E21 slut på område (zon) */
  | "zon_slut"
  /** C45 / E30 särskilda bestämmelser (a sign with an inset of its own conditions) */
  | "sarskilda_villkor"
  /** C42 vändplats: parking forbidden (stopping too if C39 is inset) */
  | "vandplats"
  /** E27 nöduppställningsplats: only for breakdowns, others may not park */
  | "noduppstallning"
  /** C41 slut på ändamålsplats / C43 slut på vändplats: ends a regulation, no rule of its own */
  | "slut_plats";

export type PlateType = MainSign
  /** additional plate (tilläggstavla) under a main sign */
  | "tillaggstavla"
  /** how to pay, phone numbers, apps, "Taxa 3", "Klass I": no rule */
  | "betalinfo"
  /** anything else on the post (street name, other road signs) */
  | "annat";

export const MAIN_SIGNS: MainSign[] = ["parkering", "parkeringsforbud", "stoppforbud", "forbud_udda_datum", "forbud_jamna_datum", "datumparkering", "andamalsplats", "busshallplats", "taxi", "zon_slut", "sarskilda_villkor", "vandplats", "noduppstallning", "slut_plats"];
export const PLATE_TYPES: PlateType[] = [...MAIN_SIGNS, "tillaggstavla", "betalinfo", "annat"];

/** Vehicle and user symbols/words. "okand" = a symbol is there but cannot be identified. */
export type PlateVehicle = SignVehicle | "okand";
export const PLATE_VEHICLES: PlateVehicle[] = ["personbil", "lastbil", "buss", "motorcykel", "moped", "husbil", "taxi", "laddande_elbil", "rorelsehindrad", "lastplats", "okand"];

/**
 * T22 text plates the catalogue knows. "annan" = a text that can change the answer but is
 * not in the catalogue: the engine then says exactly that, it never guesses.
 */
export type TextKind = "none" | "utanfor_markerad_plats" | "servicetid" | "tillstand" | "besokande" | "biljett" | "totalvikt" | "straeckans_langd" | "annan";
export const TEXT_KINDS: TextKind[] = ["none", "utanfor_markerad_plats", "servicetid", "tillstand", "besokande", "biljett", "totalvikt", "straeckans_langd", "annan"];

/** T11/T12 arrows. "slutar": the regulation ends at this post. */
export type Arrow = "none" | "borjar" | "fortsatter" | "slutar";
export const ARROWS: Arrow[] = ["none", "borjar", "fortsatter", "slutar"];

export type TimeFormat = "plain" | "paren" | "red";
export type DayName = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface PlateTime {
  /** As printed: plain black/white, (in parentheses), or red. */
  format: TimeFormat;
  /** A weekday written before the time ("Fred 0–6"), else "none" (null accepted too). */
  day: DayName | "none" | null;
  /** "HH:MM" */
  start: string;
  /** "HH:MM", "24:00" for end of day */
  end: string;
}

export interface Plate {
  type: PlateType;
  /** Small ban symbol printed ON a tilläggstavla (Stockholm's yellow "Fred 0–6" plate). */
  ban_symbol: "none" | "parkeringsforbud" | "stoppforbud";
  /** T7/T8/T24 symbols or words ("Lastplats" text = lastplats). */
  vehicles: PlateVehicle[];
  /** "Gäller ej …" / "utom …": the vehicles are EXEMPT instead. */
  vehicles_except: boolean;
  /** T18: "30 min" -> 30, "2 tim" -> 120 */
  max_minutes: number | null;
  /** T16 "Avgift" or T20 "Biljett": a fee must be paid. */
  fee: boolean;
  /** Only if a kr/tim price is printed ("Taxa 3" is not a price). */
  price_per_hour: number | null;
  /** T17 P-skiva symbol / "P-skiva". v3, optional for older readings. */
  disc?: boolean;
  /** E20: the main sign is an area sign (in a rectangle with "ZON" / area text). v3. */
  zone?: boolean;
  /** T22 text kind. v3. */
  text_kind?: TextKind;
  /** T11/T12 arrow. v3. */
  arrow?: Arrow;
  /** Legacy (pre-v3 WIP): same as text_kind "utanfor_markerad_plats". */
  outside_marked?: boolean;
  times: PlateTime[];
  /** A date period on the plate, "1 nov–15 maj" -> "11-01" / "05-15". */
  date_from: string | null;
  date_to: string | null;
  /** "Jämna veckor" / "Udda veckor" on the plate (ISO week number parity), else "none". Optional for older readings. */
  weeks?: "none" | "even" | "odd";
  /** T19 "Boende Kungsholmen" etc., else null. */
  boende_area: string | null;
  /** Every character, symbol and time on the plate could be read with certainty. */
  legible: boolean;
  /** The plate's text in one short line. */
  text: string;
}

export interface SignTranscription {
  /** False if the photo is not a parking sign post or is too unclear. */
  readable: boolean;
  /** Short Swedish sentence to the driver when not readable. */
  problem: string | null;
  /** The whole post is visible (top sign to bottom plate, nothing cut off). */
  complete: boolean;
  /** Every sign and plate, top to bottom. */
  plates: Plate[];
}

/** Version of the transcription the server writes; cached readings of older versions are not reused. */
export const SIGN_ENGINE_VERSION = 3;

const TIME_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["format", "day", "start", "end"],
  properties: {
    format: { type: "string", enum: ["plain", "paren", "red"] },
    day: { type: "string", enum: ["none", "mon", "tue", "wed", "thu", "fri", "sat", "sun"] },
    start: { type: "string" },
    end: { type: "string" },
  },
} as const;

/**
 * JSON schema for structured outputs (copied in supabase/functions/_shared/sign-schema.ts; a test keeps
 * them equal). Never an enum on a nullable field: the API rejects it.
 */
export const SIGN_TRANSCRIPTION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["readable", "problem", "complete", "plates"],
  properties: {
    readable: { type: "boolean" },
    problem: { type: ["string", "null"] },
    complete: { type: "boolean" },
    plates: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "ban_symbol", "vehicles", "vehicles_except", "max_minutes", "fee", "price_per_hour", "disc", "zone", "text_kind", "arrow", "times", "date_from", "date_to", "weeks", "boende_area", "legible", "text"],
        properties: {
          type: { type: "string", enum: PLATE_TYPES },
          ban_symbol: { type: "string", enum: ["none", "parkeringsforbud", "stoppforbud"] },
          vehicles: { type: "array", items: { type: "string", enum: PLATE_VEHICLES } },
          vehicles_except: { type: "boolean" },
          max_minutes: { type: ["integer", "null"] },
          fee: { type: "boolean" },
          price_per_hour: { type: ["number", "null"] },
          disc: { type: "boolean" },
          zone: { type: "boolean" },
          text_kind: { type: "string", enum: TEXT_KINDS },
          arrow: { type: "string", enum: ARROWS },
          times: { type: "array", items: TIME_SCHEMA },
          date_from: { type: ["string", "null"] },
          date_to: { type: ["string", "null"] },
          weeks: { type: "string", enum: ["none", "even", "odd"] },
          boende_area: { type: ["string", "null"] },
          legible: { type: "boolean" },
          text: { type: "string" },
        },
      },
    },
  },
} as const;

// ---------------------------------------------------------------- result

export type EngineStatus = "ok" | "retake" | "missing";

export interface EngineResult {
  status: EngineStatus;
  /** Rules for the next 7 days (feed to assess / combineSignAndCity). Empty unless ok. */
  rules: Rule[];
  /** retake: what the driver should do, one short Swedish sentence. */
  retake?: string;
  /** retake: which problem, so the app can say it in the user's language. "custom" = the AI's own Swedish sentence. */
  retakeCode?: RetakeCode;
  /** retake "partial": times read from plates that have no main sign above them (a cut-off photo). */
  seenTimes?: PlateTime[];
  /** missing: exactly what we lack, as a headline and one or two sentences. */
  missing?: { title: string; detail: string };
  /** The spot is reserved for others than this user: e.g. ["lastbil"]. */
  reservedFor?: SignVehicle[];
  /** Short facts worth showing that are not times (e.g. "Boende Kungsholmen"). */
  notes: string[];
  /** Why: one short Swedish line per sign/plate that decided something. */
  explain: string[];
}

export type RetakeCode = "unreadable" | "partial" | "noRule" | "symbol" | "time" | "custom";

export const RETAKE = {
  unreadable: "Ta en tydligare bild. Gå närmare så att hela skylten syns skarpt.",
  partial: "Hela stolpen syns inte. Ta en bild där alla skyltar, uppifrån och ned, kommer med.",
  noRule: "Vi hittar ingen parkeringsskylt på bilden. Fota skylten som gäller där du står.",
  symbol: "En symbol på skylten gick inte att läsa. Ta en bild närmare.",
  time: "En tid på skylten gick inte att läsa. Ta en bild närmare.",
} as const;

// ---------------------------------------------------------------- engine

const DAY_WD: Record<DayName, Weekday> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 };
const DAY_SV: Record<DayName, string> = { mon: "måndag", tue: "tisdag", wed: "onsdag", thu: "torsdag", fri: "fredag", sat: "lördag", sun: "söndag" };

/** "8", "08:00", "8.30", "24" -> minutes after midnight, or null. */
export function plateClock(s: string): number | null {
  const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*$/.exec(s ?? "");
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2] ?? 0);
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return null;
  return h * 60 + min;
}

/** "11-01" -> [11, 1] */
function monthDay(s: string | null): [number, number] | null {
  const m = /^\s*(\d{1,2})-(\d{1,2})\s*$/.exec(s ?? "");
  if (!m) return null;
  const mo = Number(m[1]), d = Number(m[2]);
  return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? [mo, d] : null;
}

/** Is `c` inside the period from–to (may wrap the new year)? No period: always. */
export function inPeriod(c: CalDate, from: string | null, to: string | null): boolean {
  const a = monthDay(from), b = monthDay(to);
  if (!a || !b) return true;
  const k = c.m * 100 + c.d, ka = a[0] * 100 + a[1], kb = b[0] * 100 + b[1];
  return ka <= kb ? k >= ka && k <= kb : k >= ka || k <= kb;
}

interface Day { date: CalDate; wd: Weekday; cls: ReturnType<typeof signDayType> }

const named = (t: PlateTime): DayName | null => (t.day && t.day !== "none" ? t.day : null);

/** Does a printed time start on this day (T6)? */
function timeOn(t: PlateTime, d: Day): boolean {
  const day = named(t);
  if (day) return DAY_WD[day] === d.wd;
  if (t.format === "plain") return d.cls === "weekday";
  if (t.format === "paren") return d.cls === "day_before_red";
  return d.cls === "red";
}

/**
 * Windows (one per matching day) for a set of times, honouring a date period. No times: all day every
 * day. A time over midnight ("22–06") runs from the start day into the next (T6). The rules repeat by
 * weekday, so the last day's night is cut at midnight and tonight's early hours come from YESTERDAY's
 * day type (Friday 03:00 after a red Thursday is the red day's night, not next Thursday's).
 */
function windows(times: PlateTime[], week: Day[], period: Period, onlyDates?: (d: Day) => boolean): TimeWindow[] {
  const out: TimeWindow[] = [];
  const ok = (d: Day) => inPeriod(d.date, period.from, period.to) && (!onlyDates || onlyDates(d));
  week.forEach((d, i) => {
    if (!ok(d)) return;
    if (!times.length) {
      out.push({ days: [d.wd], start: 0, end: 1440 });
      return;
    }
    for (const t of times) {
      if (!timeOn(t, d)) continue;
      const s = plateClock(t.start)!, e = plateClock(t.end)!;
      if (s === e) out.push({ days: [d.wd], start: 0, end: 1440 });
      else if (e < s && i === week.length - 1) out.push({ days: [d.wd], start: s, end: 1440 });
      else out.push({ days: [d.wd], start: s, end: e === 1440 ? 1440 : e });
    }
  });
  const first = week[0];
  if (first && times.length) {
    const yd = addDays(first.date, -1);
    const y: Day = { date: yd, wd: weekdayOf(yd) as Weekday, cls: signDayType(yd) };
    if (ok(y)) for (const t of times) {
      const s = plateClock(t.start)!, e = plateClock(t.end)!;
      if (e < s && e > 0 && timeOn(t, y)) out.push({ days: [first.wd], start: 0, end: e });
    }
  }
  return out;
}

const two = (m: number) => {
  const h = String(Math.floor(m / 60)).padStart(2, "0");
  return m % 60 ? `${h}:${String(m % 60).padStart(2, "0")}` : h;
};
/** "vardagar 07–19, dag före helgdag 11–17"; "" for no times (= always). */
export function whenSv(times: PlateTime[]): string {
  return times
    .map((t) => {
      const s = plateClock(t.start)!, e = plateClock(t.end)!;
      const span = `${two(s)}–${two(e === 1440 ? 1440 : e)}`;
      const day = named(t);
      if (day) return `${DAY_SV[day]} ${span}`;
      return t.format === "plain" ? `vardagar ${span}` : t.format === "paren" ? `dag före helgdag ${span}` : `sön- och helgdagar ${span}`;
    })
    .join(", ");
}
const whenOr = (times: PlateTime[], always = "hela tiden") => whenSv(times) || always;

/** A main sign with its tilläggstavlor. */
export interface PlateGroup { main: MainSign | "ban_tavla_p" | "ban_tavla_s"; plates: Plate[] }

export function groupPlates(plates: Plate[]): PlateGroup[] | "orphan" {
  const out: PlateGroup[] = [];
  for (const p of plates) {
    if (p.type === "betalinfo" || p.type === "annat") continue;
    if ((MAIN_SIGNS as PlateType[]).includes(p.type)) out.push({ main: p.type as MainSign, plates: [p] });
    else if (p.ban_symbol !== "none") out.push({ main: p.ban_symbol === "stoppforbud" ? "ban_tavla_s" : "ban_tavla_p", plates: [p] });
    else if (!out.length) return "orphan";
    else out[out.length - 1]!.plates.push(p);
  }
  return out;
}

/** Does a vehicle list concern this user? */
function qualifies(list: SignVehicle[], user: SignUser): boolean {
  return list.includes(user.vehicle) || (user.permits ?? []).some((p) => list.includes(p));
}

interface Period { from: string | null; to: string | null }

const textKind = (p: Plate): TextKind => p.text_kind ?? (p.outside_marked ? "utanfor_markerad_plats" : "none");
const hasCondition = (p: Plate) => p.fee || !!p.max_minutes || !!p.disc || p.vehicles_except;
const isService = (g: PlateGroup) => g.plates.some((p) => textKind(p) === "servicetid" || /städ|service|gatusop|rengör/i.test(p.text));
const PARITY_SV = (d: CalDate) => (d.d % 2 ? "udda" : "jämnt");
const periodSv = (p: Period) => (p.from && p.to ? ` (${p.from.replace("-", "/")}–${p.to.replace("-", "/")})` : "");

/** One plain-Swedish sentence about what the sign says, so a direction caveat never comes first. */
function groupSummary(g: PlateGroup): string {
  const parts: string[] = [];
  const mainLabel: Partial<Record<PlateType, string>> = { parkering: "Skylten tillåter parkering", parkeringsforbud: "Parkeringsförbud gäller", stoppforbud: "Stoppförbud gäller" };
  const main = mainLabel[g.main as PlateType];
  for (const p of g.plates) {
    if (p === g.plates[0] && (MAIN_SIGNS as PlateType[]).includes(p.type) && !p.fee && !p.max_minutes && !p.times.length && !p.boende_area) continue;
    if (p.arrow && p.arrow !== "none" && !p.fee && !p.times.length && !p.boende_area && p.ban_symbol === "none" && !p.max_minutes) continue;
    const t = p.text.replace(/\s+/g, " ").trim();
    if (p.ban_symbol !== "none") parts.push(`${p.ban_symbol === "stoppforbud" ? "stoppförbud" : "parkeringsförbud"}${t ? ` ${t.charAt(0).toLowerCase()}${t.slice(1)}` : ""}`);
    else if (p.boende_area) parts.push(`boendeparkering ${p.boende_area}`);
    else if (p.fee) parts.push("avgift");
    else if (p.max_minutes) parts.push(`högst ${p.max_minutes >= 60 && p.max_minutes % 60 === 0 ? `${p.max_minutes / 60} tim` : `${p.max_minutes} min`}`);
    else if (t) parts.push(t);
  }
  if (parts.length && g.plates.some((p) => p.weeks === "even" || p.weeks === "odd") && !/veck/i.test(parts.join(" "))) parts.push(g.plates.find((p) => p.weeks === "even" || p.weeks === "odd")!.weeks === "even" ? "jämna veckor" : "udda veckor");
  const body = parts.join(", ");
  return [main ?? (g.main === "ban_tavla_p" || g.main === "ban_tavla_s" ? "Dessutom" : "Skylten gäller"), body && (main ? `med ${body}` : body)].filter(Boolean).join(" ") + ".";
}

/** Week parity filter from a group's plates ("jämna veckor"), or undefined when no plate has one. */
function weekFilter(g: PlateGroup): ((d: Day) => boolean) | undefined {
  const w = g.plates.find((p) => p.weeks === "even" || p.weeks === "odd")?.weeks;
  if (!w) return undefined;
  return (d) => (isoWeekNumber(d.date) % 2 === 0) === (w === "even");
}
const WD_SV = ["", "måndag", "tisdag", "onsdag", "torsdag", "fredag", "lördag", "söndag"];
const MON_SV = ["", "januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"];

/** Next time a ban in this group applies, from today, as plain Swedish. Null if none within a year or no ban. */
function nextBan(g: PlateGroup, today: CalDate): string | null {
  const banPlates = g.plates.filter((p) => p.times.length);
  if (!banPlates.length) return null;
  const isBan = g.main === "parkeringsforbud" || g.main === "stoppforbud" || g.main === "ban_tavla_p" || g.main === "ban_tavla_s";
  if (!isBan) return null;
  const times = g.plates.flatMap((p) => p.times);
  const pp = g.plates.find((p) => p.date_from && p.date_to);
  const period: Period = { from: pp?.date_from ?? null, to: pp?.date_to ?? null };
  const wf = weekFilter(g);
  for (let i = 0; i < 400; i++) {
    const date = addDays(today, i);
    const day: Day = { date, wd: weekdayOf(date) as Weekday, cls: signDayType(date) };
    if (wf && !wf(day)) continue;
    const w = windows(times, [day], period)[0];
    if (!w) continue;
    const hhmm = (m: number) => (m % 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}` : `${Math.floor(m / 60)}`);
    const when = i === 0 ? "idag" : i === 1 ? "imorgon" : `${WD_SV[day.wd]} ${date.d} ${MON_SV[date.m]}`;
    return `${when} kl ${hhmm(w.start)}–${hhmm(w.end)}`;
  }
  return null;
}

const signSummary = (groups: PlateGroup[]) => groups.filter((g) => g.main !== "zon_slut" && g.main !== "slut_plats").map(groupSummary).join(" ");
const nextBanAny = (groups: PlateGroup[], today: CalDate) => { for (const g of groups) { const n = nextBan(g, today); if (n) return ` Nästa förbudstid: ${n}.`; } return ""; };

/** What to tell the driver when one thing we need is not on the photo or not in the catalogue. Null: nothing missing. */
function missingInfo(groups: PlateGroup[], today: CalDate): EngineResult["missing"] | null {
  for (const g of groups) {
    const permit = g.plates.some((p) => textKind(p) === "tillstand");
    const visitors = g.plates.find((p) => textKind(p) === "besokande");
    if ((permit || visitors) && g.main !== "parkeringsforbud" && g.main !== "stoppforbud") {
      const who = visitors ? ` Endast besökande: ${visitors.text.trim() || "platsägarens besökare"}.` : "";
      const conds = g.plates
        .filter((p) => textKind(p) !== "besokande" && (p.disc || p.max_minutes || p.times.length || p.fee || /övrig tid/i.test(p.text)))
        .map((p) => p.text.trim())
        .filter(Boolean);
      return {
        title: "Kräver tillstånd",
        detail: `Platsen kräver tillstånd.${who} Parkera bara om du har tillstånd från platsägaren.${conds.length ? ` Villkor om du har tillstånd: ${conds.join("; ")}.` : ""}`,
      };
    }
    // T5 Totalvikt: the plate limits the sign to vehicles over a weight. We do not know the car's weight.
    const weight = g.plates.find((p) => textKind(p) === "totalvikt");
    if (weight) {
      return {
        title: "Gäller bara tyngre fordon",
        detail: `Tavlan "${weight.text.trim() || "Totalvikt"}" begränsar skylten till fordon över en viss totalvikt. Vi vet inte vad din bil väger, så vi kan inte svara. Väger din bil mer än tavlan anger gäller skylten dig.`,
      };
    }
    // T1/T2 Vägsträckas längd / Avstånd: the sign only covers a stretch, which the photo cannot show.
    const stretch = g.plates.find((p) => textKind(p) === "straeckans_langd");
    if (stretch) {
      return {
        title: "Gäller bara en viss sträcka",
        detail: `Tavlan "${stretch.text.trim() || "sträcka"}" visar att skylten bara gäller en viss sträcka eller ett visst avstånd från stolpen. Vi ser inte om du står inom den. Mät avståndet eller titta efter nästa skylt.`,
      };
    }
    const unknown = g.plates.find((p) => textKind(p) === "annan");
    if (unknown) {
      return {
        title: "En tavla vi inte känner till",
        detail: `Tavlan "${unknown.text.trim() || "text"}" kan ändra svaret, men den finns inte i WisePark:s skyltkatalog än. Därför svarar vi inte på den här skylten.`,
      };
    }
    if (g.main === "sarskilda_villkor") {
      return {
        title: "Skylt med egna villkor",
        detail: `Skylten "${g.plates[0]!.text.trim()}" har särskilda villkor som inte finns i WisePark:s skyltkatalog än. Därför svarar vi inte på den här skylten.`,
      };
    }
    if (g.main === "datumparkering") {
      const even = today.d % 2 === 0;
      return {
        title: `Stå på sidan med ${even ? "udda" : "jämna"} husnummer`,
        detail: `Datumparkering: på dagar med jämnt datum är det förbjudet att parkera på sidan med jämna husnummer, på udda datum på sidan med udda. Idag är det ${PARITY_SV(today)} datum. Vi ser inte på bilden vilken sida du står på.`,
      };
    }
    if (g.main === "andamalsplats" && !g.plates.some((p) => p.vehicles.length && !p.vehicles_except)) {
      return {
        title: "Plats för ett visst ändamål",
        detail: "Skylten visar en plats som bara får användas för ett visst ändamål, men vilket står inte på bilden. Fota tavlan under skylten.",
      };
    }
    // T11: a single arrow means the sign applies only in the arrow's direction; the photo does not show
    // which side of the post you stand on.
    const oneWay = g.plates.find((p) => p.arrow === "borjar");
    if (oneWay) {
      return {
        title: "Gäller bara åt ett håll",
        detail: `${signSummary(groups)}${nextBanAny(groups, today)} Pilen betyder att skylten bara gäller åt det håll den pekar. Vi ser inte om du står före eller efter skylten, så titta åt vilket håll pilen pekar och stå på den sidan.`,
      };
    }
    if (g.plates.some((p) => p.arrow === "slutar")) {
      return {
        title: "Står du före eller efter skylten?",
        detail: `${signSummary(groups)}${nextBanAny(groups, today)} Pilen betyder att det slutar gälla vid den här stolpen. Det gäller bara på sträckan fram till skylten, inte efter den.`,
      };
    }
  }
  return null;
}

/**
 * Turns a transcription into rules for `user` for the 7 days from `today`.
 * Pure and deterministic: the same transcription always gives the same answer.
 */
export function evaluateSign(tr: SignTranscription, today: CalDate, user: SignUser = DEFAULT_SIGN_USER, fallbackPrice: number | null = null): EngineResult {
  const retake = (why: string, code: RetakeCode, seenTimes?: PlateTime[]): EngineResult =>
    ({ status: "retake", rules: [], retake: why, retakeCode: code, ...(seenTimes?.length ? { seenTimes } : {}), notes: [], explain: [] });

  // Layer 2: is the reading good enough to use at all?
  if (!tr.readable) return tr.problem?.trim() ? retake(tr.problem.trim(), "custom") : retake(RETAKE.unreadable, "unreadable");
  const relevant = tr.plates.filter((p) => p.type !== "betalinfo" && p.type !== "annat");
  if (!relevant.length) return retake(RETAKE.noRule, "noRule");
  if (relevant.some((p) => !p.legible)) return retake(RETAKE.unreadable, "unreadable");
  if (relevant.some((p) => p.vehicles.includes("okand"))) return retake(RETAKE.symbol, "symbol");
  if (relevant.some((p) => p.times.some((t) => plateClock(t.start) === null || plateClock(t.end) === null))) return retake(RETAKE.time, "time");
  if (relevant.some((p) => (p.date_from || p.date_to) && (!monthDay(p.date_from) || !monthDay(p.date_to)))) return retake(RETAKE.time, "time");
  const groups = groupPlates(tr.plates);
  // A tilläggstavla with no main sign above it (cut-off photo): keep what it says so the app can show it.
  if (groups === "orphan") return retake(RETAKE.partial, "partial", relevant.filter((p) => !(MAIN_SIGNS as PlateType[]).includes(p.type)).flatMap((p) => p.times));
  if (!tr.complete) return retake(RETAKE.partial, "partial");
  if (!groups.some((g) => g.main !== "zon_slut" && g.main !== "slut_plats")) return retake(RETAKE.noRule, "noRule");

  // Catalogue: a plate we cannot interpret, or a fact the photo cannot show.
  const missing = missingInfo(groups, today);
  if (missing) return { status: "missing", rules: [], missing, notes: [], explain: [] };

  // Layer 4: each group, each condition separately.
  const week: Day[] = Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((date) => ({ date, wd: weekdayOf(date) as Weekday, cls: signDayType(date) }));
  const rules: Rule[] = [];
  const notes: string[] = [];
  const explain: string[] = [];
  let reservedFor: SignVehicle[] | undefined;

  for (const g of groups) {
    if (g.main === "zon_slut") {
      explain.push("Slut på zon: zonens regler gäller inte efter skylten.");
      continue;
    }
    if (g.main === "slut_plats") {
      explain.push("Slut på ändamålsplats eller vändplats: platsens regler gäller inte efter skylten.");
      continue;
    }
    for (const p of g.plates) if (p.boende_area) notes.push(`Boende ${p.boende_area.replace(/^boende\s*/i, "")}`.trim());
    const periodPlate = g.plates.find((p) => p.date_from && p.date_to);
    const period: Period = { from: periodPlate?.date_from ?? null, to: periodPlate?.date_to ?? null };
    // T6: times on a plate with no condition of its own (a bare time plate, or a vehicle plate such as
    // "[personbil] 22–06") bind the main sign and every condition in the group.
    const groupTimes = g.plates.filter((p) => p.times.length && !hasCondition(p)).flatMap((p) => p.times);
    const zone = g.plates[0]!.zone ? " i hela zonen" : "";

    if (g.main === "parkering" || g.main === "taxi" || g.main === "andamalsplats" || g.main === "busshallplats") {
      if (g.main === "busshallplats") {
        // E22: parking is forbidden at a bus stop (TrF 3 kap. 53 §); buses and the plates' exemptions aside.
        const exempt = [...new Set(g.plates.filter((p) => p.vehicles_except).flatMap((p) => p.vehicles as SignVehicle[]))];
        if (user.vehicle === "buss" || qualifies(exempt, user)) continue;
        const times = g.plates.flatMap((p) => p.times);
        for (const w of windows(times, week, period)) rules.push({ kind: "no_parking", note: `Busshållplats${times.length ? " " + whenSv(times) : ""}`, window: w });
        explain.push(`Busshållplats: du får inte parkera här ${whenOr(times)}${periodSv(period)}.`);
        continue;
      }
      // Who the place is for: vehicle plates (T7/T8/T24, "Lastplats"), the taxi sign itself (E23).
      const reservingPlates = g.plates.filter((p) => p.vehicles.length && !p.vehicles_except);
      const reserving = [...new Set([...(g.main === "taxi" ? ["taxi" as SignVehicle] : []), ...reservingPlates.flatMap((p) => p.vehicles as SignVehicle[])])];
      const qualified = reserving.length > 0 && qualifies(reserving, user);
      if (!reserving.length || qualified) explain.push(`P: parkering tillåten${zone}${groupTimes.length ? " " + whenSv(groupTimes) : ""}${periodSv(period)}.`);
      if (reserving.length && !qualified) {
        // TrF 3 kap. 53 §: a place reserved for a vehicle kind or purpose may not be used by others.
        // The reservation holds when its own plate's times say, else the group's times, else always.
        const own = reservingPlates.flatMap((p) => p.times);
        const times = own.length ? own : groupTimes;
        const note = reservedText(reserving);
        for (const w of windows(times, week, period)) rules.push({ kind: "no_parking", note: times.length ? `${note} ${whenSv(times)}` : note, window: w });
        reservedFor = reserving;
        explain.push(times.length
          ? `${note} ${whenSv(times)}. Då får du inte stå här, andra tider gäller vanliga regler.`
          : `${note}. Du får inte stå här.`);
      } else if (qualified && reserving.includes("laddande_elbil") && !reserving.includes(user.vehicle)) {
        explain.push("Laddplats: du får stå här bara medan bilen laddar.");
      } else if (qualified && reserving.includes("lastplats")) {
        explain.push("Lastplats: bara medan du lastar eller lossar gods.");
      } else if (qualified) {
        explain.push(`${reservedText(reserving).replace("Bara för", "Platsen är för")}, och det gäller dig.`);
      }
      // "Gäller ej …": the exempted vehicles may not use this P.
      for (const p of g.plates.filter((x) => x.vehicles_except && x.vehicles.length)) {
        const list = p.vehicles as SignVehicle[];
        if (!qualifies(list, user)) continue;
        const times = p.times.length ? p.times : groupTimes;
        const what = reservedText(list).replace(/^Bara för /, "");
        for (const w of windows(times, week, period)) rules.push({ kind: "no_parking", note: `Gäller inte ${what}`, window: w });
        explain.push(`"${p.text}": parkeringen gäller inte ${what}.`);
      }
      // Fee, time limit, disc: on every plate that concerns the user (a reserved plate's conditions only
      // for the vehicles it reserves for). Each plate's own times, else the group's (T6).
      for (const p of g.plates) {
        if (reservingPlates.includes(p) && !qualified) continue;
        if (p.vehicles_except) continue;
        const times = p.times.length ? p.times : groupTimes;
        if (textKind(p) === "biljett") {
          // T20: free of charge, but a ticket must be used (Transportstyrelsen).
          notes.push("Parkeringsbiljett krävs (gratis)");
          explain.push(`Parkeringsbiljett krävs ${whenOr(times)}${periodSv(period)}, men det kostar inget.`);
        }
        if (p.fee) {
          for (const w of windows(times, week, period)) rules.push({ kind: "paid", zoneCode: "Avgift", pricePerHourSek: p.price_per_hour ?? fallbackPrice ?? 0, window: w });
          explain.push(`Avgift ${whenOr(times)}${periodSv(period)}.`);
        }
        if (p.max_minutes && p.max_minutes > 0) {
          for (const w of windows(times, week, period)) rules.push({ kind: "max_duration", minutes: p.max_minutes, window: w });
          explain.push(`Högst ${p.max_minutes < 60 ? `${p.max_minutes} min` : `${p.max_minutes / 60} tim`} ${whenOr(times)}${p.disc ? ", med P-skiva" : ""}.`);
        } else if (p.disc) explain.push("P-skiva krävs.");
        if (p.disc) notes.push("P-skiva krävs");
      }
      continue;
    }

    // Bans: C35, C39, C36/C37, or a ban symbol on a plate. Times: every plate in the group.
    const stop = g.main === "stoppforbud" || g.main === "ban_tavla_s";
    const ownTimes = g.plates.flatMap((p) => p.times);
    const kind = stop ? "Stoppförbud" : "Parkeringsförbud";
    if (g.plates.some((p) => textKind(p) === "utanfor_markerad_plats")) {
      // "Utanför markerad plats": the ban is only outside the painted bays.
      notes.push("Stå bara i en markerad ruta");
      explain.push(`${kind} utanför markerade platser. Stå i en markerad ruta.`);
      continue;
    }
    const vehicles = [...new Set(g.plates.flatMap((p) => p.vehicles as SignVehicle[]))];
    const except = g.plates.some((p) => p.vehicles_except && p.vehicles.length);
    if (vehicles.length) {
      const hit = qualifies(vehicles, user);
      const what = reservedText(vehicles).replace(/^Bara för /, "");
      if (except ? hit : !hit) {
        explain.push(except ? `${kind}, men det gäller inte ${what}. Det gäller dig.` : `${kind} bara för ${what}. Det gäller inte dig.`);
        continue;
      }
    }
    const service = isService(g);
    const parity = g.main === "forbud_udda_datum" ? 1 : g.main === "forbud_jamna_datum" ? 0 : null;
    const wf = weekFilter(g);
    const onlyDates = parity === null && !wf ? undefined : (d: Day) => (parity === null || d.date.d % 2 === parity) && (!wf || wf(d));
    const label = g.main === "vandplats" ? "Vändplats, parkering förbjuden"
      : g.main === "noduppstallning" ? "Nöduppställningsplats, bara vid haveri"
      : parity === 1 ? "Parkeringsförbud udda datum" : parity === 0 ? "Parkeringsförbud jämna datum" : stop ? "Stoppförbud" : service ? "Städning" : "Parkeringsförbud";
    const when = whenSv(ownTimes);
    for (const w of windows(ownTimes, week, period, onlyDates))
      rules.push({ kind: service ? "service_day" : "no_parking", note: when ? `${label} ${when}` : label, window: w });
    explain.push(`${label}${zone} ${whenOr(ownTimes)}${periodSv(period)}${stop ? ": du får inte ens stanna" : ""}.`);
  }

  return { status: "ok", rules, reservedFor, notes: [...new Set(notes)].slice(0, 2), explain: [...new Set(explain)] };
}

// Catalogue re-exported here so packages/core/src/index.ts stays unchanged (no merge conflicts with other PRs).
export * from "./sign-catalog.ts";

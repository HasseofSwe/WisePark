/**
 * RDT regulations -> the same Rule model as ltf.ts. Anything not understood marks the result "unclear" (yellow, ask for a
 * sign photo) and creates no rule. A forbidden time is only ever created from an explicit förbud regulation we fully read.
 */
import { addDays, signDayType, weekdayOf, type CalDate } from "../calendar.ts";
import { dayTypeClasses } from "../ltf-interpret.ts";
import type { Rule, Weekday } from "../rules.ts";
import type { RdtForeskrift, RdtRegel } from "./rdt-read.ts";

export interface RdtRuleResult { rules: Rule[]; unclear: boolean; unclearWhat: string | null }

/** Vehicles that mean an ordinary car. Anything else restricts the rule to other vehicles (ignored for cars) or is unknown. */
const CAR = /^(personbil|bil|personbilar|lätt lastbil)$/;
const OTHER = /lastbil|buss|motorcykel|moped|cykel|taxi|rörelsehinder|husbil|släp|utryckning|beskickning|tung/;

export type Applies = "yes" | "no" | "unknown";
export function appliesToCar(fordon: string | null): Applies {
  if (fordon === null || CAR.test(fordon)) return "yes";
  return OTHER.test(fordon) ? "no" : "unknown";
}

export function regelRules(r: RdtRegel, today: CalDate): RdtRuleResult {
  const none = (unclear: boolean, what: string | null = null): RdtRuleResult => ({ rules: [], unclear, unclearWhat: what });
  if (r.kind === "okand") return none(true, r.what ?? "okänd regel");
  const ap = appliesToCar(r.fordon);
  if (ap === "unknown") return none(true, `okänt fordon "${r.fordon}"`);
  if (ap === "no") return none(false);
  if (r.kind === "laddplats") return none(false); // spot for charging cars only; handled like reserved spots later
  const dayClasses = r.dagtyp ? dayTypeClasses(r.dagtyp) : null;
  if (r.dagtyp && !dayClasses) return none(true, `okänd dagtyp "${r.dagtyp}"`);
  const rules: Rule[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i), wd = weekdayOf(d) as Weekday;
    if (r.weekdays && !r.weekdays.includes(wd)) continue;
    if (dayClasses && !dayClasses.includes(signDayType(d))) continue;
    const window = { days: [wd], start: r.start ?? 0, end: r.end === null ? 1440 : r.end === 0 && r.start !== null ? 1440 : r.end };
    if (r.kind === "forbud_stanna" || r.kind === "forbud_parkera") rules.push({ kind: "no_parking", note: r.kind === "forbud_stanna" ? "Stoppförbud" : "Parkeringsförbud", window });
    else if (r.kind === "tillat" && r.maxMinutes) rules.push({ kind: "max_duration", minutes: r.maxMinutes, window });
    else if (r.kind === "avgift" && r.pricePerHourSek !== null) rules.push({ kind: "paid", zoneCode: "Avgift", pricePerHourSek: r.pricePerHourSek, window });
  }
  return { rules, unclear: false, unclearWhat: null };
}

export function foreskriftRules(f: RdtForeskrift, today: CalDate): RdtRuleResult {
  if (!f.regler.length) return { rules: [], unclear: true, unclearWhat: "föreskrift utan läsbara regler" };
  const parts = f.regler.map((r) => regelRules(r, today));
  const bad = parts.find((p) => p.unclear);
  return { rules: parts.flatMap((p) => p.rules), unclear: !!bad, unclearWhat: bad?.unclearWhat ?? null };
}

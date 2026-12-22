import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { evaluateSign, SIGN_TRANSCRIPTION_SCHEMA, inPeriod } from "../src/sign-engine.ts";
import { CATALOG } from "../src/sign-catalog.ts";
import { combineSignAndCity, displayRules, normalizeReading, rulesForUser, signRules, signUnsure, type SignReading } from "../src/sign-read.ts";
import { assess, type LocalTime, type Weekday } from "../src/rules.ts";
import { weekdayOf, type CalDate } from "../src/calendar.ts";
import { SIGN_TRANSCRIPTION_SCHEMA as FN_SCHEMA } from "../../../supabase/functions/_shared/sign-schema.ts";
import { CASES, CAR, LORRY } from "./sign-bank/cases.ts";

function parseAt(at: string): { date: CalDate; now: LocalTime } {
  const [y, m, day, h, min] = (at.match(/\d+/g) ?? []).map(Number) as [number, number, number, number, number];
  const date = { y, m, d: day };
  return { date, now: { weekday: weekdayOf(date) as Weekday, minute: h * 60 + min } };
}

describe("sign bank (facit)", () => {
  for (const c of CASES) {
    describe(`${c.id}: ${c.title}`, () => {
      if (c.photo) it("has its photo", () => expect(existsSync(fileURLToPath(new URL(`./sign-bank/${c.photo}`, import.meta.url)))).toBe(true));
      if (c.retake) {
        it("asks for a new photo, never an answer", () => {
          const r = evaluateSign(c.transcription, { y: 2026, m: 12, d: 8 });
          expect(r.status).toBe("retake");
          expect(r.rules).toEqual([]);
          expect(r.retake).toMatch(/\S/);
          expect(r.retake).not.toMatch(/osäker|läs skylten/i);
        });
        return;
      }
      if (c.missing) {
        it("says exactly what is missing, never an answer", () => {
          const r = evaluateSign(c.transcription, { y: 2026, m: 12, d: 8 });
          expect(r.status).toBe("missing");
          expect(r.rules).toEqual([]);
          expect(`${r.missing?.title} ${r.missing?.detail}`).toMatch(c.missing!);
          expect(`${r.missing?.title} ${r.missing?.detail}`).not.toMatch(/osäker|läs skylten/i);
        });
        return;
      }
      it("explains every decision", () => {
        const r = evaluateSign(c.transcription, { y: 2026, m: 12, d: 8 });
        expect(r.explain.length).toBeGreaterThan(0);
        expect(r.explain.join(" ")).not.toMatch(/osäker|läs skylten/i);
      });
      if (c.notes) it("notes", () => expect(evaluateSign(c.transcription, { y: 2026, m: 12, d: 8 }).notes).toEqual(c.notes));
      for (const k of c.checks) {
        const who = k.user ? `${k.user.vehicle}${k.user.permits?.length ? "+" + k.user.permits.join(",") : ""}` : "personbil";
        it(`${k.at} ${who}`, () => {
          const { date, now } = parseAt(k.at);
          const r = evaluateSign(c.transcription, date, k.user ?? CAR);
          expect(r.status).toBe("ok");
          const a = assess(r.rules, now, 7 * 24 * 60);
          if (k.allowed !== undefined) expect(a.allowedNow, "allowed").toBe(k.allowed);
          if (k.paid !== undefined) expect(a.paidNow, "paid").toBe(k.paid);
          if (k.deadline !== undefined) expect(a.minutesUntilDeadline, "deadline").toBe(k.deadline);
          if (k.blockedUntil !== undefined) expect(a.blockedUntil, "blockedUntil").toBe(k.blockedUntil);
          if (k.paidUntil !== undefined) expect(a.paidUntil, "paidUntil").toBe(k.paidUntil);
          if (k.reason) expect(a.blockers.join(" | ")).toContain(k.reason);
        });
      }
    });
  }
});

describe("never green on doubt", () => {
  it("every retake case: signRules gives nothing and signUnsure is true", () => {
    for (const c of CASES.filter((x) => x.retake)) {
      const reading: SignReading = { readable: true, problem: null, plates: [], rules: [], notes: [], transcription: c.transcription };
      expect(signRules(reading, { y: 2026, m: 12, d: 8 })).toEqual([]);
      expect(signUnsure(reading) || !normalizeReading(reading, { y: 2026, m: 12, d: 8 }).readable).toBe(true);
    }
  });

  it("the lorry sign with the city saying 'free' still says no for a car (sign wins)", () => {
    const reading: SignReading = { readable: true, problem: null, plates: [], rules: [], notes: [], transcription: CASES[0]!.transcription };
    const { date, now } = parseAt("2026-12-05 13:09");
    const comb = combineSignAndCity(signRules(reading, date, null, CAR), [], now);
    expect(comb.assessment.allowedNow).toBe(false);
  });
});

describe("normalizeReading / displayRules (v2 -> old fields for the screens)", () => {
  const reading: SignReading = { readable: true, problem: null, plates: [], rules: [], notes: [], spot_for: [], car_allowed: "unclear", transcription: CASES[0]!.transcription };
  it("lorry sign: readable, reserved for lorries, car not allowed", () => {
    const n = normalizeReading(reading, { y: 2026, m: 12, d: 5 });
    expect(n.readable).toBe(true);
    expect(n.spot_for).toEqual(["lastbil"]);
    expect(n.car_allowed).toBe("no");
    expect(n.plates).not.toContain("Betala via Betala P eller i p-automat");
    expect(signUnsure(n)).toBe(false);
  });
  it("rows shown to a car: the reservation and the Friday ban, not the lorry fee", () => {
    const rows = rulesForUser(reading, CAR);
    expect([...new Set(rows.map((r) => r.kind))].sort()).toEqual(["no_parking", "reserved"]);
    expect(rows.filter((r) => r.kind === "reserved").map((r) => r.days[0])).toEqual(["weekday", "day_before_red"]);
    expect(rows.find((r) => r.kind === "no_parking")!.days).toEqual(["fri"]);
  });
  it("rows shown to a lorry: fee, limit and ban", () => {
    const kinds = rulesForUser(reading, LORRY).map((r) => r.kind);
    expect(kinds).toContain("paid");
    expect(kinds).toContain("max_duration");
    expect(kinds).toContain("no_parking");
  });
  it("displayRules keeps the parenthesis times as day before red day", () => {
    expect(displayRules(CASES[1]!.transcription).map((r) => r.days[0])).toEqual(["weekday", "day_before_red"]);
  });
  it("unusable transcription becomes a concrete retake message", () => {
    const bad = CASES.find((c) => c.id === "R2-otydlig-tavla")!;
    const n = normalizeReading({ ...reading, transcription: bad.transcription }, { y: 2026, m: 12, d: 8 });
    expect(n.readable).toBe(false);
    expect(n.problem).toMatch(/tydligare bild/);
  });
});

describe("tilläggstavla 8–17 / (8–14) / 8–13 röd", () => {
  const times = [{ format: "plain", day: null, start: "08:00", end: "17:00" }, { format: "paren", day: null, start: "08:00", end: "14:00" }, { format: "red", day: null, start: "08:00", end: "13:00" }] as const;
  const mk = (...plates: unknown[]) => ({ readable: true, problem: null, complete: true, plates }) as never;
  const base = { ban_symbol: "none", vehicles: [], vehicles_except: false, max_minutes: null, fee: false, price_per_hour: null, times: [], date_from: null, date_to: null, boende_area: null, legible: true, text: "" };
  it("alone: asks for the whole post but keeps the three times", () => {
    const r = evaluateSign(mk({ ...base, type: "tillaggstavla", times: [...times], text: "8-17 (8-14) 8-13" }), { y: 2026, m: 12, d: 21 });
    expect(r.status).toBe("retake");
    expect(r.retakeCode).toBe("partial");
    expect(r.seenTimes!.map((x) => x.format)).toEqual(["plain", "paren", "red"]);
    const n = normalizeReading({ readable: false, problem: null, plates: [], rules: [], notes: [], transcription: mk({ ...base, type: "tillaggstavla", times: [...times], text: "x" }) }, { y: 2026, m: 12, d: 21 });
    expect(n.problem_code).toBe("partial");
    expect(n.seen_times).toHaveLength(3);
  });
  it("under a P with fee: weekday 8–17, Saturday 8–14, Sunday 8–13", () => {
    const r = evaluateSign(mk({ ...base, type: "parkering", text: "P" }, { ...base, type: "tillaggstavla", fee: true, times: [...times], text: "Avgift" }), { y: 2027, m: 2, d: 1 });
    expect(r.status).toBe("ok");
    const paid = r.rules.filter((x) => x.kind === "paid").map((x) => (x as { window: { days: number[]; start: number; end: number } }).window);
    const w = (d: number) => paid.find((x) => x.days.includes(d))!;
    expect([w(1).start, w(1).end]).toEqual([480, 1020]);
    expect([w(6).start, w(6).end]).toEqual([480, 840]);
    expect([w(7).start, w(7).end]).toEqual([480, 780]);
  });
});

describe("helpers", () => {
  it("inPeriod wraps the new year", () => {
    expect(inPeriod({ y: 2026, m: 12, d: 9 }, "11-01", "05-15")).toBe(true);
    expect(inPeriod({ y: 2026, m: 7, d: 1 }, "11-01", "05-15")).toBe(false);
    expect(inPeriod({ y: 2026, m: 7, d: 1 }, null, null)).toBe(true);
  });
  it("Edge Function schema copy matches core", () => expect(FN_SCHEMA).toEqual(SIGN_TRANSCRIPTION_SCHEMA));
  it("schema keeps to what structured outputs accept: no null inside enum, no nullable enum", () => {
    const walk = (n: unknown): void => {
      if (!n || typeof n !== "object") return;
      const o = n as Record<string, unknown>;
      if (Array.isArray(o.enum)) {
        expect(o.enum.includes(null)).toBe(false);
        expect(Array.isArray(o.type)).toBe(false);
      }
      if (o.type === "object") expect(o.additionalProperties).toBe(false);
      Object.values(o).forEach(walk);
    };
    walk(SIGN_TRANSCRIPTION_SCHEMA);
  });
  it('day "none" means no named weekday', () => {
    const tr = { readable: true, problem: null, complete: true, plates: [
      { type: "parkeringsforbud", ban_symbol: "none", vehicles: [], vehicles_except: false, max_minutes: null, fee: false, price_per_hour: null, times: [{ format: "plain", day: "none", start: "08:00", end: "18:00" }], date_from: null, date_to: null, boende_area: null, legible: true, text: "8–18" },
    ] } as const;
    const r = evaluateSign(tr as never, { y: 2026, m: 12, d: 8 });
    expect(assess(r.rules, { weekday: 2, minute: 600 }).allowedNow).toBe(false);
    expect(assess(r.rules, { weekday: 7, minute: 600 }).allowedNow).toBe(true);
  });
});

describe("catalogue", () => {
  const prompt = readFileSync(fileURLToPath(new URL("../../../supabase/functions/read-sign/index.ts", import.meta.url)), "utf8");
  it("every sign and plate in the catalogue has at least one bank case", () => {
    const covered = new Set(CASES.flatMap((c) => c.covers ?? []));
    expect(CATALOG.map((e) => e.code).filter((code) => !covered.has(code))).toEqual([]);
  });
  it("every bank case names only catalogue codes", () => {
    const codes = new Set(CATALOG.map((e) => e.code));
    expect(CASES.flatMap((c) => c.covers ?? []).filter((x) => !codes.has(x))).toEqual([]);
  });
  it("the read-sign prompt teaches every catalogue value to the AI", () => {
    for (const e of CATALOG) {
      for (const q of e.ai.match(/"([a-z_]+)"/g) ?? []) expect(prompt, `${e.code} ${q}`).toContain(q);
      if (/^[CET]\d+$/.test(e.code)) expect(prompt, e.code).toContain(e.code);
    }
  });
});

describe("skylt med pil: svaret börjar med vad skylten betyder", () => {
  const P = (o: object) => ({ type: "tillaggstavla", ban_symbol: "none", vehicles: [], vehicles_except: false, max_minutes: null, fee: false, price_per_hour: null, disc: false, zone: false, text_kind: "none", arrow: "none", weeks: "none", times: [], date_from: null, date_to: null, boende_area: null, legible: true, text: "", ...o });
  const tr = {
    readable: true, problem: null, complete: true,
    plates: [
      P({ type: "parkering", text: "P" }),
      P({ fee: true, text: "Avgift Taxa A" }),
      P({ boende_area: "Solna", text: "Boende Solna" }),
      P({ ban_symbol: "parkeringsforbud", times: [{ format: "plain", day: "thu", start: "10:00", end: "14:00" }], weeks: "even", date_from: "08-01", date_to: "06-30", text: "Torsdag 10-14 jämna veckor Augusti-Juni" }),
      P({ arrow: "borjar", text: "Pil nedåt" }),
    ],
  } as never;
  it("nämner avgift, boende, förbud och nästa förbudstid före pilen, utan rå kodsträng", () => {
    const r = evaluateSign(tr, { y: 2026, m: 12, d: 22 });
    expect(r.status).toBe("missing");
    const d = r.missing!.detail;
    expect(d).toMatch(/avgift/);
    expect(d).toMatch(/boendeparkering Solna/);
    expect(d).toMatch(/parkeringsförbud/);
    expect(d).toContain("Nästa förbudstid: torsdag 24 december kl 10–14");
    expect(d).not.toMatch(/Pil nedåt/);
    expect(d.indexOf("Pilen")).toBeGreaterThan(d.indexOf("förbud"));
  });
  it("hoppar över ojämn vecka", () => {
    const r = evaluateSign(tr, { y: 2026, m: 12, d: 25 });
    expect(r.missing!.detail).toContain("torsdag 14 januari");
  });
});

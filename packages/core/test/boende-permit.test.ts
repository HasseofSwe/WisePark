import { describe, expect, it } from "vitest";
import { boendePaidOn, boendeReminderPlan, boendeState, nextPeriod, parseDateInput, stockholmNow, suggestedTo } from "../src/boende-permit.ts";

const today = { y: 2026, m: 12, d: 5 };
const all = { d3: true, d1: true, d0: true };

describe("boendeparkering period", () => {
  it("30 days: to = from + 29", () => {
    expect(suggestedTo("period30", "2026-11-19")).toBe("2026-12-18");
    expect(suggestedTo("day", "2026-12-05")).toBe("2026-12-05");
    expect(suggestedTo("subscription", "2026-12-05")).toBeNull();
  });
  it("next period starts the day after", () => {
    expect(nextPeriod({ pay: "period30", from: "2026-11-19", to: "2026-12-18" })).toEqual({ pay: "period30", from: "2026-12-19", to: "2027-01-17" });
    expect(nextPeriod({ pay: "day", from: "2026-12-05", to: "2026-12-07" })).toEqual({ pay: "day", from: "2026-12-08", to: "2026-12-10" });
  });
  it("state and paid", () => {
    const p = { pay: "period30" as const, from: "2026-11-19", to: "2026-12-18" };
    expect(boendeState(p, today)).toEqual({ kind: "active", daysLeft: 13 });
    expect(boendeState(p, { y: 2026, m: 12, d: 18 })).toEqual({ kind: "active", daysLeft: 0 });
    expect(boendeState(p, { y: 2026, m: 12, d: 19 })).toEqual({ kind: "expired", daysAgo: 1 });
    expect(boendeState(p, { y: 2026, m: 11, d: 1 })).toEqual({ kind: "upcoming", startsIn: 18 });
    expect(boendePaidOn(p, { y: 2026, m: 12, d: 19 })).toBe(false);
    // No saved period: never treated as paid (the app shows the fee + a note instead).
    expect(boendePaidOn(null, today)).toBe(false);
    expect(boendePaidOn({ pay: "subscription", from: "2026-01-01" }, today)).toBe(true);
  });
  it("reminders 3 d / 1 d at 18:00 and the morning of", () => {
    const p = { pay: "period30" as const, from: "2026-11-19", to: "2026-12-18" };
    const plan = boendeReminderPlan(p, all, { date: today, minute: 12 * 60 });
    expect(plan.map((r) => [r.kind, `${r.date.m}/${r.date.d}`, r.hour])).toEqual([["d3", "12/15", 18], ["d1", "12/17", 18], ["d0", "12/18", 8]]);
    expect(boendeReminderPlan(p, { d3: false, d1: true, d0: true }, { date: { y: 2026, m: 12, d: 17 }, minute: 19 * 60 }).map((r) => r.kind)).toEqual(["d0"]);
    expect(boendeReminderPlan({ pay: "subscription", from: "2026-01-01" }, all, { date: today, minute: 0 })).toEqual([]);
  });
  it("parses typed dates", () => {
    expect(parseDateInput("2026-12-18", today)).toBe("2026-12-18");
    expect(parseDateInput("18/12", today)).toBe("2026-12-18");
    expect(parseDateInput("18 dec", today)).toBe("2026-12-18");
    expect(parseDateInput("17 januari", today)).toBe("2027-01-17");
    expect(parseDateInput("19/11", today)).toBe("2026-11-19");
    expect(parseDateInput("1.2.2027", today)).toBe("2027-02-01");
    expect(parseDateInput("31/2", today)).toBeNull();
    expect(parseDateInput("igår", today)).toBeNull();
  });
  it("Stockholm now", () => {
        expect(stockholmNow(new Date("2026-12-05T19:30:00Z"))).toEqual({ date: today, minute: 20 * 60 + 30 });
  });
});

import { normalizePermitRead, PERMIT_READ_SCHEMA } from "../src/boende-permit.ts";
import { PERMIT_READ_SCHEMA as FN_SCHEMA } from "../../../supabase/functions/_shared/permit-schema.ts";

describe("reading the receipt", () => {
  const base = { readable: true, problem: null, pay: "period30" as const, from: "2026-11-19", to: "2026-12-18", code: " 30 ", plate: "abc 123", area: "Vasastaden" };
  it("Edge Function schema copy matches core", () => expect(FN_SCHEMA).toEqual(PERMIT_READ_SCHEMA));
  it("cleans a good read", () => {
    expect(normalizePermitRead(base)).toEqual({ ok: true, period: { pay: "period30", from: "2026-11-19", to: "2026-12-18" }, code: "30", plate: "ABC123", area: "Vasastaden" });
  });
  it("fills the missing date of a 30-day period", () => {
    const r = normalizePermitRead({ ...base, from: null });
    expect(r.ok && r.period.from).toBe("2026-11-19");
  });
  it("rejects bad dates and unreadable photos", () => {
    expect(normalizePermitRead({ ...base, to: "2026-11-01" }).ok).toBe(false);
    expect(normalizePermitRead({ ...base, from: "2026-02-31", to: null }).ok).toBe(false);
    expect(normalizePermitRead({ ...base, readable: false, problem: "Ta en ny bild" })).toEqual({ ok: false, problem: "Ta en ny bild" });
  });
});

import { describe, expect, it } from "vitest";
import { HISTORY_CAP, estimateFee, groupByMonth, monthKey, photosForParking, proofId, pruneHistory, type Rule, type Weekday } from "../src/index.ts";

// Stockholm is UTC+1 in winter.
const at = (iso: string) => Date.parse(iso);

describe("history months and totals", () => {
  it("groups by Stockholm month, newest first, with time and fee", () => {
    const items = [
      { start: at("2026-11-29T21:31:00Z"), end: at("2026-11-30T07:10:00Z"), costSek: 30 },
      { start: at("2026-12-04T12:05:00Z"), end: at("2026-12-04T14:40:00Z"), costSek: 68 },
      { start: at("2026-12-01T23:10:00Z"), end: at("2026-12-02T06:30:00Z") },
    ];
    const g = groupByMonth(items);
    expect(g.map((m) => m.key)).toEqual(["2026-12", "2026-11"]);
    expect(g[0]).toMatchObject({ count: 2, minutes: 155 + 440, costSek: 68, hasCost: true });
    expect(g[1]).toMatchObject({ count: 1, minutes: 579, costSek: 30 });
  });

  it("uses Stockholm time for the month (23:30 on 30 Nov UTC is 1 Dec)", () => {
    expect(monthKey(at("2026-11-30T23:30:00Z"))).toBe("2026-12");
  });

  it("keeps two years and at most HISTORY_CAP", () => {
    const now = at("2026-12-05T12:00:00Z");
    const old = { start: now - 731 * 86_400_000, end: now - 731 * 86_400_000 + 60_000 };
    const fresh = { start: now - 10 * 86_400_000, end: now - 10 * 86_400_000 + 60_000 };
    expect(pruneHistory([old, fresh], now)).toEqual([fresh]);
    const many = Array.from({ length: HISTORY_CAP + 5 }, (_, i) => ({ start: now - i * 60_000, end: now - i * 60_000 + 1 }));
    expect(pruneHistory(many, now)).toHaveLength(HISTORY_CAP);
  });
});

describe("estimateFee", () => {
  const weekday = { days: [1, 2, 3, 4, 5] as Weekday[], start: 7 * 60, end: 19 * 60 };
  const rules: Rule[] = [{ kind: "paid", window: weekday, pricePerHourSek: 26, zoneCode: "Taxa 2" }, { kind: "service_day", window: { days: [2], start: 0, end: 360 } }];

  it("charges only the paid hours", () => {
    // Fri 4 Dec 2026 17:00–21:00 local: 2 paid hours.
    expect(estimateFee(rules, at("2026-12-04T16:00:00Z"), at("2026-12-04T20:00:00Z"))).toBe(52);
  });

  it("is free over a weekend and null without a paid rule", () => {
    expect(estimateFee(rules, at("2026-12-05T09:00:00Z"), at("2026-12-05T15:00:00Z"))).toBe(0);
    expect(estimateFee([rules[1]!], at("2026-12-04T09:00:00Z"), at("2026-12-04T10:00:00Z"))).toBeNull();
    expect(estimateFee(undefined, 0, 1)).toBeNull();
  });

  it("handles overnight paid windows", () => {
    const night: Rule[] = [{ kind: "paid", window: { days: [5], start: 22 * 60, end: 2 * 60 }, pricePerHourSek: 10, zoneCode: "X" }];
    // Fri 21:00 → Sat 03:00 local: 4 paid hours.
    expect(estimateFee(night, at("2026-12-04T20:00:00Z"), at("2026-12-05T02:00:00Z"))).toBe(40);
  });
});

describe("proofId", () => {
  it("is stable and changes when the time or place changes", () => {
    const h = { start: 1, end: 2, lat: 59.3462, lng: 18.0459, plate: "ABC123", photoAt: [5] };
    expect(proofId(h)).toMatch(/^WP-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    expect(proofId(h)).toBe(proofId({ ...h }));
    expect(proofId({ ...h, end: 3 })).not.toBe(proofId(h));
    expect(proofId({ ...h, lat: 59.3463 })).not.toBe(proofId(h));
  });
});

describe("photosForParking", () => {
  const p = { sessionId: "s1", start: 1_000_000, end: 5_000_000, lat: 59.3462, lng: 18.0459 };
  it("takes photos from the session and nearby photos from just before", () => {
    const photos = [
      { id: "a", at: 2_000_000, sessionId: "s1" },
      { id: "b", at: 1_000_000 - 10 * 60_000, lat: 59.3463, lng: 18.0459 },
      { id: "c", at: 1_000_000 - 10 * 60_000, lat: 59.36, lng: 18.0459 },
      { id: "d", at: 1_000_000 - 40 * 60_000, lat: 59.3462, lng: 18.0459 },
    ];
    expect(photosForParking(photos, p).map((x) => x.id)).toEqual(["a", "b"]);
  });
});

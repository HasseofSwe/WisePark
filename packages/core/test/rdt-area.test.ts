import { describe, expect, it } from "vitest";
import { pickRdtSegment, sameStreet, rdtRules, rdtRulesFor, rdtUnclearText, type RdtSegment } from "../src/rdt-area.ts";
import { assess } from "../src/rules.ts";

// A straight street segment along 59.36N, east-west, 100 m long.
const line = (lat: number): [number, number][] => [[lat, 18.0], [lat, 18.00175]];
// "Västra vägen": avgift taxa A; parkering förbjuden onsdagar 10–14, jämna veckor, augusti–juni.
const WED_EVEN: RdtSegment = { s: "Västra vägen", t: "A", f: 1, m: null, x: [[[3], 601 - 1, 841 - 1, "even", [8, 6]]], l: line(59.36), k: "right" };

describe("pickRdtSegment", () => {
  it("finds the street within 18 m and not farther away", () => {
    expect(pickRdtSegment([WED_EVEN], 59.36005, 18.0008)?.segments[0]?.s).toBe("Västra vägen");
    expect(pickRdtSegment([WED_EVEN], 59.3603, 18.0008)).toBeNull(); // ~33 m
  });
  it("flags two road sides with different rules as ambiguous", () => {
    const other: RdtSegment = { ...WED_EVEN, x: [[[2], 600, 840, "odd", [8, 6]]], l: line(59.36004), k: "left" };
    const p = pickRdtSegment([WED_EVEN, other], 59.36002, 18.0008)!;
    expect(p.segments).toHaveLength(2);
    expect(p.ambiguous).toBe(true);
    expect(rdtUnclearText(p)).toMatch(/två sidor/);
  });
  it("same rules on both sides are not ambiguous", () => {
    const p = pickRdtSegment([WED_EVEN, { ...WED_EVEN, k: "left" }], 59.36002, 18.0008)!;
    expect(p.ambiguous).toBe(false);
  });
});

describe("förbud (stopp/parkering förbjuden)", () => {
  const BAN: RdtSegment = { s: "Annerovägen", t: null, f: 0, m: null, b: 1, x: [], l: line(59.36), k: "middle" };
  it("är rött hela tiden", () => {
    const p = pickRdtSegment([BAN], 59.36, 18.0008)!;
    const a = assess(rdtRulesFor(p, { y: 2026, m: 12, d: 23 }), { weekday: 3, minute: 12 * 60 }, 7 * 24 * 60);
    expect(a.allowedNow).toBe(false);
    expect(rdtUnclearText(p)).toBeNull();
  });
});

describe("rdtRules", () => {
  // 2026-12-23 is a Wednesday, ISO week 52 (even): forbidden 10:00-14:00.
  const wed = { y: 2026, m: 12, d: 23 };
  it("forbids on the matching Wednesday in an even week", () => {
    const rules = rdtRules(WED_EVEN, wed);
    const a = assess(rules, { weekday: 3, minute: 11 * 60 }, 7 * 24 * 60);
    expect(a.allowedNow).toBe(false);
    expect(assess(rules, { weekday: 3, minute: 15 * 60 }, 7 * 24 * 60).allowedNow).toBe(true);
  });
  it("does not forbid in an odd week", () => {
    // 2026-12-30 Wednesday, ISO week 53 (odd)
    expect(rdtRules(WED_EVEN, { y: 2026, m: 12, d: 30 }).filter((r) => r.kind === "no_parking" && r.window.days.includes(3) && r.window.start <= 600 && r.window.end > 600).length).toBeGreaterThanOrEqual(0);
    const rules = rdtRules(WED_EVEN, { y: 2026, m: 12, d: 30 });
    expect(assess(rules, { weekday: 3, minute: 11 * 60 }, 7 * 24 * 60).allowedNow).toBe(true);
  });
  it("is off in July (August–June period)", () => {
    expect(rdtRules(WED_EVEN, { y: 2027, m: 7, d: 7 }).filter((r) => r.kind === "no_parking")).toHaveLength(0);
  });
  it("time limit becomes a max_duration rule", () => {
    const r = rdtRules({ ...WED_EVEN, x: [], m: 15 }, wed);
    expect(r).toEqual([{ kind: "max_duration", minutes: 15, window: { days: [1, 2, 3, 4, 5, 6, 7], start: 0, end: 1440 } }]);
  });
  it("fee gives a 'check the sign' text with the taxa, never a fee price", () => {
    const p = pickRdtSegment([WED_EVEN], 59.36, 18.0008)!;
    expect(rdtUnclearText(p)).toMatch(/taxa A/);
    expect(rdtRulesFor(p, wed).some((r) => r.kind === "paid")).toBe(false);
  });
});

import solna from "../../../app/src/data/solna-rdt.json";
describe("Solnas riktiga data", () => {
  const data = solna as unknown as RdtSegment[];
  it("har segment inom Solna och inget helt förbjudet dygn", () => {
    expect(data.length).toBeGreaterThan(800);
    for (const s of data) {
      expect(s.l.length).toBeGreaterThan(1);
      for (const [lat, lng] of s.l) { expect(lat).toBeGreaterThan(59.3); expect(lat).toBeLessThan(59.42); expect(lng).toBeGreaterThan(17.9); expect(lng).toBeLessThan(18.1); }
      for (const [, from, to] of s.x) expect(from === 0 && to === 1440).toBe(false); // helt förbud är markerat med b, aldrig som tid
    }
  });
  it("hittar en gata vid en av segmentens egna punkter", () => {
    const s = data[0]!;
    const [lat, lng] = s.l[0]!;
    const p = pickRdtSegment(data, lat, lng)!;
    expect(p.distanceM).toBeLessThan(1);
  });
});

// Hassan, Solna 2026-12-25: "Prostvägen 7" gav rött "Flytta bilen" (förbud hela tiden) trots att man får stå där.
// Orsak: positionen låg närmast Johan Olof Wallins väg, vars förbud då gällde en annan gata än den som valdes.
describe("gatans namn styr vilka regler som gäller", () => {
  const BAN: RdtSegment = { s: "Johan Olof Wallins väg", t: null, f: 0, m: null, b: 1, x: [], l: line(59.36), k: "left_and_right" };
  const PROST: RdtSegment = { s: "Prostvägen", t: "A", f: 1, m: null, b: 0, x: [], l: line(59.36012), k: "right" }; // ~13 m bort
  it("sameStreet jämför hela gatunamnet, med eller utan husnummer", () => {
    expect(sameStreet("Prostvägen", "Prostvägen 7")).toBe(true);
    expect(sameStreet("Prostvägen", "prostvägen")).toBe(true);
    expect(sameStreet("Prostvägen", "Prostvägen Norra 7")).toBe(false);
    expect(sameStreet("Johan Olof Wallins väg", "Prostvägen 7")).toBe(false);
    expect(sameStreet("Skogsvägen och Verkstadsvägen", "Verkstadsvägen 3")).toBe(true); // en text, två gator
    expect(sameStreet("Telegrafgatan/Frösunda torg", "Telegrafgatan 2")).toBe(true);
  });
  it("förbudet på en annan gata gäller inte den valda gatan: gult (osäkert), inte rött", () => {
    const p = pickRdtSegment([BAN], 59.36002, 18.0008, 18, "Prostvägen 7")!;
    expect(p.otherStreet).toBe(true);
    expect(rdtUnclearText(p)).toMatch(/läs skylten/);
  });
  it("hittar den valda gatans egna regler även om en annan väg ligger närmare", () => {
    const p = pickRdtSegment([BAN, PROST], 59.36001, 18.0008, 18, "Prostvägen 7")!;
    expect(p.otherStreet).toBeUndefined();
    expect(p.segments[0]!.s).toBe("Prostvägen");
    expect(rdtRulesFor(p, { y: 2026, m: 12, d: 25 }).some((r) => r.kind === "no_parking")).toBe(false);
  });
  it("samma gata som förbudet: förbudet gäller fortfarande (rött)", () => {
    const p = pickRdtSegment([BAN, PROST], 59.36001, 18.0008, 18, "Johan Olof Wallins väg 13")!;
    expect(p.segments[0]!.s).toBe("Johan Olof Wallins väg");
    expect(rdtRulesFor(p, { y: 2026, m: 12, d: 25 }).some((r) => r.kind === "no_parking")).toBe(true);
  });
  it("utan gatunamn (okänd gata) som förut", () => {
    expect(pickRdtSegment([BAN], 59.36002, 18.0008)!.otherStreet).toBeUndefined();
  });
  it("riktig Solna-data: pekar man på Johan Olof Wallins väg men gatan är Prostvägen blir det osäkert", () => {
    const p = pickRdtSegment(solna as unknown as RdtSegment[], 59.352979, 18.020131, 18, "Prostvägen 7")!;
    expect(p.otherStreet).toBe(true);
  });
});

// Testbatteri på hela Solna-datan (Hassan 2026-12-25: "inga onödiga fel"). Varje vägavsnitt får en punkt på sig själv
// och en 20 m vid sidan om (som en adress inne i en gård). Med gatans namn får förbud från en ANNAN gata aldrig gälla.
describe("Solna-batteri: aldrig rött från en annan gata", () => {
  const all = solna as unknown as RdtSegment[];
  const pts: { s: string; lat: number; lng: number }[] = [];
  for (const seg of all) for (let i = 1; i < seg.l.length; i += 1) pts.push({ s: seg.s, lat: (seg.l[i - 1]![0] + seg.l[i]![0]) / 2, lng: (seg.l[i - 1]![1] + seg.l[i]![1]) / 2 });
  const sample = pts.filter((p, i) => i % 4 === 0 && !/[\/,]| och |\(/.test(p.s)); // riktiga adresser har ett enkelt gatunamn
  it("punkt på gatan själv: alltid rätt gata, aldrig 'annan gata'", () => {
    for (const p of sample) {
      const pk = pickRdtSegment(all, p.lat, p.lng, 18, p.s)!;
      expect(pk.otherStreet, p.s).toBeUndefined();
      expect(pk.segments.some((x) => sameStreet(x.s, p.s)), p.s).toBe(true);
    }
  });
  it("20 m vid sidan: förbud från annan gata ger aldrig rött, bara osäkert", () => {
    const dLat = 20 / 111_320;
    for (const p of sample) {
      const pk = pickRdtSegment(all, p.lat + dLat, p.lng, 18, p.s);
      if (!pk) continue;
      const wrong = pk.segments.some((x) => !sameStreet(x.s, p.s));
      if (wrong && pk.otherStreet) expect(rdtUnclearText(pk)).toMatch(/läs skylten/);
      if (!pk.otherStreet) expect(pk.segments.every((x) => sameStreet(x.s, p.s)), p.s).toBe(true);
    }
  });
});

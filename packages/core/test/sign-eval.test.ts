import { describe, expect, it } from "vitest";
import { CASES, CAR } from "./sign-bank/cases.ts";
import { defaultProbes, fieldDiffs, verdict } from "../../../scripts/sign-eval/compare.ts";
import type { SignTranscription } from "../src/sign-engine.ts";

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const pCase = CASES.find((c) => c.id === "02-avgift-8-18-11-17")!;

describe("sign-eval compare", () => {
  it("same transcription: no field diffs, all verdicts ok", () => {
    for (const c of CASES.filter((c) => c.transcription.readable && !c.retake)) {
      expect(fieldDiffs(c.transcription, clone(c.transcription))).toEqual([]);
      for (const p of defaultProbes()) expect(verdict(c.transcription, clone(c.transcription), p).cls).toBe("ok");
    }
  });
  it("finds a changed field", () => {
    const ai = clone(pCase.transcription) as SignTranscription;
    ai.plates[1]!.times[0]!.end = "20:00";
    expect(fieldDiffs(pCase.transcription, ai)).toEqual([expect.objectContaining({ plate: 1, field: "times" })]);
  });
  it("AI drops a parking ban plate -> false green", () => {
    const c = CASES.find((c) => c.id === "01-lastbil-fred-0-6")!;
    const ai = clone(c.transcription) as SignTranscription;
    ai.plates = ai.plates.filter((p) => p.ban_symbol === "none");
    const v = verdict(c.transcription, ai, { at: "2026-12-11 03:00", user: CAR });
    expect(v.cls).toBe("false_green");
  });
  it("AI says unreadable -> asked (safe)", () => {
    const ai = { readable: false, problem: "suddig", complete: false, plates: [] } as SignTranscription;
    expect(verdict(pCase.transcription, ai, { at: "2026-12-08 10:00", user: CAR }).cls).toBe("asked");
  });
  it("AI drops the fee -> wrong_fee", () => {
    const ai = clone(pCase.transcription) as SignTranscription;
    ai.plates[1]!.fee = false;
    expect(verdict(pCase.transcription, ai, { at: "2026-12-08 10:00", user: CAR }).cls).toBe("wrong_fee");
  });
});

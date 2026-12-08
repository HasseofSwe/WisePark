import { describe, expect, it } from "vitest";
import { CAR_CHECK_SCHEMA, carVerdict, type CarCheck } from "../src/index.ts";
import { CAR_CHECK_SCHEMA as FN_SCHEMA } from "../../../supabase/functions/_shared/car-schema.ts";

const base = (items: CarCheck["items"]): CarCheck => ({ readable: true, problem: null, items, summary: "" });
const ok = (kind: CarCheck["items"][number]["kind"]) => ({ kind, status: "ok" as const, estimate_m: null, text: "" });

describe("car-check", () => {
  it("Edge Function schema copy matches core", () => expect(FN_SCHEMA).toEqual(CAR_CHECK_SCHEMA));

  it("a distance under the legal limit is always 'move', whatever the model said", () => {
    const v = carVerdict(base([{ kind: "crossing", status: "ok", estimate_m: 6, text: "" }, ok("kerb")]));
    expect(v.verdict).toBe("move");
    expect(v.worst?.kind).toBe("crossing");
  });

  it("ok when everything is fine and far enough", () => {
    const v = carVerdict(base([{ kind: "crossing", status: "ok", estimate_m: 13, text: "" }, ok("kerb"), ok("direction")]));
    expect(v).toEqual({ verdict: "ok", worst: null });
  });

  it("just over the limit in a photo is unsure, not ok", () => {
    const v = carVerdict(base([{ kind: "crossing", status: "ok", estimate_m: 11, text: "" }, ok("kerb")]));
    expect(v.verdict).toBe("unsure");
    expect(v.worst?.kind).toBe("crossing");
  });

  it("map within the limit but photo says ok: unsure with the conflict", () => {
    const v = carVerdict(base([{ kind: "crossing", status: "ok", estimate_m: 14, text: "" }]), [{ kind: "crossing", distanceM: 7 }]);
    expect(v.verdict).toBe("unsure");
    expect(v.conflict).toEqual({ kind: "crossing", mapM: 7, photoM: 14 });
    const n = carVerdict(base([ok("kerb")]), [{ kind: "bus_stop", distanceM: 12 }]);
    expect(n.conflict).toEqual({ kind: "bus_stop", mapM: 12, photoM: null });
  });

  it("map far away does not change an ok photo", () => {
    expect(carVerdict(base([ok("kerb")]), [{ kind: "crossing", distanceM: 30 }]).verdict).toBe("ok");
  });

  it("wheel on the pavement is a problem; unsure only when nothing is wrong", () => {
    expect(carVerdict(base([{ kind: "kerb", status: "problem", estimate_m: null, text: "" }])).verdict).toBe("move");
    expect(carVerdict(base([{ kind: "driveway", status: "unsure", estimate_m: null, text: "" }])).verdict).toBe("unsure");
  });

  it("unreadable photo", () => {
    expect(carVerdict({ readable: false, problem: "Gå bakåt", items: [], summary: "" }).verdict).toBe("unreadable");
  });
});

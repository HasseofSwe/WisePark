import { describe, expect, it } from "vitest";
import { buildOpenPlan, customOperator, storeUrl } from "../src/index.ts";

describe("customOperator (Annan app)", () => {
  const op = customOperator("Aimo Park");
  it("has no scheme, so the plan goes straight to the store search", () => {
    const plan = buildOpenPlan(op, "android");
    expect(plan.tryUrls).toEqual([]);
    expect(plan.fallbackUrl).toContain("play.google.com/store/search?q=Aimo%20Park");
  });
  it("uses a web search on iOS because there is no App Store id", () => {
    expect(storeUrl(op, "ios")).toContain("google.com/search?q=Aimo%20Park");
  });
});

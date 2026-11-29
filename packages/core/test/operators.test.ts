import { describe, expect, it } from "vitest";
import { OPERATORS, buildOpenPlan, getOperator, payButtonLabel, storeUrl } from "../src/operators.ts";

describe("operators", () => {
  it("lists the four Stockholm apps with unique ids", () => {
    expect(OPERATORS.map((o) => o.id).sort()).toEqual(["easypark", "epark", "mobill", "parkster"]);
  });
  it("native: tries scheme first, falls back to store", () => {
    const ep = getOperator("easypark")!;
    expect(buildOpenPlan(ep, "ios", "3")).toEqual({ tryUrls: ["easypark://"], fallbackUrl: "https://apps.apple.com/se/app/id449594317" });
    expect(buildOpenPlan(ep, "android").fallbackUrl).toBe("https://play.google.com/store/apps/details?id=net.easypark.android");
  });
  it("uses zone link before plain scheme when an operator supports it", () => {
    const op = { ...getOperator("parkster")!, zoneLink: (z: string) => `parkster://zone/${z}` };
    expect(buildOpenPlan(op, "android", "12").tryUrls).toEqual(["parkster://zone/12", "parkster://"]);
  });
  it("unknown Android package falls back to Play search", () => {
    expect(storeUrl(getOperator("mobill")!, "android")).toBe("https://play.google.com/store/search?q=Mobill&c=apps");
  });
  it("browsers never try schemes", () => {
    const op = getOperator("epark")!;
    expect(buildOpenPlan(op, "web-ios").tryUrls).toEqual([]);
    expect(buildOpenPlan(op, "web-desktop").fallbackUrl).toBe(op.website);
  });
  it("label shows zone code", () => {
    expect(payButtonLabel(getOperator("parkster")!, "4")).toBe("Betala i Parkster · zon 4");
    expect(payButtonLabel(getOperator("easypark")!, "Taxa 3", "Öppna")).toBe("Öppna EasyPark · Taxa 3");
    expect(getOperator("nope")).toBeNull();
  });
});

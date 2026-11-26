import { describe, expect, it } from "vitest";
import { InvalidTransitionError, isConfirmedByPartner, nextStatus } from "../src/session.ts";

describe("session lifecycle", () => {
  it("goes detected → active only via partner confirmation", () => {
    let s = nextStatus("detected", { type: "ZONE_RESOLVED" });
    expect(s).toBe("awaiting_confirmation");
    s = nextStatus(s, { type: "USER_CONFIRMED" });
    expect(s).toBe("starting");
    expect(isConfirmedByPartner(s)).toBe(false);
    s = nextStatus(s, { type: "PARTNER_CONFIRMED_START" });
    expect(s).toBe("active");
    expect(isConfirmedByPartner(s)).toBe(true);
  });

  it("cannot jump from awaiting_confirmation to active via a partner event", () => {
    expect(() => nextStatus("awaiting_confirmation", { type: "PARTNER_CONFIRMED_START" })).toThrow(InvalidTransitionError);
  });

  it("failed extension keeps session active", () => {
    expect(nextStatus("extending", { type: "PARTNER_REJECTED", reason: "x" })).toBe("active");
  });

  it("terminal states accept nothing", () => {
    expect(() => nextStatus("completed", { type: "USER_CONFIRMED" })).toThrow();
    expect(() => nextStatus("failed", { type: "USER_CONFIRMED" })).toThrow();
  });
});

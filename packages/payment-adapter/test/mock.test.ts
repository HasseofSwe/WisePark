import { describe, expect, it } from "vitest";
import { MockPartner, resolvePending, startPaidSession } from "../src/index.ts";

const req = { idempotencyKey: "k1", partnerZoneId: "Z3", licensePlate: "ABC123", partnerCustomerRef: "c", paymentMethodRef: "pm" };

describe("payment adapter with mock partner", () => {
  it("start is idempotent", async () => {
    const p = new MockPartner({ zones: { Z3: 26 } });
    const a = await p.start(req);
    const b = await p.start(req);
    expect(a.partnerSessionId).toBe(b.partnerSessionId);
  });

  it("registered → active", async () => {
    const out = await startPaidSession(new MockPartner({ zones: { Z3: 26 } }), req);
    expect(out.status).toBe("active");
  });

  it("pending stays starting until partner confirms", async () => {
    const p = new MockPartner({ zones: { Z3: 26 }, asyncConfirmation: true });
    const out = await startPaidSession(p, req);
    expect(out.status).toBe("starting");
    p.confirmPending();
    expect(await resolvePending(p, out.partnerSessionId!)).toBe("active");
  });

  it("outage never shows as paid", async () => {
    const out = await startPaidSession(new MockPartner({ zones: { Z3: 26 }, down: true }), req);
    expect(out.status).toBe("starting");
    expect(out.retryable).toBe(true);
  });

  it("unknown zone fails", async () => {
    const out = await startPaidSession(new MockPartner({ zones: {} }), req);
    expect(out.status).toBe("failed");
  });

  it("stop gives receipt", async () => {
    let t = new Date("2027-03-01T10:00:00Z");
    const p = new MockPartner({ zones: { Z3: 26 }, now: () => t });
    const s = await p.start(req);
    t = new Date("2027-03-01T11:30:00Z");
    await p.stop(s.partnerSessionId, "stop1");
    const r = await p.receipt(s.partnerSessionId);
    expect(r.totalSek).toBe(39);
  });
});

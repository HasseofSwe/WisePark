import { nextStatus, type SessionStatus } from "../../core/src/index.ts";
import { PartnerError, type PaymentPartner, type StartRequest } from "./types.ts";

/**
 * Drives a ParkGuard session through the partner, enforcing the doc's
 * core rule: only show `active` once the partner has confirmed.
 */
export interface StartOutcome {
  status: SessionStatus;
  partnerSessionId?: string;
  /** User-facing message in Swedish. */
  message: string;
  retryable?: boolean;
}

export async function startPaidSession(partner: PaymentPartner, req: StartRequest): Promise<StartOutcome> {
  let status: SessionStatus = nextStatus("awaiting_confirmation", { type: "USER_CONFIRMED" }); // starting
  try {
    const s = await partner.start(req);
    if (s.status === "registered") {
      status = nextStatus(status, { type: "PARTNER_CONFIRMED_START" });
      return { status, partnerSessionId: s.partnerSessionId, message: "Parkeringen är registrerad." };
    }
    if (s.status === "rejected") {
      status = nextStatus(status, { type: "PARTNER_REJECTED", reason: s.rejectReason ?? "rejected" });
      return { status, message: "Parkeringen kunde inte startas. Du är inte debiterad." };
    }
    // pending: keep `starting`, caller polls getSession
    return { status, partnerSessionId: s.partnerSessionId, message: "Väntar på bekräftelse från betalningspartnern…" };
  } catch (e) {
    if (e instanceof PartnerError && e.retryable) {
      // Unknown outcome: stay in `starting`; retry with the SAME idempotency key.
      return {
        status,
        message: "Betalningstjänsten svarar inte. Parkeringen är INTE betald än.",
        retryable: true,
      };
    }
    status = nextStatus(status, { type: "PARTNER_REJECTED", reason: String(e) });
    return { status, message: "Parkeringen kunde inte startas. Du är inte debiterad." };
  }
}

/** Resolve a `starting` session by polling the partner. */
export async function resolvePending(partner: PaymentPartner, partnerSessionId: string): Promise<SessionStatus> {
  const s = await partner.getSession(partnerSessionId);
  if (s.status === "registered") return "active";
  if (s.status === "rejected") return "failed";
  return "starting";
}

/**
 * ParkGuard Payment Adapter (design doc §3).
 *
 * The app and backend only talk to this interface. Each partner
 * (Parkster, EasyPark, Epark, Mobill, ...) gets its own module that
 * translates these calls to the partner's API/SDK.
 *
 * ParkGuard never sees card data: `paymentMethodRef` is the partner's
 * tokenised reference.
 */

export interface ZoneQuote {
  partnerZoneId: string;
  available: boolean;
  pricePerHourSek: number;
  currency: "SEK";
  /** Raw tariff description from the partner, stored for audit. */
  tariffText?: string;
}

export interface StartRequest {
  /** Idempotency key: same key must never create two sessions. */
  idempotencyKey: string;
  partnerZoneId: string;
  licensePlate: string;
  partnerCustomerRef: string;
  paymentMethodRef: string;
  /** Planned end, if the partner needs it up front. */
  plannedEnd?: Date;
}

export interface PartnerSession {
  partnerSessionId: string;
  status: "pending" | "registered" | "stopped" | "rejected";
  startedAt?: Date;
  endsAt?: Date;
  costSoFarSek?: number;
  rejectReason?: string;
}

export interface Receipt {
  partnerSessionId: string;
  totalSek: number;
  vatSek: number;
  startedAt: Date;
  stoppedAt: Date;
  receiptUrl?: string;
}

export interface PartnerCapabilities {
  canExtend: boolean;
  canStop: boolean;
  supportsAutoStart: boolean;
}

export interface PaymentPartner {
  readonly id: string;
  readonly capabilities: PartnerCapabilities;
  quote(partnerZoneId: string, at: Date): Promise<ZoneQuote>;
  /** Must be idempotent on `idempotencyKey`. */
  start(req: StartRequest): Promise<PartnerSession>;
  /** Poll the authoritative state at the partner. */
  getSession(partnerSessionId: string): Promise<PartnerSession>;
  extend(partnerSessionId: string, newEnd: Date, idempotencyKey: string): Promise<PartnerSession>;
  stop(partnerSessionId: string, idempotencyKey: string): Promise<PartnerSession>;
  receipt(partnerSessionId: string): Promise<Receipt>;
}

export class PartnerError extends Error {
  constructor(
    message: string,
    public readonly code: "unavailable" | "rejected" | "not_supported" | "not_found" | "timeout",
    public readonly retryable: boolean,
  ) {
    super(message);
  }
}

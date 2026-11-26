import { PartnerError, type PartnerSession, type PaymentPartner, type Receipt, type StartRequest, type ZoneQuote } from "./types.ts";

export interface MockOptions {
  /** Prices per partner zone id. Unknown zones are unavailable. */
  zones?: Record<string, number>;
  /** Simulate partner outage. */
  down?: boolean;
  /** Sessions stay `pending` until confirmed via `confirmPending`. */
  asyncConfirmation?: boolean;
  now?: () => Date;
}

/**
 * In-memory fake partner for development, tests and demos.
 * No money moves. Behaves like a real partner where it matters:
 * idempotent start, pending → registered, outages.
 */
export class MockPartner implements PaymentPartner {
  readonly id = "mock";
  readonly capabilities = { canExtend: true, canStop: true, supportsAutoStart: false };

  private sessions = new Map<string, PartnerSession & { pricePerHourSek: number }>();
  private byIdempotencyKey = new Map<string, string>();
  private seq = 0;

  constructor(private opts: MockOptions = {}) {}

  private now(): Date {
    return this.opts.now?.() ?? new Date();
  }

  private ensureUp() {
    if (this.opts.down) throw new PartnerError("Mock partner is down", "unavailable", true);
  }

  setDown(down: boolean) {
    this.opts.down = down;
  }

  async quote(partnerZoneId: string): Promise<ZoneQuote> {
    this.ensureUp();
    const price = this.opts.zones?.[partnerZoneId];
    return {
      partnerZoneId,
      available: price !== undefined,
      pricePerHourSek: price ?? 0,
      currency: "SEK",
      tariffText: price !== undefined ? `${price} kr/tim (mock)` : undefined,
    };
  }

  async start(req: StartRequest): Promise<PartnerSession> {
    this.ensureUp();
    const existing = this.byIdempotencyKey.get(req.idempotencyKey);
    if (existing) return this.public(existing);

    const price = this.opts.zones?.[req.partnerZoneId];
    if (price === undefined) {
      throw new PartnerError(`Unknown zone ${req.partnerZoneId}`, "rejected", false);
    }
    const id = `mock_${++this.seq}`;
    this.sessions.set(id, {
      partnerSessionId: id,
      status: this.opts.asyncConfirmation ? "pending" : "registered",
      startedAt: this.now(),
      endsAt: req.plannedEnd,
      pricePerHourSek: price,
    });
    this.byIdempotencyKey.set(req.idempotencyKey, id);
    return this.public(id);
  }

  /** Test helper: partner confirms all pending sessions. */
  confirmPending() {
    for (const s of this.sessions.values()) if (s.status === "pending") s.status = "registered";
  }

  async getSession(id: string): Promise<PartnerSession> {
    this.ensureUp();
    return this.public(id);
  }

  async extend(id: string, newEnd: Date, idempotencyKey: string): Promise<PartnerSession> {
    this.ensureUp();
    const s = this.get(id);
    if (s.status !== "registered") throw new PartnerError("Session not active", "rejected", false);
    if (!this.byIdempotencyKey.has(idempotencyKey)) {
      s.endsAt = newEnd;
      this.byIdempotencyKey.set(idempotencyKey, id);
    }
    return this.public(id);
  }

  async stop(id: string, idempotencyKey: string): Promise<PartnerSession> {
    this.ensureUp();
    const s = this.get(id);
    if (!this.byIdempotencyKey.has(idempotencyKey)) {
      if (s.status !== "registered") throw new PartnerError("Session not active", "rejected", false);
      s.status = "stopped";
      s.endsAt = this.now();
      this.byIdempotencyKey.set(idempotencyKey, id);
    }
    return this.public(id);
  }

  async receipt(id: string): Promise<Receipt> {
    this.ensureUp();
    const s = this.get(id);
    if (s.status !== "stopped" || !s.startedAt || !s.endsAt) {
      throw new PartnerError("No receipt before stop", "rejected", false);
    }
    const minutes = Math.max(0, (s.endsAt.getTime() - s.startedAt.getTime()) / 60000);
    const total = Math.round(((s.pricePerHourSek * minutes) / 60) * 100) / 100;
    return {
      partnerSessionId: id,
      totalSek: total,
      vatSek: Math.round((total - total / 1.25) * 100) / 100,
      startedAt: s.startedAt,
      stoppedAt: s.endsAt,
    };
  }

  private get(id: string) {
    const s = this.sessions.get(id);
    if (!s) throw new PartnerError(`Unknown session ${id}`, "not_found", false);
    return s;
  }

  private public(id: string): PartnerSession {
    const { pricePerHourSek: _p, ...rest } = this.get(id);
    return { ...rest };
  }
}

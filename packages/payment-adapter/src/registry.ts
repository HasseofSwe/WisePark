import type { PaymentPartner } from "./types.ts";

/** Holds the configured partners. Backend picks one per zone/city. */
export class PartnerRegistry {
  private partners = new Map<string, PaymentPartner>();

  register(p: PaymentPartner) {
    this.partners.set(p.id, p);
    return this;
  }

  get(id: string): PaymentPartner {
    const p = this.partners.get(id);
    if (!p) throw new Error(`Payment partner not configured: ${id}`);
    return p;
  }

  list(): string[] {
    return [...this.partners.keys()];
  }
}

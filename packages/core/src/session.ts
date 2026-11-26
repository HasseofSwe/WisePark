/**
 * Parking session lifecycle (design doc §4).
 *
 * Core rule: a request sent to a partner is NOT a registered parking.
 * A session only becomes `active` after the partner confirms it.
 */
export const SESSION_STATUSES = [
  "detected",
  "awaiting_confirmation",
  "starting",
  "active",
  "extending",
  "stopping",
  "completed",
  "failed",
] as const;

export type SessionStatus = (typeof SESSION_STATUSES)[number];

export type SessionEvent =
  | { type: "ZONE_RESOLVED" }
  | { type: "USER_CONFIRMED" }
  | { type: "USER_DISMISSED" }
  | { type: "PARTNER_CONFIRMED_START" }
  | { type: "PARTNER_REJECTED"; reason: string }
  | { type: "EXTEND_REQUESTED" }
  | { type: "PARTNER_CONFIRMED_EXTEND" }
  | { type: "STOP_REQUESTED" }
  | { type: "PARTNER_CONFIRMED_STOP" }
  /** Session without payment (free zone / rules-only tracking). */
  | { type: "TRACK_WITHOUT_PAYMENT" }
  | { type: "TRACKING_ENDED" };

const TRANSITIONS: Record<SessionStatus, Partial<Record<SessionEvent["type"], SessionStatus>>> = {
  detected: { ZONE_RESOLVED: "awaiting_confirmation", USER_DISMISSED: "completed" },
  awaiting_confirmation: {
    USER_CONFIRMED: "starting",
    USER_DISMISSED: "completed",
    TRACK_WITHOUT_PAYMENT: "active",
  },
  starting: { PARTNER_CONFIRMED_START: "active", PARTNER_REJECTED: "failed" },
  active: {
    EXTEND_REQUESTED: "extending",
    STOP_REQUESTED: "stopping",
    TRACKING_ENDED: "completed",
  },
  // A failed extension leaves the original (still valid) session active.
  extending: { PARTNER_CONFIRMED_EXTEND: "active", PARTNER_REJECTED: "active" },
  // A failed stop: partner still considers the session running.
  stopping: { PARTNER_CONFIRMED_STOP: "completed", PARTNER_REJECTED: "active" },
  completed: {},
  failed: {},
};

export class InvalidTransitionError extends Error {
  constructor(public from: SessionStatus, public event: SessionEvent["type"]) {
    super(`Invalid session transition: ${from} --${event}-->`);
  }
}

export function nextStatus(from: SessionStatus, event: SessionEvent): SessionStatus {
  const to = TRANSITIONS[from][event.type];
  if (!to) throw new InvalidTransitionError(from, event.type);
  return to;
}

export function canTransition(from: SessionStatus, event: SessionEvent["type"]): boolean {
  return TRANSITIONS[from][event] !== undefined;
}

/** Statuses where the UI may claim the parking is paid/registered. */
export function isConfirmedByPartner(status: SessionStatus): boolean {
  return status === "active" || status === "extending" || status === "stopping";
}

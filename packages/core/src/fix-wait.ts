/**
 * Waiting for a good GPS position before "Jag har parkerat" looks up rules.
 *
 * The first position a phone gives is often a cached or cell-tower guess
 * (±100 m or old). Looking up rules on it gives the wrong street, or none at
 * all ("no data here"). So we watch the GPS and take the first fix that is
 * fresh and accurate, or the best one we got when time runs out.
 */
export interface GpsFix {
  lat: number;
  lng: number;
  /** Metres, 68 % radius as the phone reports it. */
  accuracy: number;
  /** When the phone measured it (ms). */
  timestamp: number;
}

export interface FixWaitOptions {
  /** Good enough to stop at once (m). */
  goodM?: number;
  /** Good enough after waiting okAfterMs (m). */
  okM?: number;
  okAfterMs?: number;
  /** Give up waiting and use the best fix (ms). */
  maxMs?: number;
  /** Fixes measured longer than this before the start are stale (ms). */
  staleMs?: number;
}

/** Rules lookups need the car within a street's width: beyond this the answer can't be trusted. */
export const WEAK_GPS_M = 30;

export class FixWait {
  private bestFresh: GpsFix | null = null;
  private bestStale: GpsFix | null = null;
  readonly o: Required<FixWaitOptions>;

  constructor(readonly startMs: number, o: FixWaitOptions = {}) {
    this.o = { goodM: 15, okM: 25, okAfterMs: 5000, maxMs: 15000, staleMs: 3000, ...o };
  }

  /** Offer a new fix. Returns true when we have one good enough to use. */
  offer(f: GpsFix, nowMs: number): boolean {
    const fresh = f.timestamp >= this.startMs - this.o.staleMs;
    if (fresh) {
      if (!this.bestFresh || f.accuracy <= this.bestFresh.accuracy) this.bestFresh = f;
    } else if (!this.bestStale || f.accuracy <= this.bestStale.accuracy) this.bestStale = f;
    return this.done(nowMs);
  }

  /** True when the wait is over (good fix, or time is up). */
  done(nowMs: number): boolean {
    const b = this.bestFresh;
    const waited = nowMs - this.startMs;
    if (b && b.accuracy <= this.o.goodM) return true;
    if (b && b.accuracy <= this.o.okM && waited >= this.o.okAfterMs) return true;
    return waited >= this.o.maxMs;
  }

  /** The fix to use: the most accurate fresh one, else the best old one. */
  best(): GpsFix | null {
    return this.bestFresh ?? this.bestStale;
  }
}

/** The fix is too rough to say which street the car is on. */
export function weakFix(accuracy: number): boolean {
  return !(accuracy <= WEAK_GPS_M);
}

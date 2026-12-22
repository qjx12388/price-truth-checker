interface WindowEntry {
  count: number;
  resetAtSec: number;
}

/**
 * Ephemeral in-memory rate limiter.
 * Keys are short-lived rotating SHA-256 tokens; raw IPs are NEVER stored or persisted.
 */
export class EphemeralRateLimiter {
  private readonly buckets = new Map<string, WindowEntry>();
  private readonly maxEntries: number;
  private ephemeralSalt: string;
  private saltWindow: number;

  constructor(maxEntries = 10_000) {
    this.maxEntries = maxEntries;
    this.ephemeralSalt = crypto.randomUUID();
    this.saltWindow = 0;
  }

  private rotateIfNeeded(nowSec: number): void {
    const windowId = Math.floor(nowSec / 3600);
    if (windowId !== this.saltWindow) {
      this.saltWindow = windowId;
      this.ephemeralSalt = crypto.randomUUID();
      // Purge expired entries on hourly rotation
      for (const [k, v] of this.buckets.entries()) {
        if (v.resetAtSec <= nowSec) {
          this.buckets.delete(k);
        }
      }
    }
  }

  async deriveEphemeralKey(
    request: Request,
    scope: 'read' | 'write' | 'health',
    nowSec: number,
    customSalt?: string,
  ): Promise<string> {
    this.rotateIfNeeded(nowSec);
    // Only use edge-supplied transient identifier for rate limiting; never stored or echoed
    const transient =
      request.headers.get('CF-Connecting-IP') ??
      request.headers.get('X-Rate-Token') ??
      'anon';
    const salt = customSalt ?? this.ephemeralSalt;
    const raw = new TextEncoder().encode(
      `${scope}|${this.saltWindow}|${salt}|${transient}`,
    );
    const digest = await crypto.subtle.digest('SHA-256', raw);
    const bytes = new Uint8Array(digest).slice(0, 12);
    let hex = '';
    for (const b of bytes) {
      hex += b.toString(16).padStart(2, '0');
    }
    return `${scope}:${hex}`;
  }

  check(
    key: string,
    limit: number,
    windowSec: number,
    nowSec: number,
  ): { allowed: boolean; retryAfterSec: number } {
    if (this.buckets.size > this.maxEntries) {
      for (const [k, v] of this.buckets.entries()) {
        if (v.resetAtSec <= nowSec) this.buckets.delete(k);
      }
    }
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAtSec <= nowSec) {
      this.buckets.set(key, { count: 1, resetAtSec: nowSec + windowSec });
      return { allowed: true, retryAfterSec: 0 };
    }
    if (existing.count >= limit) {
      return { allowed: false, retryAfterSec: Math.max(1, existing.resetAtSec - nowSec) };
    }
    existing.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  }

  reset(): void {
    this.buckets.clear();
  }
}

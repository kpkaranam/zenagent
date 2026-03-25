/**
 * Rate limit store interface.
 * Both Redis-backed and in-memory implementations share this contract.
 */
export interface RateLimitResult {
  /** Current request count within the window */
  count: number;
  /** Unix timestamp (ms) at which the window resets */
  resetAt: number;
}

export interface IRateLimitStore {
  /**
   * Increment the request counter for a key.
   * Creates the entry with a TTL equal to `window` seconds if it does not exist.
   */
  increment(key: string, window: number): Promise<RateLimitResult>;

  /**
   * Convenience helper — returns true when the key has exceeded `limit` within `window`.
   */
  isExceeded(key: string, limit: number, window: number): Promise<boolean>;
}

// ---------------------------------------------------------------------------
// In-Memory Store (for MVP / unit tests — single-process only)
// ---------------------------------------------------------------------------

interface MemoryEntry {
  count: number;
  resetAt: number;
}

/**
 * In-process sliding-window rate limit store backed by a plain Map.
 * Safe for single-process deployments and unit tests.
 * Use RedisRateLimitStore for multi-instance / production deployments.
 */
export class InMemoryRateLimitStore implements IRateLimitStore {
  private readonly store = new Map<string, MemoryEntry>();

  async increment(key: string, window: number): Promise<RateLimitResult> {
    const now = Date.now();
    const existing = this.store.get(key);

    if (!existing || now >= existing.resetAt) {
      // Start a new window
      const entry: MemoryEntry = {
        count: 1,
        resetAt: now + window * 1000,
      };
      this.store.set(key, entry);
      return { count: 1, resetAt: entry.resetAt };
    }

    existing.count += 1;
    return { count: existing.count, resetAt: existing.resetAt };
  }

  async isExceeded(key: string, limit: number, window: number): Promise<boolean> {
    const result = await this.increment(key, window);
    // We already incremented — if count > limit the request should be rejected.
    // Re-decrement so the caller can rely on the count being accurate.
    if (result.count > limit) {
      const entry = this.store.get(key);
      if (entry) entry.count -= 1;
      return true;
    }
    return false;
  }
}

// ---------------------------------------------------------------------------
// Redis Store (production — requires `redis` package at runtime)
// ---------------------------------------------------------------------------

/**
 * Redis-backed sliding-window rate limit store.
 *
 * Uses atomic INCR + EXPIRE so it is safe under concurrent requests and
 * works correctly across multiple API instances.
 *
 * The `redis` package is a peer dependency — import it only at runtime so
 * the rest of the module can be loaded without Redis in test environments.
 */
export class RedisRateLimitStore implements IRateLimitStore {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private client: any | null = null;
  private readonly redisUrl: string;

  constructor(redisUrl: string) {
    this.redisUrl = redisUrl;
  }

  /**
   * Lazily initialise the Redis client on first use.
   */
  private async getClient(): Promise<unknown> {
    if (this.client) return this.client;

    // Dynamic import keeps `redis` as an optional peer dependency.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createClient } = await import('redis' as string);
    this.client = createClient({ url: this.redisUrl });
    await this.client.connect();
    return this.client;
  }

  async increment(key: string, window: number): Promise<RateLimitResult> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client = (await this.getClient()) as any;

    // Atomic INCR — returns the new value
    const count: number = await client.incr(key);

    // Set TTL only on the first increment so we don't keep extending the window
    if (count === 1) {
      await client.expire(key, window);
    }

    // Retrieve the remaining TTL to compute the reset timestamp
    const ttl: number = await client.ttl(key);
    const resetAt = Date.now() + ttl * 1000;

    return { count, resetAt };
  }

  async isExceeded(key: string, limit: number, window: number): Promise<boolean> {
    const result = await this.increment(key, window);
    if (result.count > limit) {
      // Decrement so that the stored count stays accurate
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const client = (await this.getClient()) as any;
      await client.decr(key);
      return true;
    }
    return false;
  }
}

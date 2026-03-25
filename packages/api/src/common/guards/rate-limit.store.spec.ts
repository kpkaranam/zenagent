import { describe, it, expect, beforeEach, vi } from 'vitest';
import { InMemoryRateLimitStore } from './rate-limit.store.js';

describe('InMemoryRateLimitStore', () => {
  let store: InMemoryRateLimitStore;

  beforeEach(() => {
    store = new InMemoryRateLimitStore();
  });

  it('starts a fresh window with count 1 on first increment', async () => {
    const result = await store.increment('key1', 60);
    expect(result.count).toBe(1);
    expect(result.resetAt).toBeGreaterThan(Date.now());
  });

  it('increments count across successive calls within the same window', async () => {
    await store.increment('key2', 60);
    await store.increment('key2', 60);
    const result = await store.increment('key2', 60);
    expect(result.count).toBe(3);
  });

  it('resets the counter after the window has expired', async () => {
    // Use a 0-second window so it expires immediately
    await store.increment('key3', 0);
    // Wait a tick so Date.now() moves past the resetAt
    await new Promise((r) => setTimeout(r, 10));
    const result = await store.increment('key3', 60);
    expect(result.count).toBe(1);
  });

  it('isExceeded returns false when below limit', async () => {
    const exceeded = await store.isExceeded('key4', 5, 60);
    expect(exceeded).toBe(false);
  });

  it('isExceeded returns true after limit is surpassed', async () => {
    // Fill up to the limit first
    for (let i = 0; i < 3; i++) {
      await store.increment('key5', 60);
    }
    // 4th call should exceed a limit of 3
    const exceeded = await store.isExceeded('key5', 3, 60);
    expect(exceeded).toBe(true);
  });

  it('isExceeded does not permanently increment the counter when exceeded', async () => {
    await store.increment('key6', 60);
    await store.increment('key6', 60);

    // Exceed
    await store.isExceeded('key6', 2, 60);

    // Count should be back at 2 (the decrement should have restored it)
    const result = await store.increment('key6', 60);
    expect(result.count).toBe(3);
  });

  it('tracks different keys independently', async () => {
    await store.increment('alpha', 60);
    await store.increment('alpha', 60);
    const r1 = await store.increment('alpha', 60);
    const r2 = await store.increment('beta', 60);

    expect(r1.count).toBe(3);
    expect(r2.count).toBe(1);
  });

  it('provides a resetAt timestamp in the future', async () => {
    const before = Date.now();
    const { resetAt } = await store.increment('key7', 60);
    expect(resetAt).toBeGreaterThanOrEqual(before + 59_000);
    expect(resetAt).toBeLessThanOrEqual(before + 61_000);
  });
});

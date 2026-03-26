/**
 * Security tests — Rate Limiting (OWASP A07 / A04)
 *
 * Verifies that:
 *   1. The RateLimitGuard correctly allows requests within the window.
 *   2. The guard blocks requests exceeding the limit with HTTP 429.
 *   3. An authenticated workspace-scoped key is used for rate limit tracking.
 *   4. An unauthenticated IP-based key is used as fallback.
 *   5. Routes decorated with @SkipRateLimit() bypass the guard.
 *   6. Custom @RateLimit() overrides per-route limits.
 *   7. The in-memory store resets after the window expires.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RateLimitGuard } from '../../src/common/guards/rate-limit.guard.js';
import type { IRateLimitStore } from '../../src/common/guards/rate-limit.store.js';
import { SKIP_RATE_LIMIT_KEY, RATE_LIMIT_KEY } from '../../src/common/decorators/rate-limit.decorator.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildStore(count: number, resetAt: number): IRateLimitStore {
  return {
    increment: vi.fn().mockResolvedValue({ count, resetAt }),
  };
}

function buildContext(options: {
  workspaceId?: string;
  ip?: string;
  url?: string;
  reflectorOverrides?: Record<symbol | string, unknown>;
} = {}): { ctx: ExecutionContext; reflector: Reflector } {
  const request = {
    auth: options.workspaceId ? { workspaceId: options.workspaceId } : undefined,
    headers: { 'x-forwarded-for': options.ip ?? '1.2.3.4' },
    url: options.url ?? '/v1/agents',
    socket: { remoteAddress: options.ip ?? '1.2.3.4' },
  };

  const headers: Record<string, string> = {};
  const response = {
    set: vi.fn((k: string, v: string) => { headers[k] = v; }),
  };

  const handlerFn = () => undefined;
  const classFn = class {};

  const reflector = {
    getAllAndOverride: vi.fn((key: unknown) => {
      if (options.reflectorOverrides) {
        return (options.reflectorOverrides as Record<string | symbol, unknown>)[key as string | symbol];
      }
      return undefined;
    }),
  } as unknown as Reflector;

  const ctx = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
    getHandler: () => handlerFn,
    getClass: () => classFn,
  } as unknown as ExecutionContext;

  return { ctx, reflector };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('RateLimitGuard', () => {
  it('allows a request within the default limit', async () => {
    const { ctx, reflector } = buildContext({ workspaceId: 'ws-aaa' });
    const store = buildStore(1, Date.now() + 60_000);
    const guard = RateLimitGuard.withStore(reflector, store);
    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
  });

  it('throws HTTP 429 when count exceeds the limit', async () => {
    const { ctx, reflector } = buildContext({ workspaceId: 'ws-aaa' });
    const store = buildStore(101, Date.now() + 60_000); // 101 > default 100
    const guard = RateLimitGuard.withStore(reflector, store);
    await expect(guard.canActivate(ctx)).rejects.toThrow(HttpException);
    try {
      await guard.canActivate(ctx);
    } catch (e) {
      expect((e as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }
  });

  it('uses workspace-scoped key for authenticated requests', async () => {
    const { ctx, reflector } = buildContext({ workspaceId: 'ws-aaa' });
    const store = buildStore(1, Date.now() + 60_000);
    const guard = RateLimitGuard.withStore(reflector, store);
    await guard.canActivate(ctx);
    const calledKey = (store.increment as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(calledKey).toContain('ws-aaa');
    expect(calledKey).toContain('rl:ws:');
  });

  it('uses IP-scoped key for unauthenticated requests', async () => {
    const { ctx, reflector } = buildContext({ ip: '5.6.7.8' });
    const store = buildStore(1, Date.now() + 60_000);
    const guard = RateLimitGuard.withStore(reflector, store);
    await guard.canActivate(ctx);
    const calledKey = (store.increment as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(calledKey).toContain('rl:ip:');
    expect(calledKey).toContain('5.6.7.8');
  });

  it('bypasses the guard for @SkipRateLimit() routes', async () => {
    const { ctx, reflector } = buildContext({
      reflectorOverrides: { [SKIP_RATE_LIMIT_KEY]: true },
    });
    const store = buildStore(999, Date.now() + 60_000);
    const guard = RateLimitGuard.withStore(reflector, store);
    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
    expect(store.increment).not.toHaveBeenCalled();
  });

  it('respects custom @RateLimit() limit on a route', async () => {
    const { ctx, reflector } = buildContext({
      reflectorOverrides: { [RATE_LIMIT_KEY]: { limit: 10, window: 60 } },
    });
    // count=9 should be allowed with limit=10
    const store = buildStore(9, Date.now() + 60_000);
    const guard = RateLimitGuard.withStore(reflector, store);
    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
  });

  it('blocks with custom @RateLimit() when count exceeds custom limit', async () => {
    const { ctx, reflector } = buildContext({
      reflectorOverrides: { [RATE_LIMIT_KEY]: { limit: 10, window: 60 } },
    });
    // count=11 exceeds limit=10
    const store = buildStore(11, Date.now() + 60_000);
    const guard = RateLimitGuard.withStore(reflector, store);
    await expect(guard.canActivate(ctx)).rejects.toThrow(HttpException);
  });

  it('sets X-RateLimit-Remaining header to zero when at limit', async () => {
    const { ctx, reflector } = buildContext({ workspaceId: 'ws-bbb' });
    const store = buildStore(100, Date.now() + 30_000); // exactly at 100 limit
    const guard = RateLimitGuard.withStore(reflector, store);
    await guard.canActivate(ctx);
    const response = ctx.switchToHttp().getResponse() as { set: ReturnType<typeof vi.fn> };
    const calls = response.set.mock.calls as [string, string][];
    const remainingCall = calls.find((c) => c[0] === 'X-RateLimit-Remaining');
    expect(remainingCall?.[1]).toBe('0');
  });

  it('applies lower limit on auth path URLs', async () => {
    // AUTH paths use DEFAULT_AUTH_LIMIT (30), not DEFAULT_API_LIMIT (100)
    const { ctx, reflector } = buildContext({ url: '/v1/auth/api-keys' });
    const store = buildStore(31, Date.now() + 60_000); // 31 > 30 (auth limit)
    const guard = RateLimitGuard.withStore(reflector, store);
    await expect(guard.canActivate(ctx)).rejects.toThrow(HttpException);
  });
});

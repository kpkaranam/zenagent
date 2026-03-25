import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HttpException, HttpStatus } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RateLimitGuard } from './rate-limit.guard.js';
import { InMemoryRateLimitStore } from './rate-limit.store.js';
import { RATE_LIMIT_KEY, SKIP_RATE_LIMIT_KEY } from '../decorators/rate-limit.decorator.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Collected headers written via response.set() during a test. */
type HeaderMap = Record<string, string>;

function buildContext(options: {
  url?: string;
  ip?: string;
  workspaceId?: string;
  rateLimitMeta?: { limit: number; window: number } | null;
  skipMeta?: boolean;
  headers?: Record<string, string>;
}): { ctx: ExecutionContext; responseHeaders: HeaderMap } {
  const responseHeaders: HeaderMap = {};

  const request: Record<string, unknown> = {
    url: options.url ?? '/v1/agents',
    headers: options.headers ?? {},
    socket: { remoteAddress: options.ip ?? '127.0.0.1' },
  };

  if (options.workspaceId) {
    request['auth'] = { workspaceId: options.workspaceId };
  }

  const ctx = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({
        set: (name: string, value: string) => {
          responseHeaders[name] = value;
        },
      }),
    }),
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
  } as unknown as ExecutionContext;

  // Mock reflector via the guard's internal reflector — we inject a real
  // Reflector and then spy on getAllAndOverride.
  (ctx as unknown as { _rateLimitMeta: unknown })._rateLimitMeta = options.rateLimitMeta;
  (ctx as unknown as { _skipMeta: unknown })._skipMeta = options.skipMeta;

  return { ctx, responseHeaders };
}

function buildGuard(overrideLimit?: number): {
  guard: RateLimitGuard;
  store: InMemoryRateLimitStore;
  reflector: Reflector;
} {
  const store = new InMemoryRateLimitStore();
  const reflector = new Reflector();
  const guard = RateLimitGuard.withStore(reflector, store);

  // Intercept reflector calls so we can inject per-test metadata
  vi.spyOn(reflector, 'getAllAndOverride').mockImplementation((key: string | symbol) => {
    if (key === SKIP_RATE_LIMIT_KEY) return false;
    if (key === RATE_LIMIT_KEY && overrideLimit !== undefined) {
      return { limit: overrideLimit, window: 60 };
    }
    return undefined;
  });

  return { guard, store, reflector };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('RateLimitGuard', () => {
  describe('SkipRateLimit', () => {
    it('allows requests when @SkipRateLimit() is set', async () => {
      const store = new InMemoryRateLimitStore();
      const reflector = new Reflector();
      const guard = RateLimitGuard.withStore(reflector, store);

      vi.spyOn(reflector, 'getAllAndOverride').mockImplementation((key: string | symbol) => {
        if (key === SKIP_RATE_LIMIT_KEY) return true;
        return undefined;
      });

      const { ctx } = buildContext({});
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
    });
  });

  describe('Within limit', () => {
    it('allows requests that are within the default limit', async () => {
      const { guard } = buildGuard();
      const { ctx } = buildContext({ ip: '1.2.3.4' });
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
    });

    it('sets correct rate limit headers on allowed requests', async () => {
      const { guard } = buildGuard(5);
      const { ctx, responseHeaders } = buildContext({ ip: '5.6.7.8' });
      await guard.canActivate(ctx);

      expect(responseHeaders['X-RateLimit-Limit']).toBe('5');
      expect(responseHeaders['X-RateLimit-Remaining']).toBe('4');
      expect(responseHeaders['X-RateLimit-Reset']).toBeDefined();
    });

    it('decrements remaining header on each successive request', async () => {
      const { guard } = buildGuard(10);
      const { ctx: ctx1, responseHeaders: h1 } = buildContext({ ip: '10.0.0.1' });
      const { ctx: ctx2, responseHeaders: h2 } = buildContext({ ip: '10.0.0.1' });

      await guard.canActivate(ctx1);
      await guard.canActivate(ctx2);

      expect(Number(h1['X-RateLimit-Remaining'])).toBeGreaterThan(
        Number(h2['X-RateLimit-Remaining']),
      );
    });
  });

  describe('Exceeding limit', () => {
    it('throws HTTP 429 after the limit is exceeded', async () => {
      const { guard } = buildGuard(2);
      const ip = '20.0.0.1';

      // First two allowed
      await guard.canActivate(buildContext({ ip }).ctx);
      await guard.canActivate(buildContext({ ip }).ctx);

      // Third should be blocked
      await expect(guard.canActivate(buildContext({ ip }).ctx)).rejects.toThrow(HttpException);
    });

    it('returns status 429 in the thrown exception', async () => {
      const { guard } = buildGuard(1);
      const ip = '30.0.0.2';

      await guard.canActivate(buildContext({ ip }).ctx);

      try {
        await guard.canActivate(buildContext({ ip }).ctx);
        expect.fail('Expected an exception');
      } catch (err) {
        expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      }
    });

    it('includes Retry-After header when limit is exceeded', async () => {
      const { guard } = buildGuard(1);
      const ip = '40.0.0.3';

      await guard.canActivate(buildContext({ ip }).ctx);

      const { ctx, responseHeaders } = buildContext({ ip });
      try {
        await guard.canActivate(ctx);
      } catch {
        // expected
      }

      expect(responseHeaders['Retry-After']).toBeDefined();
      expect(Number(responseHeaders['Retry-After'])).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Custom limit via decorator', () => {
    it('respects @RateLimit({ limit, window }) on a route', async () => {
      const { guard } = buildGuard(3); // custom limit of 3

      const ip = '50.0.0.1';
      for (let i = 0; i < 3; i++) {
        await expect(guard.canActivate(buildContext({ ip }).ctx)).resolves.toBe(true);
      }
      // 4th request should be blocked
      await expect(guard.canActivate(buildContext({ ip }).ctx)).rejects.toThrow(HttpException);
    });
  });

  describe('Key isolation — workspace vs IP', () => {
    it('isolates rate limits by workspace ID for authenticated requests', async () => {
      const { guard } = buildGuard(1);

      // workspace A uses up its quota
      await guard.canActivate(buildContext({ workspaceId: 'ws_a' }).ctx);
      await expect(
        guard.canActivate(buildContext({ workspaceId: 'ws_a' }).ctx),
      ).rejects.toThrow(HttpException);

      // workspace B is unaffected
      await expect(
        guard.canActivate(buildContext({ workspaceId: 'ws_b' }).ctx),
      ).resolves.toBe(true);
    });

    it('isolates rate limits by IP for unauthenticated requests', async () => {
      const { guard } = buildGuard(1);

      await guard.canActivate(buildContext({ ip: '1.1.1.1' }).ctx);
      await expect(
        guard.canActivate(buildContext({ ip: '1.1.1.1' }).ctx),
      ).rejects.toThrow(HttpException);

      // Different IP is still allowed
      await expect(
        guard.canActivate(buildContext({ ip: '2.2.2.2' }).ctx),
      ).resolves.toBe(true);
    });
  });

  describe('InMemoryRateLimitStore integration', () => {
    it('in-memory store correctly counts and resets', async () => {
      const store = new InMemoryRateLimitStore();

      const r1 = await store.increment('testKey', 60);
      const r2 = await store.increment('testKey', 60);

      expect(r1.count).toBe(1);
      expect(r2.count).toBe(2);
    });
  });
});

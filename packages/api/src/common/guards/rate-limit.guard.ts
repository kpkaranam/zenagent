import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  IRateLimitStore,
  InMemoryRateLimitStore,
  RedisRateLimitStore,
} from './rate-limit.store.js';
import { RATE_LIMIT_KEY, SKIP_RATE_LIMIT_KEY } from '../decorators/rate-limit.decorator.js';

/** Default limits */
const DEFAULT_API_LIMIT = 100;  // requests per minute for normal API routes
const DEFAULT_AUTH_LIMIT = 30;  // requests per minute for auth routes
const DEFAULT_WINDOW_SECONDS = 60;

/** Patterns that match auth-related paths */
const AUTH_PATH_PATTERN = /\/auth\//i;

/**
 * Global rate limiting guard.
 *
 * - Authenticated requests are keyed by workspace ID (from request.auth).
 * - Unauthenticated requests are keyed by the client IP address.
 * - Per-route limits can be overridden with @RateLimit({ limit, window }).
 * - Routes can opt-out entirely with @SkipRateLimit().
 *
 * Response headers set on every request:
 *   X-RateLimit-Limit     — the configured limit for this window
 *   X-RateLimit-Remaining — requests remaining before throttling
 *   X-RateLimit-Reset     — Unix timestamp (seconds) when the window resets
 *
 * When exceeded:
 *   HTTP 429 with Retry-After header (seconds until reset)
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly store: IRateLimitStore;

  constructor(private readonly reflector: Reflector) {
    const redisUrl = process.env['REDIS_URL'];
    this.store = redisUrl
      ? new RedisRateLimitStore(redisUrl)
      : new InMemoryRateLimitStore();
  }

  /**
   * Allow injection of a custom store (useful in tests).
   */
  static withStore(reflector: Reflector, store: IRateLimitStore): RateLimitGuard {
    const guard = new RateLimitGuard(reflector);
    (guard as unknown as { store: IRateLimitStore }).store = store;
    return guard;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Check @SkipRateLimit()
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) return true;

    const request = context.switchToHttp().getRequest<Record<string, unknown>>();
    const response = context.switchToHttp().getResponse<Record<string, unknown>>();

    // Resolve custom limit metadata from @RateLimit()
    const customLimit = this.reflector.getAllAndOverride<{ limit: number; window: number }>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );

    const window = customLimit?.window ?? DEFAULT_WINDOW_SECONDS;
    const limit = customLimit?.limit ?? this.defaultLimit(request);

    const key = this.buildKey(request, context);
    const { count, resetAt } = await this.store.increment(key, window);
    const resetAtSeconds = Math.ceil(resetAt / 1000);
    const remaining = Math.max(0, limit - count);

    // Set informational headers on every request
    this.setHeaders(response, limit, remaining, resetAtSeconds);

    if (count > limit) {
      const retryAfter = Math.max(0, Math.ceil((resetAt - Date.now()) / 1000));
      this.setRetryAfter(response, retryAfter);
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Too many requests. Please retry after the rate limit window resets.',
          retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Build a unique rate limit key for the request.
   * Authenticated: keyed by workspaceId.
   * Unauthenticated: keyed by IP address.
   */
  private buildKey(request: Record<string, unknown>, context: ExecutionContext): string {
    const auth = request['auth'] as Record<string, string> | undefined;
    const workspaceId = auth?.['workspaceId'];

    if (workspaceId) {
      return `rl:ws:${workspaceId}:${context.getClass().name}:${context.getHandler().name}`;
    }

    const ip = this.extractIp(request);
    return `rl:ip:${ip}:${context.getClass().name}:${context.getHandler().name}`;
  }

  /** Choose between auth limit and default API limit based on the path. */
  private defaultLimit(request: Record<string, unknown>): number {
    const url = (request['url'] as string | undefined) ?? '';
    return AUTH_PATH_PATTERN.test(url) ? DEFAULT_AUTH_LIMIT : DEFAULT_API_LIMIT;
  }

  /** Extract client IP from standard headers (handles proxies) or socket. */
  private extractIp(request: Record<string, unknown>): string {
    const headers = request['headers'] as Record<string, string | undefined> | undefined;
    const forwarded = headers?.['x-forwarded-for'];
    if (forwarded) return forwarded.split(',')[0].trim();

    const realIp = headers?.['x-real-ip'];
    if (realIp) return realIp.trim();

    const socket = request['socket'] as { remoteAddress?: string } | undefined;
    return socket?.remoteAddress ?? 'unknown';
  }

  // NestJS / Fastify response object typing is loose; we use duck typing here.
  private setHeaders(
    response: Record<string, unknown>,
    limit: number,
    remaining: number,
    resetAtSeconds: number,
  ): void {
    const set = response['set'] as ((name: string, value: string) => void) | undefined;
    const setHeader =
      response['setHeader'] as ((name: string, value: string) => void) | undefined;
    const fn = set?.bind(response) ?? setHeader?.bind(response);
    if (!fn) return;
    fn('X-RateLimit-Limit', String(limit));
    fn('X-RateLimit-Remaining', String(remaining));
    fn('X-RateLimit-Reset', String(resetAtSeconds));
  }

  private setRetryAfter(response: Record<string, unknown>, retryAfter: number): void {
    const set = response['set'] as ((name: string, value: string) => void) | undefined;
    const setHeader =
      response['setHeader'] as ((name: string, value: string) => void) | undefined;
    const fn = set?.bind(response) ?? setHeader?.bind(response);
    if (!fn) return;
    fn('Retry-After', String(retryAfter));
  }
}

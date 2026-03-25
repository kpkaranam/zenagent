import { SetMetadata } from '@nestjs/common';

export const RATE_LIMIT_KEY = 'rateLimit';
export const SKIP_RATE_LIMIT_KEY = 'skipRateLimit';

/**
 * Apply a custom rate limit to a route or controller.
 *
 * @param options.limit   Maximum number of requests allowed within the window.
 * @param options.window  Window duration in seconds.
 *
 * Usage:
 *   @RateLimit({ limit: 10, window: 60 })
 *   @Post('login')
 *   login() { ... }
 */
export const RateLimit = (options: { limit: number; window: number }) =>
  SetMetadata(RATE_LIMIT_KEY, options);

/**
 * Skip rate limiting entirely for a route or controller (e.g. health checks).
 *
 * Usage:
 *   @SkipRateLimit()
 *   @Get('health')
 *   check() { ... }
 */
export const SkipRateLimit = () => SetMetadata(SKIP_RATE_LIMIT_KEY, true);

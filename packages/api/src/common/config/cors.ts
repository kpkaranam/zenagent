/**
 * CORS configuration for the ZenAgent API.
 *
 * OWASP A05 — Security Misconfiguration:
 * Using `app.enableCors()` without options applies a wildcard origin ('*'),
 * which would allow any website to make credentialed cross-origin requests.
 * This module enforces a strict origin allowlist in production while remaining
 * permissive in development.
 *
 * Usage in main.ts:
 *   import { buildCorsOptions } from './common/config/cors.js';
 *   app.enableCors(buildCorsOptions(env.NODE_ENV, env.FRONTEND_URL));
 */

export interface CorsOptions {
  origin: string | string[] | boolean | ((origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => void);
  methods: string[];
  allowedHeaders: string[];
  exposedHeaders: string[];
  credentials: boolean;
  maxAge: number;
}

/**
 * Build a Fastify-compatible CORS options object.
 *
 * @param nodeEnv      - The current NODE_ENV value.
 * @param frontendUrl  - The allowlisted production frontend origin (e.g. https://app.zenagent.dev).
 * @param extraOrigins - Additional origins to permit (e.g. staging, preview URLs).
 */
export function buildCorsOptions(
  nodeEnv: string,
  frontendUrl: string,
  extraOrigins: string[] = [],
): CorsOptions {
  const isDevelopment = nodeEnv === 'development' || nodeEnv === 'test';

  // In development accept any origin so engineers can run the frontend on any
  // local port.  In all other environments use a strict allowlist.
  const allowedOrigins = isDevelopment
    ? true  // reflect the request origin — convenient for local dev
    : buildAllowlist(frontendUrl, extraOrigins);

  return {
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'x-api-key',
      'x-request-id',
      'Accept',
      'Origin',
    ],
    exposedHeaders: [
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
      'X-Response-Time',
      'Retry-After',
    ],
    credentials: true,
    maxAge: 86400, // 24 hours — cache preflight results
  };
}

/**
 * Simplified CORS config getter matching the canonical task-level API.
 *
 * In production the origin is locked to https://app.zenagent.dev.
 * In all other environments any origin is reflected (development / test convenience).
 *
 * @param env - The current NODE_ENV value.
 */
export function getCorsConfig(env: string): { origin: string[] | boolean; credentials: boolean } {
  if (env === 'production') {
    return { origin: ['https://app.zenagent.dev'], credentials: true };
  }
  return { origin: true, credentials: true };
}

/**
 * Build the strict origin allowlist for production/staging.
 * Returns a callback-style origin handler that validates each request origin
 * against the list and rejects unlisted origins with a CORS error.
 */
function buildAllowlist(
  frontendUrl: string,
  extraOrigins: string[],
): (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => void {
  const allowedSet = new Set<string>(
    [frontendUrl, ...extraOrigins]
      .filter(Boolean)
      .map((o) => o.replace(/\/$/, '')), // normalise trailing slashes
  );

  return (origin, callback) => {
    // Allow server-to-server requests (no Origin header) — e.g. cURL, Postman.
    if (!origin) {
      callback(null, true);
      return;
    }

    if (allowedSet.has(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`CORS: Origin "${origin}" is not allowed`), false);
    }
  };
}

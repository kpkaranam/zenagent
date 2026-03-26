/**
 * Security tests — Security Headers (OWASP A05)
 *
 * Verifies that SecurityHeadersInterceptor sets the expected security headers
 * on HTTP responses and that the CORS configuration enforces an origin
 * allowlist in production.
 */

import { describe, it, expect, vi } from 'vitest';
import { ExecutionContext } from '@nestjs/common';
import { of } from 'rxjs';
import {
  SecurityHeadersInterceptor,
  SECURITY_HEADERS,
} from '../../src/common/interceptors/security-headers.interceptor.js';
import { buildCorsOptions } from '../../src/common/config/cors.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildInterceptorContext(setFn?: (...args: unknown[]) => void): {
  ctx: ExecutionContext;
  headers: Record<string, string>;
} {
  const headers: Record<string, string> = {};
  const response = {
    set: setFn ?? vi.fn((k: string, v: string) => { headers[k] = v; }),
  };

  const ctx = {
    switchToHttp: () => ({
      getRequest: () => ({}),
      getResponse: () => response,
    }),
    getHandler: () => (() => undefined),
    getClass: () => class {},
  } as unknown as ExecutionContext;

  return { ctx, headers };
}

// ---------------------------------------------------------------------------
// SecurityHeadersInterceptor
// ---------------------------------------------------------------------------

describe('SecurityHeadersInterceptor', () => {
  const interceptor = new SecurityHeadersInterceptor();

  function applyInterceptor(ctx: ExecutionContext): Promise<void> {
    return new Promise((resolve) => {
      interceptor
        .intercept(ctx, { handle: () => of(null) })
        .subscribe({ next: () => resolve(), error: () => resolve() });
    });
  }

  it('sets X-Content-Type-Options: nosniff', async () => {
    const { ctx, headers } = buildInterceptorContext();
    await applyInterceptor(ctx);
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
  });

  it('sets X-Frame-Options: DENY', async () => {
    const { ctx, headers } = buildInterceptorContext();
    await applyInterceptor(ctx);
    expect(headers['X-Frame-Options']).toBe('DENY');
  });

  it('sets X-XSS-Protection: 0', async () => {
    const { ctx, headers } = buildInterceptorContext();
    await applyInterceptor(ctx);
    expect(headers['X-XSS-Protection']).toBe('0');
  });

  it('sets Strict-Transport-Security with max-age >= 1 year', async () => {
    const { ctx, headers } = buildInterceptorContext();
    await applyInterceptor(ctx);
    const hsts = headers['Strict-Transport-Security'] ?? '';
    expect(hsts).toContain('max-age=');
    const match = /max-age=(\d+)/.exec(hsts);
    const seconds = match ? parseInt(match[1], 10) : 0;
    expect(seconds).toBeGreaterThanOrEqual(31536000); // >= 1 year
  });

  it('sets Content-Security-Policy with frame-ancestors none', async () => {
    const { ctx, headers } = buildInterceptorContext();
    await applyInterceptor(ctx);
    const csp = headers['Content-Security-Policy'] ?? '';
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('sets Referrer-Policy: strict-origin-when-cross-origin', async () => {
    const { ctx, headers } = buildInterceptorContext();
    await applyInterceptor(ctx);
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
  });

  it('sets Cache-Control: no-store', async () => {
    const { ctx, headers } = buildInterceptorContext();
    await applyInterceptor(ctx);
    expect(headers['Cache-Control']).toBe('no-store');
  });

  it('sets Permissions-Policy disabling camera, microphone, geolocation', async () => {
    const { ctx, headers } = buildInterceptorContext();
    await applyInterceptor(ctx);
    const pp = headers['Permissions-Policy'] ?? '';
    expect(pp).toContain('camera=()');
    expect(pp).toContain('microphone=()');
    expect(pp).toContain('geolocation=()');
  });

  it('SECURITY_HEADERS export contains all required header names', () => {
    const required = [
      'X-Content-Type-Options',
      'X-Frame-Options',
      'X-XSS-Protection',
      'Strict-Transport-Security',
      'Content-Security-Policy',
      'Referrer-Policy',
      'Permissions-Policy',
      'Cache-Control',
    ];
    for (const name of required) {
      expect(SECURITY_HEADERS).toHaveProperty(name);
    }
  });
});

// ---------------------------------------------------------------------------
// CORS configuration
// ---------------------------------------------------------------------------

describe('buildCorsOptions — production CORS', () => {
  it('rejects an unlisted origin in production', () => {
    const opts = buildCorsOptions('production', 'https://app.zenagent.dev');
    const originFn = opts.origin as (
      origin: string | undefined,
      cb: (err: Error | null, allow?: boolean) => void,
    ) => void;

    let capturedErr: Error | null = null;
    let capturedAllow: boolean | undefined;
    originFn('https://evil.com', (err, allow) => {
      capturedErr = err;
      capturedAllow = allow;
    });

    expect(capturedErr).not.toBeNull();
    expect(capturedAllow).toBe(false);
  });

  it('allows the configured frontend origin in production', () => {
    const opts = buildCorsOptions('production', 'https://app.zenagent.dev');
    const originFn = opts.origin as (
      origin: string | undefined,
      cb: (err: Error | null, allow?: boolean) => void,
    ) => void;

    let capturedErr: Error | null = null;
    let capturedAllow: boolean | undefined;
    originFn('https://app.zenagent.dev', (err, allow) => {
      capturedErr = err;
      capturedAllow = allow;
    });

    expect(capturedErr).toBeNull();
    expect(capturedAllow).toBe(true);
  });

  it('allows requests with no Origin header (server-to-server)', () => {
    const opts = buildCorsOptions('production', 'https://app.zenagent.dev');
    const originFn = opts.origin as (
      origin: string | undefined,
      cb: (err: Error | null, allow?: boolean) => void,
    ) => void;

    let capturedAllow: boolean | undefined;
    originFn(undefined, (_err, allow) => {
      capturedAllow = allow;
    });

    expect(capturedAllow).toBe(true);
  });

  it('is permissive in development mode', () => {
    const opts = buildCorsOptions('development', 'http://localhost:3000');
    // In dev, origin is true (reflect any origin)
    expect(opts.origin).toBe(true);
  });

  it('includes credentials: true', () => {
    const opts = buildCorsOptions('production', 'https://app.zenagent.dev');
    expect(opts.credentials).toBe(true);
  });

  it('exposes rate limit headers', () => {
    const opts = buildCorsOptions('production', 'https://app.zenagent.dev');
    expect(opts.exposedHeaders).toContain('X-RateLimit-Limit');
    expect(opts.exposedHeaders).toContain('X-RateLimit-Remaining');
    expect(opts.exposedHeaders).toContain('X-RateLimit-Reset');
  });
});

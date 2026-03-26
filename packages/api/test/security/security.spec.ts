/**
 * Consolidated security test suite — TASK-091
 *
 * Covers:
 *   - sanitizeHtml: XSS stripping (OWASP A03)
 *   - sanitizeFilePath: path traversal prevention (OWASP A03)
 *   - validateUrl: SSRF prevention (OWASP A10)
 *   - SecurityHeadersInterceptor: HTTP response headers (OWASP A05)
 *   - CORS configuration: strict production / permissive development (OWASP A05)
 */

import { describe, it, expect, vi } from 'vitest';
import { ExecutionContext } from '@nestjs/common';
import { of } from 'rxjs';
import {
  sanitizeHtml,
  sanitizeFilePath,
  validateUrl,
} from '../../src/common/validators/sanitize.js';
import {
  SecurityHeadersInterceptor,
  SECURITY_HEADERS,
} from '../../src/common/interceptors/security-headers.interceptor.js';
import { getCorsConfig, buildCorsOptions } from '../../src/common/config/cors.js';

// ---------------------------------------------------------------------------
// Helper — build a mock NestJS ExecutionContext with a Fastify-style response
// ---------------------------------------------------------------------------

function buildMockContext(): { ctx: ExecutionContext; headers: Record<string, string> } {
  const headers: Record<string, string> = {};
  const response = {
    set: vi.fn((k: string, v: string) => {
      headers[k] = v;
    }),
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

async function runInterceptor(ctx: ExecutionContext): Promise<void> {
  const interceptor = new SecurityHeadersInterceptor();
  return new Promise((resolve) => {
    interceptor
      .intercept(ctx, { handle: () => of(null) })
      .subscribe({ next: () => resolve(), error: () => resolve() });
  });
}

// ===========================================================================
// 1. sanitizeHtml — XSS prevention
// ===========================================================================

describe('sanitizeHtml — strips HTML tags', () => {
  it('strips a <script> tag leaving text content', () => {
    const out = sanitizeHtml('<script>alert(1)</script>hello');
    expect(out).not.toContain('<script>');
    expect(out).toContain('hello');
  });

  it('handles nested tags', () => {
    const out = sanitizeHtml('<div><span><b>text</b></span></div>');
    expect(out).not.toContain('<');
    expect(out).not.toContain('>');
    expect(out).toContain('text');
  });

  it('strips an <img onerror> XSS vector', () => {
    const out = sanitizeHtml('<img src=x onerror=alert(1)>');
    expect(out).not.toContain('<img');
    expect(out).not.toMatch(/onerror/i);
  });

  it('strips javascript: URI scheme', () => {
    const out = sanitizeHtml('<a href="javascript:void(0)">click</a>');
    expect(out).not.toMatch(/javascript:/i);
  });

  it('strips inline event handlers', () => {
    const out = sanitizeHtml('<div onclick="steal()">text</div>');
    expect(out).not.toMatch(/onclick/i);
  });

  it('preserves plain text untouched', () => {
    const input = 'Hello, world! How can I help?';
    expect(sanitizeHtml(input)).toBe(input);
  });

  it('handles an empty string', () => {
    expect(sanitizeHtml('')).toBe('');
  });

  it('handles non-string input (null / undefined) gracefully', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(sanitizeHtml(null as any)).toBe('');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(sanitizeHtml(undefined as any)).toBe('');
  });
});

// ===========================================================================
// 2. sanitizeFilePath — path traversal prevention
// ===========================================================================

describe('sanitizeFilePath — blocks path traversal', () => {
  it('blocks classic ../ sequences', () => {
    const out = sanitizeFilePath('../../../etc/passwd');
    expect(out).not.toContain('../');
  });

  it('blocks absolute paths starting with /', () => {
    const out = sanitizeFilePath('/absolute/path/file.txt');
    expect(out).not.toMatch(/^\//);
  });

  it('blocks URL-encoded traversal (%2e%2e%2f)', () => {
    const out = sanitizeFilePath('%2e%2e%2fetc%2fpasswd');
    expect(out).not.toContain('../');
    expect(out).not.toContain('/etc/passwd');
  });

  it('strips null bytes', () => {
    const out = sanitizeFilePath('file\0.txt');
    expect(out).not.toContain('\0');
  });

  it('allows a safe relative upload path', () => {
    const out = sanitizeFilePath('uploads/documents/report.pdf');
    expect(out).toBe('uploads/documents/report.pdf');
  });
});

// ===========================================================================
// 3. validateUrl — SSRF prevention
// ===========================================================================

describe('validateUrl — SSRF prevention', () => {
  it('allows a valid HTTPS URL', () => {
    const result = validateUrl('https://api.example.com/webhook');
    expect(result.valid).toBe(true);
  });

  it('allows a valid HTTP URL', () => {
    const result = validateUrl('http://example.com/data');
    expect(result.valid).toBe(true);
  });

  it('blocks 127.0.0.1 (loopback)', () => {
    const result = validateUrl('http://127.0.0.1/admin');
    expect(result.valid).toBe(false);
  });

  it('blocks 10.x.x.x private range', () => {
    const result = validateUrl('http://10.0.0.1/internal');
    expect(result.valid).toBe(false);
  });

  it('blocks 192.168.x.x private range', () => {
    const result = validateUrl('http://192.168.1.1/router');
    expect(result.valid).toBe(false);
  });

  it('blocks AWS EC2 metadata endpoint 169.254.169.254', () => {
    const result = validateUrl('http://169.254.169.254/latest/meta-data/');
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.reason).toMatch(/private|reserved/i);
  });

  it('blocks localhost', () => {
    const result = validateUrl('http://localhost:5432/pg');
    expect(result.valid).toBe(false);
  });

  it('blocks file:// protocol', () => {
    const result = validateUrl('file:///etc/passwd');
    expect(result.valid).toBe(false);
  });

  it('blocks javascript: scheme', () => {
    const result = validateUrl('javascript:alert(1)');
    expect(result.valid).toBe(false);
  });

  it('blocks URLs with embedded credentials', () => {
    const result = validateUrl('https://user:pass@example.com/api');
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.reason).toMatch(/credential/i);
  });

  it('rejects empty string', () => {
    expect(validateUrl('').valid).toBe(false);
  });

  it('rejects a non-URL string', () => {
    expect(validateUrl('not-a-url').valid).toBe(false);
  });
});

// ===========================================================================
// 4. SecurityHeadersInterceptor — HTTP response headers
// ===========================================================================

describe('SecurityHeadersInterceptor — security headers on responses', () => {
  it('sets X-Content-Type-Options: nosniff', async () => {
    const { ctx, headers } = buildMockContext();
    await runInterceptor(ctx);
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
  });

  it('sets X-Frame-Options: DENY', async () => {
    const { ctx, headers } = buildMockContext();
    await runInterceptor(ctx);
    expect(headers['X-Frame-Options']).toBe('DENY');
  });

  it('sets X-XSS-Protection: 0 (disables legacy auditor)', async () => {
    const { ctx, headers } = buildMockContext();
    await runInterceptor(ctx);
    expect(headers['X-XSS-Protection']).toBe('0');
  });

  it('sets Strict-Transport-Security with max-age >= 1 year', async () => {
    const { ctx, headers } = buildMockContext();
    await runInterceptor(ctx);
    const hsts = headers['Strict-Transport-Security'] ?? '';
    expect(hsts).toContain('max-age=');
    expect(hsts).toContain('includeSubDomains');
    const match = /max-age=(\d+)/.exec(hsts);
    const seconds = match ? parseInt(match[1], 10) : 0;
    expect(seconds).toBeGreaterThanOrEqual(31536000);
  });

  it('sets Content-Security-Policy with default-src directive', async () => {
    const { ctx, headers } = buildMockContext();
    await runInterceptor(ctx);
    const csp = headers['Content-Security-Policy'] ?? '';
    expect(csp).toContain('default-src');
  });

  it('sets Referrer-Policy: strict-origin-when-cross-origin', async () => {
    const { ctx, headers } = buildMockContext();
    await runInterceptor(ctx);
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
  });

  it('sets Cache-Control: no-store', async () => {
    const { ctx, headers } = buildMockContext();
    await runInterceptor(ctx);
    expect(headers['Cache-Control']).toBe('no-store');
  });

  it('SECURITY_HEADERS export includes all required names', () => {
    const required = [
      'X-Content-Type-Options',
      'X-Frame-Options',
      'X-XSS-Protection',
      'Strict-Transport-Security',
      'Content-Security-Policy',
      'Referrer-Policy',
    ];
    for (const name of required) {
      expect(SECURITY_HEADERS).toHaveProperty(name);
    }
  });
});

// ===========================================================================
// 5. CORS configuration — strict production, permissive development
// ===========================================================================

describe('getCorsConfig — simplified CORS API', () => {
  it('is strict (origin array) in production', () => {
    const cfg = getCorsConfig('production');
    expect(Array.isArray(cfg.origin)).toBe(true);
    expect((cfg.origin as string[])).toContain('https://app.zenagent.dev');
  });

  it('has credentials: true in production', () => {
    expect(getCorsConfig('production').credentials).toBe(true);
  });

  it('is permissive (origin: true) in development', () => {
    expect(getCorsConfig('development').origin).toBe(true);
  });

  it('has credentials: true in development', () => {
    expect(getCorsConfig('development').credentials).toBe(true);
  });

  it('is permissive in test environment', () => {
    expect(getCorsConfig('test').origin).toBe(true);
  });
});

describe('buildCorsOptions — full CORS config in production', () => {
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

  it('allows the allowlisted frontend origin in production', () => {
    const opts = buildCorsOptions('production', 'https://app.zenagent.dev');
    const originFn = opts.origin as (
      origin: string | undefined,
      cb: (err: Error | null, allow?: boolean) => void,
    ) => void;

    let capturedAllow: boolean | undefined;
    originFn('https://app.zenagent.dev', (_err, allow) => {
      capturedAllow = allow;
    });

    expect(capturedAllow).toBe(true);
  });

  it('is permissive (origin: true) in development', () => {
    const opts = buildCorsOptions('development', 'http://localhost:3000');
    expect(opts.origin).toBe(true);
  });
});

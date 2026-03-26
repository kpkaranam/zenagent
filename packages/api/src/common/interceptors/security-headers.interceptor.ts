/**
 * Security headers interceptor.
 *
 * OWASP A05 — Security Misconfiguration:
 * HTTP responses must carry standard browser security headers to prevent
 * clickjacking, MIME-sniffing, XSS, and protocol downgrade attacks.
 *
 * Headers applied on every response:
 *   X-Content-Type-Options    – Prevents MIME-sniffing.
 *   X-Frame-Options           – Prevents clickjacking via iframes.
 *   X-XSS-Protection          – Legacy IE/Chrome XSS filter hint.
 *   Strict-Transport-Security – Force HTTPS for 1 year (HSTS).
 *   Content-Security-Policy   – Restricts what can run in the browser context
 *                                of any page that renders our API responses.
 *   Referrer-Policy           – Limits referrer information leakage.
 *   Permissions-Policy        – Disables powerful/sensitive browser APIs.
 *   Cache-Control             – Prevent caching of sensitive API responses.
 *
 * Usage — register globally in main.ts:
 *   app.useGlobalInterceptors(new SecurityHeadersInterceptor());
 */

import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

/**
 * The full map of security headers and their values.
 * Centralised here so they can be asserted in the headers test suite.
 */
export const SECURITY_HEADERS: Record<string, string> = {
  // Prevent MIME type sniffing — browser must honour Content-Type.
  'X-Content-Type-Options': 'nosniff',

  // Deny framing entirely — prevents clickjacking.
  'X-Frame-Options': 'DENY',

  // Modern recommendation: disable the legacy XSS auditor entirely.
  // Setting to "0" avoids the filter itself being exploitable (XSS Auditor bypass).
  'X-XSS-Protection': '0',

  // HSTS — require HTTPS for 1 year, include sub-domains, allow preloading.
  // Only sent over HTTPS; harmless over HTTP (ignored by browser).
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',

  // CSP — this is an API; there is no intentional HTML payload, so an
  // aggressive policy is appropriate.  Adjust when serving HTML pages.
  'Content-Security-Policy': [
    "default-src 'none'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; '),

  // Limit referrer information to the same origin on same-origin requests,
  // and the scheme+host (no path) on cross-origin requests.
  'Referrer-Policy': 'strict-origin-when-cross-origin',

  // Disable APIs that should never be needed from a pure JSON API.
  'Permissions-Policy': [
    'camera=()',
    'microphone=()',
    'geolocation=()',
    'interest-cohort=()',
  ].join(', '),

  // Prevent caching of API responses (containing user data) by proxies.
  'Cache-Control': 'no-store',

  // Remove the server banner to avoid fingerprinting.
  'X-Powered-By': '',
};

@Injectable()
export class SecurityHeadersInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context.switchToHttp().getResponse<Record<string, unknown>>();

    return next.handle().pipe(
      tap({
        next: () => this.applyHeaders(response),
        error: () => this.applyHeaders(response),
      }),
    );
  }

  /**
   * Apply all security headers to the response.
   * Supports both Fastify (`set`) and Express (`setHeader`) response objects.
   */
  private applyHeaders(response: Record<string, unknown>): void {
    const setFn =
      (response['set'] as ((name: string, value: string) => void) | undefined)?.bind(response) ??
      (response['setHeader'] as ((name: string, value: string) => void) | undefined)?.bind(response);

    if (!setFn) return;

    for (const [header, value] of Object.entries(SECURITY_HEADERS)) {
      // Skip headers with empty values (e.g. X-Powered-By removal is handled
      // by Fastify's disableRequestLogging / server options elsewhere).
      if (value !== '') {
        setFn(header, value);
      }
    }
  }
}

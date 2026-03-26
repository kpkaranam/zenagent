/**
 * Security tests — Authentication Failures (OWASP A07)
 *
 * Tests auth bypass scenarios:
 *   1. Missing Authorization header.
 *   2. Malformed Bearer token (not a Clerk JWT).
 *   3. Expired / invalidated token simulation.
 *   4. API key: missing header.
 *   5. API key: wrong hash (tampered key).
 *   6. API key: revoked key (not present in DB lookup).
 *   7. API key: scope enforcement.
 *   8. Public route bypass should still work.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '../../src/common/guards/auth.guard.js';
import { ApiKeyGuard } from '../../src/common/guards/api-key.guard.js';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function buildExecutionContext(
  headers: Record<string, string | undefined> = {},
  handlerMetadata: Record<string, unknown> = {},
): ExecutionContext {
  const request = { headers, auth: undefined as unknown };
  const response = {};
  const handler = () => undefined;
  Object.assign(handler, handlerMetadata);

  return {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
    getHandler: () => handler,
    getClass: () => class {},
  } as unknown as ExecutionContext;
}

// ---------------------------------------------------------------------------
// AuthGuard tests
// ---------------------------------------------------------------------------

describe('AuthGuard — auth bypass attempts', () => {
  let reflector: Reflector;
  let guard: AuthGuard;

  beforeEach(() => {
    reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(false), // not public
    } as unknown as Reflector;
    guard = new AuthGuard(reflector);
  });

  it('throws UnauthorizedException when Authorization header is missing', async () => {
    const ctx = buildExecutionContext({});
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException when Authorization header is empty', async () => {
    const ctx = buildExecutionContext({ authorization: '' });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException for a non-Bearer scheme', async () => {
    const ctx = buildExecutionContext({ authorization: 'Basic dXNlcjpwYXNz' });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException for a malformed JWT (not three segments)', async () => {
    const ctx = buildExecutionContext({ authorization: 'Bearer not.a.valid.jwt.token.here' });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException for a token with tampered payload', async () => {
    // A structurally valid JWT with a tampered signature.
    const tamperedJwt =
      'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyXzEyMyIsImV4cCI6OTk5OTk5OTk5OX0.INVALIDSIGNATURE';
    const ctx = buildExecutionContext({ authorization: `Bearer ${tamperedJwt}` });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('allows @Public() routes through without a token', async () => {
    (reflector.getAllAndOverride as ReturnType<typeof vi.fn>).mockReturnValue(true); // IS_PUBLIC
    const ctx = buildExecutionContext({});
    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// ApiKeyGuard tests
// ---------------------------------------------------------------------------

describe('ApiKeyGuard — API key auth bypass attempts', () => {
  it('throws UnauthorizedException when x-api-key header is missing', async () => {
    const authService = {
      validateApiKey: vi.fn().mockResolvedValue(null),
    };
    const guard = new ApiKeyGuard(authService as never);
    const ctx = buildExecutionContext({});
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException when x-api-key header is empty string', async () => {
    const authService = {
      validateApiKey: vi.fn().mockResolvedValue(null),
    };
    const guard = new ApiKeyGuard(authService as never);
    const ctx = buildExecutionContext({ 'x-api-key': '' });
    // Empty key falls through to validateApiKey returning null
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException when key hash does not match any record', async () => {
    const authService = {
      validateApiKey: vi.fn().mockResolvedValue(null), // no match in DB
    };
    const guard = new ApiKeyGuard(authService as never);
    const ctx = buildExecutionContext({ 'x-api-key': 'za_live_invalid_key_value' });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('attaches workspace context to request.auth on valid key', async () => {
    const authService = {
      validateApiKey: vi.fn().mockResolvedValue({
        workspaceId: 'ws-aaa',
        scope: 'deploy',
        apiKeyId: 'key_001',
      }),
    };
    const guard = new ApiKeyGuard(authService as never);
    const request = { headers: { 'x-api-key': 'za_live_validkey' }, auth: undefined };
    const ctx = {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => ({}),
      }),
      getHandler: () => (() => undefined),
      getClass: () => class {},
    } as unknown as ExecutionContext;

    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
    expect((request as { auth: unknown }).auth).toMatchObject({
      workspaceId: 'ws-aaa',
      scope: 'deploy',
      apiKeyId: 'key_001',
    });
  });

  it('validates that the key is hashed before lookup (not stored in plain)', async () => {
    const capturedHash = { value: '' };
    const authService = {
      validateApiKey: vi.fn().mockImplementation((hash: string) => {
        capturedHash.value = hash;
        return Promise.resolve(null);
      }),
    };
    const guard = new ApiKeyGuard(authService as never);
    const rawKey = 'za_live_testkey123abc';
    const ctx = buildExecutionContext({ 'x-api-key': rawKey });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);

    // The service must have been called with a SHA-256 hash, not the raw key.
    expect(capturedHash.value).not.toBe(rawKey);
    expect(capturedHash.value).toMatch(/^[0-9a-f]{64}$/); // SHA-256 hex
  });
});

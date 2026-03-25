import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

// Shared mock for verifyToken so we can control it per test
const mockVerifyToken = vi.fn();

vi.mock('@clerk/backend', () => ({
  createClerkClient: vi.fn(() => ({
    verifyToken: mockVerifyToken,
  })),
}));

import { AuthGuard } from './auth.guard.js';

/**
 * Build a minimal mock ExecutionContext with the given request shape.
 */
function buildContext(
  request: Record<string, unknown>,
): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

describe('AuthGuard', () => {
  let guard: AuthGuard;
  let reflector: Reflector;

  beforeEach(() => {
    vi.clearAllMocks();
    reflector = new Reflector();
    guard = new AuthGuard(reflector);
  });

  it('allows public routes without a token', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);
    const ctx = buildContext({});
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it('throws UnauthorizedException when Authorization header is missing', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    const ctx = buildContext({ headers: {} });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException when Authorization header is not Bearer', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    const ctx = buildContext({ headers: { authorization: 'Basic abc123' } });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException when Clerk rejects the token', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    mockVerifyToken.mockRejectedValue(new Error('Token expired'));

    const ctx = buildContext({ headers: { authorization: 'Bearer bad-token' } });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('sets request.auth and returns true for a valid token', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    mockVerifyToken.mockResolvedValue({ sub: 'user_123', sid: 'sess_456' });

    const request: Record<string, unknown> = {
      headers: { authorization: 'Bearer valid-token' },
    };
    const ctx = buildContext(request);

    const result = await guard.canActivate(ctx);

    expect(result).toBe(true);
    expect(request['auth']).toEqual({ userId: 'user_123', sessionId: 'sess_456' });
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { createHash } from 'crypto';
import { ApiKeyGuard } from './api-key.guard.js';
import type { AuthService } from '../../modules/auth/auth.service.js';

function buildContext(request: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('ApiKeyGuard', () => {
  let guard: ApiKeyGuard;
  let authService: Pick<AuthService, 'validateApiKey'>;

  beforeEach(() => {
    authService = {
      validateApiKey: vi.fn(),
    };
    guard = new ApiKeyGuard(authService as AuthService);
  });

  it('throws UnauthorizedException when x-api-key header is missing', async () => {
    const ctx = buildContext({ headers: {} });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException when the key is not found in DB', async () => {
    vi.mocked(authService.validateApiKey).mockResolvedValue(null);
    const ctx = buildContext({ headers: { 'x-api-key': 'za_live_invalid' } });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('sets request.auth and returns true for a valid API key', async () => {
    const rawKey = 'za_live_testkey';
    const expectedHash = createHash('sha256').update(rawKey).digest('hex');

    vi.mocked(authService.validateApiKey).mockResolvedValue({
      workspaceId: 'ws_abc',
      scope: 'deploy',
      apiKeyId: 'key_1',
    });

    const request: Record<string, unknown> = { headers: { 'x-api-key': rawKey } };
    const ctx = buildContext(request);

    const result = await guard.canActivate(ctx);

    expect(result).toBe(true);
    expect(authService.validateApiKey).toHaveBeenCalledWith(expectedHash);
    expect(request['auth']).toEqual({
      workspaceId: 'ws_abc',
      scope: 'deploy',
      apiKeyId: 'key_1',
    });
  });
});

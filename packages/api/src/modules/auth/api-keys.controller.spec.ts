import 'reflect-metadata';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ApiKeysController } from './api-keys.controller.js';
import type { AuthService } from './auth.service.js';

/**
 * ApiKeysController unit tests.
 * AuthService is provided as a plain mock object.
 * Key security invariants verified:
 *   - Plaintext key returned once at creation
 *   - List response never contains hash or full plaintext
 *   - Unauthorised access blocked when workspaceId is absent
 */

type MockService = {
  createApiKey: ReturnType<typeof vi.fn>;
  listApiKeys: ReturnType<typeof vi.fn>;
  revokeApiKey: ReturnType<typeof vi.fn>;
};

describe('ApiKeysController', () => {
  let controller: ApiKeysController;
  let svc: MockService;

  const fakeAuth = { userId: 'user_1', workspaceId: 'ws_1' };
  const authNoWorkspace = { userId: 'user_1' };

  beforeEach(() => {
    vi.clearAllMocks();
    svc = {
      createApiKey: vi.fn(),
      listApiKeys: vi.fn(),
      revokeApiKey: vi.fn(),
    };
    controller = new ApiKeysController(svc as unknown as AuthService);
  });

  // ─── createApiKey ─────────────────────────────────────────────────────────

  describe('createApiKey', () => {
    it('throws BadRequestException when name is empty', async () => {
      await expect(
        controller.createApiKey(fakeAuth, { name: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when name is only whitespace', async () => {
      await expect(
        controller.createApiKey(fakeAuth, { name: '   ' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws UnauthorizedException when workspaceId is missing', async () => {
      await expect(
        controller.createApiKey(authNoWorkspace as never, { name: 'My Key' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('returns metadata plus plaintext key on success', async () => {
      const record = {
        id: 'key_1',
        name: 'My Key',
        keyPrefix: 'za_live_',
        scope: 'deploy',
        workspaceId: 'ws_1',
        createdAt: '2026-01-01T00:00:00.000Z',
      };
      const plainKey = 'za_live_secretabcdefghij1234567890';
      svc.createApiKey.mockResolvedValue({ record, plainKey });

      const result = await controller.createApiKey(fakeAuth, { name: 'My Key' });

      expect(result).toMatchObject({ id: 'key_1', key: plainKey });
      // Ensure no keyHash in response
      expect(result).not.toHaveProperty('keyHash');
    });

    it('returns the plaintext key only once (not null, not undefined)', async () => {
      const record = {
        id: 'key_2',
        name: 'CI Key',
        keyPrefix: 'za_live_',
        scope: 'readonly',
        workspaceId: 'ws_1',
        createdAt: '2026-01-01T00:00:00.000Z',
      };
      svc.createApiKey.mockResolvedValue({ record, plainKey: 'za_live_plaintextvalue' });

      const result = await controller.createApiKey(fakeAuth, {
        name: 'CI Key',
        scope: 'readonly',
      });

      expect(result.key).toBeTruthy();
      expect(typeof result.key).toBe('string');
    });

    it('passes scope and expiresAt through to service', async () => {
      svc.createApiKey.mockResolvedValue({
        record: { id: 'key_3', name: 'K', keyPrefix: 'za_live_', scope: 'admin', workspaceId: 'ws_1', createdAt: '2026-01-01T00:00:00.000Z' },
        plainKey: 'za_live_abc',
      });

      await controller.createApiKey(fakeAuth, {
        name: 'K',
        scope: 'admin',
        expiresAt: '2027-01-01T00:00:00.000Z',
      });

      expect(svc.createApiKey).toHaveBeenCalledWith(
        'ws_1',
        'user_1',
        'K',
        'admin',
        new Date('2027-01-01T00:00:00.000Z'),
      );
    });
  });

  // ─── listApiKeys ──────────────────────────────────────────────────────────

  describe('listApiKeys', () => {
    it('throws UnauthorizedException when workspaceId is missing', async () => {
      await expect(
        controller.listApiKeys(authNoWorkspace as never),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('returns data and workspaceId', async () => {
      const fakeKeys = [
        {
          id: 'key_1',
          name: 'Deploy Key',
          keyPrefix: 'za_live_',
          scope: 'deploy',
          workspaceId: 'ws_1',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ];
      svc.listApiKeys.mockResolvedValue(fakeKeys);

      const result = await controller.listApiKeys(fakeAuth);

      expect(result).toEqual({ data: fakeKeys, workspaceId: 'ws_1' });
    });

    it('never exposes keyHash or plaintext key in list response', async () => {
      const fakeKeys = [
        {
          id: 'key_1',
          name: 'Safe Key',
          keyPrefix: 'za_live_',
          scope: 'readonly',
          workspaceId: 'ws_1',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ];
      svc.listApiKeys.mockResolvedValue(fakeKeys);

      const result = await controller.listApiKeys(fakeAuth);

      for (const key of result.data) {
        expect(key).not.toHaveProperty('keyHash');
        expect(key).not.toHaveProperty('key');
        expect(key).not.toHaveProperty('rawKey');
      }
    });
  });

  // ─── revokeApiKey ─────────────────────────────────────────────────────────

  describe('revokeApiKey', () => {
    it('throws UnauthorizedException when workspaceId is missing', async () => {
      await expect(
        controller.revokeApiKey('key_1', authNoWorkspace as never),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('calls revokeApiKey on service with correct args', async () => {
      svc.revokeApiKey.mockResolvedValue(undefined);

      await controller.revokeApiKey('key_1', fakeAuth);

      expect(svc.revokeApiKey).toHaveBeenCalledWith('key_1', 'ws_1');
    });

    it('propagates NotFoundException from service', async () => {
      svc.revokeApiKey.mockRejectedValue(new NotFoundException('API key not found'));

      await expect(
        controller.revokeApiKey('nonexistent', fakeAuth),
      ).rejects.toThrow(NotFoundException);
    });

    it('resolves without error on successful revocation', async () => {
      svc.revokeApiKey.mockResolvedValue(undefined);

      await expect(
        controller.revokeApiKey('key_1', fakeAuth),
      ).resolves.toBeUndefined();
    });
  });
});

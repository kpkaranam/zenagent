import 'reflect-metadata';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';

// Mock svix before importing the controller
const mockWebhookVerify = vi.fn();
vi.mock('svix', () => ({
  Webhook: vi.fn().mockImplementation(() => ({
    verify: mockWebhookVerify,
  })),
}));

import { AuthController } from './auth.controller.js';
import type { AuthService } from './auth.service.js';

/**
 * AuthController spec.
 * AuthService is provided as a plain object mock — no NestJS testing module
 * needed, keeping tests fast and free from DI metadata issues.
 */

describe('AuthController', () => {
  let controller: AuthController;
  let mockService: jest.Mocked<AuthService>;

  type MockService = {
    syncUserFromClerk: ReturnType<typeof vi.fn>;
    syncWorkspaceFromClerkOrg: ReturnType<typeof vi.fn>;
    createApiKey: ReturnType<typeof vi.fn>;
    listApiKeys: ReturnType<typeof vi.fn>;
    revokeApiKey: ReturnType<typeof vi.fn>;
  };

  let svc: MockService;

  beforeEach(() => {
    vi.clearAllMocks();
    svc = {
      syncUserFromClerk: vi.fn(),
      syncWorkspaceFromClerkOrg: vi.fn(),
      createApiKey: vi.fn(),
      listApiKeys: vi.fn(),
      revokeApiKey: vi.fn(),
    };
    controller = new AuthController(svc as unknown as AuthService);
  });

  // ─── Clerk Webhook ───────────────────────────────────────────────────────────

  describe('handleClerkWebhook', () => {
    const baseHeaders = {
      svixId: 'svix-id-1',
      svixTimestamp: '1234567890',
      svixSignature: 'v1,abc123',
    };

    const fakeReq = {
      rawBody: Buffer.from(
        JSON.stringify({ type: 'user.created', data: { id: 'user_123' } }),
      ),
    };

    beforeEach(() => {
      process.env.CLERK_WEBHOOK_SECRET = 'whsec_test';
    });

    it('throws BadRequestException when CLERK_WEBHOOK_SECRET is not set', async () => {
      delete process.env.CLERK_WEBHOOK_SECRET;
      await expect(
        controller.handleClerkWebhook(
          fakeReq as never,
          baseHeaders.svixId,
          baseHeaders.svixTimestamp,
          baseHeaders.svixSignature,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws UnauthorizedException when svix headers are missing', async () => {
      await expect(
        controller.handleClerkWebhook(fakeReq as never, '', '', ''),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws UnauthorizedException when svix signature is invalid', async () => {
      mockWebhookVerify.mockImplementation(() => {
        throw new Error('Invalid signature');
      });

      await expect(
        controller.handleClerkWebhook(
          fakeReq as never,
          baseHeaders.svixId,
          baseHeaders.svixTimestamp,
          baseHeaders.svixSignature,
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('calls syncUserFromClerk for user.created events', async () => {
      mockWebhookVerify.mockReturnValue({ type: 'user.created', data: { id: 'user_123' } });
      svc.syncUserFromClerk.mockResolvedValue({ id: 'uuid-1' } as never);

      await controller.handleClerkWebhook(
        fakeReq as never,
        baseHeaders.svixId,
        baseHeaders.svixTimestamp,
        baseHeaders.svixSignature,
      );

      expect(svc.syncUserFromClerk).toHaveBeenCalledWith('user_123');
    });

    it('calls syncUserFromClerk for user.updated events', async () => {
      mockWebhookVerify.mockReturnValue({ type: 'user.updated', data: { id: 'user_456' } });
      svc.syncUserFromClerk.mockResolvedValue({ id: 'uuid-1' } as never);

      await controller.handleClerkWebhook(
        fakeReq as never,
        baseHeaders.svixId,
        baseHeaders.svixTimestamp,
        baseHeaders.svixSignature,
      );

      expect(svc.syncUserFromClerk).toHaveBeenCalledWith('user_456');
    });

    it('calls syncWorkspaceFromClerkOrg for organization.created events', async () => {
      mockWebhookVerify.mockReturnValue({
        type: 'organization.created',
        data: { id: 'org_789' },
      });
      svc.syncWorkspaceFromClerkOrg.mockResolvedValue({ id: 'ws-1' } as never);

      await controller.handleClerkWebhook(
        fakeReq as never,
        baseHeaders.svixId,
        baseHeaders.svixTimestamp,
        baseHeaders.svixSignature,
      );

      expect(svc.syncWorkspaceFromClerkOrg).toHaveBeenCalledWith('org_789');
    });

    it('does not throw for unhandled event types', async () => {
      mockWebhookVerify.mockReturnValue({ type: 'session.created', data: {} });

      await expect(
        controller.handleClerkWebhook(
          fakeReq as never,
          baseHeaders.svixId,
          baseHeaders.svixTimestamp,
          baseHeaders.svixSignature,
        ),
      ).resolves.toBeUndefined();
    });
  });

  // ─── API Keys ────────────────────────────────────────────────────────────────

  describe('createApiKey', () => {
    it('throws BadRequestException when name is empty', async () => {
      await expect(
        controller.createApiKey({ workspaceId: 'ws_1' } as never, { name: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws UnauthorizedException when no workspaceId on auth context', async () => {
      await expect(
        controller.createApiKey({ userId: 'user_1' } as never, { name: 'My Key' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('returns the new key with plainKey on success', async () => {
      svc.createApiKey.mockResolvedValue({
        record: {
          id: 'key_1',
          name: 'My Key',
          keyPrefix: 'za_live_',
          scope: 'deploy',
          workspaceId: 'ws_1',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        plainKey: 'za_live_secretvalue',
      });

      const result = await controller.createApiKey(
        { workspaceId: 'ws_1', userId: 'user_1' } as never,
        { name: 'My Key' },
      );

      expect(result).toMatchObject({ id: 'key_1', key: 'za_live_secretvalue' });
    });
  });

  describe('listApiKeys', () => {
    it('throws UnauthorizedException when no workspaceId', async () => {
      await expect(
        controller.listApiKeys({ userId: 'user_1' } as never),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('returns list from service', async () => {
      svc.listApiKeys.mockResolvedValue([{ id: 'key_1' } as never]);

      const result = await controller.listApiKeys({ workspaceId: 'ws_1' } as never);

      expect(result).toEqual({ data: [{ id: 'key_1' }], workspaceId: 'ws_1' });
    });
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock @clerk/backend — the factory cannot reference outer variables (hoisting)
vi.mock('@clerk/backend', () => ({
  createClerkClient: vi.fn(() => ({
    users: { getUser: vi.fn() },
    organizations: { getOrganization: vi.fn() },
  })),
}));

// Mock drizzle-orm operators
vi.mock('drizzle-orm', () => ({
  eq: vi.fn(),
  and: vi.fn(),
  or: vi.fn(),
  isNull: vi.fn(),
  gt: vi.fn(),
}));

// Mock @zenagent/db — all DB methods as vi.fn() within the factory
vi.mock('@zenagent/db', () => ({
  createDb: vi.fn(() => ({
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  })),
  apiKeys: {
    id: 'id', keyHash: 'keyHash', workspaceId: 'workspaceId',
    scope: 'scope', expiresAt: 'expiresAt',
  },
  users: {
    id: 'id', clerkId: 'clerkId', email: 'email',
    name: 'name', avatarUrl: 'avatarUrl', updatedAt: 'updatedAt',
  },
  workspaces: {
    id: 'id', clerkOrgId: 'clerkOrgId', name: 'name',
    slug: 'slug', updatedAt: 'updatedAt',
  },
  memberships: { userId: 'userId', workspaceId: 'workspaceId', role: 'role' },
}));

import { createClerkClient } from '@clerk/backend';
import { createDb } from '@zenagent/db';
import { AuthService } from './auth.service.js';

/**
 * Unit tests for AuthService.
 * DB and Clerk SDK are fully mocked; we verify orchestration logic only.
 */
describe('AuthService', () => {
  let service: AuthService;
  let db: ReturnType<typeof createDb>;
  let clerkMock: {
    users: { getUser: ReturnType<typeof vi.fn> };
    organizations: { getOrganization: ReturnType<typeof vi.fn> };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AuthService();

    // Get the db instance returned by the mocked createDb
    const createDbMock = vi.mocked(createDb);
    db = createDbMock.mock.results[createDbMock.mock.results.length - 1]
      ?.value as ReturnType<typeof createDb>;

    // Get the clerk instance
    const clerkFactory = vi.mocked(createClerkClient);
    clerkMock = clerkFactory.mock.results[clerkFactory.mock.results.length - 1]
      ?.value as typeof clerkMock;
  });

  // ─── validateApiKey ──────────────────────────────────────────────────────────

  describe('validateApiKey', () => {
    it('returns null when no key record is found', async () => {
      const chain = {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.select).mockReturnValue(chain as never);

      const result = await service.validateApiKey('nonexistent-hash');

      expect(result).toBeNull();
    });

    it('returns workspace context when a valid key is found', async () => {
      const fakeRecord = { id: 'key_1', workspaceId: 'ws_abc', scope: 'deploy', expiresAt: null };

      const selectChain = {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([fakeRecord]),
      };
      const updateChain = {
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.select).mockReturnValue(selectChain as never);
      vi.mocked(db.update).mockReturnValue(updateChain as never);

      const result = await service.validateApiKey('valid-hash');

      expect(result).toEqual({ workspaceId: 'ws_abc', scope: 'deploy', apiKeyId: 'key_1' });
    });
  });

  // ─── syncUserFromClerk ───────────────────────────────────────────────────────

  describe('syncUserFromClerk', () => {
    it('creates a new user when none exists', async () => {
      clerkMock.users.getUser.mockResolvedValue({
        id: 'user_123',
        firstName: 'Alice',
        lastName: 'Smith',
        imageUrl: 'https://example.com/pic.jpg',
        primaryEmailAddressId: 'ea_1',
        emailAddresses: [{ id: 'ea_1', emailAddress: 'alice@example.com' }],
      });

      const createdUser = {
        id: 'uuid-1', clerkId: 'user_123', email: 'alice@example.com',
        name: 'Alice Smith', avatarUrl: 'https://example.com/pic.jpg',
      };

      const selectChain = {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([]),
      };
      const insertChain = {
        values: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([createdUser]),
      };
      vi.mocked(db.select).mockReturnValue(selectChain as never);
      vi.mocked(db.insert).mockReturnValue(insertChain as never);

      const result = await service.syncUserFromClerk('user_123');

      expect(result).toEqual(createdUser);
      expect(db.insert).toHaveBeenCalled();
    });

    it('updates an existing user when found', async () => {
      clerkMock.users.getUser.mockResolvedValue({
        id: 'user_123',
        firstName: 'Alice',
        lastName: 'Updated',
        imageUrl: null,
        primaryEmailAddressId: 'ea_1',
        emailAddresses: [{ id: 'ea_1', emailAddress: 'alice@example.com' }],
      });

      const existingUser = { id: 'uuid-1', clerkId: 'user_123', email: 'alice@example.com' };
      const updatedUser = { ...existingUser, name: 'Alice Updated' };

      const selectChain = {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([existingUser]),
      };
      const updateChain = {
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([updatedUser]),
      };
      vi.mocked(db.select).mockReturnValue(selectChain as never);
      vi.mocked(db.update).mockReturnValue(updateChain as never);

      const result = await service.syncUserFromClerk('user_123');

      expect(result).toEqual(updatedUser);
      expect(db.update).toHaveBeenCalled();
    });
  });

  // ─── revokeApiKey ────────────────────────────────────────────────────────────

  describe('revokeApiKey', () => {
    it('throws NotFoundException when the key does not belong to the workspace', async () => {
      const deleteChain = {
        where: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.delete).mockReturnValue(deleteChain as never);

      const { NotFoundException } = await import('@nestjs/common');
      await expect(service.revokeApiKey('nonexistent', 'ws_abc')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('resolves without error when the key is found and deleted', async () => {
      const deleteChain = {
        where: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([{ id: 'key_1' }]),
      };
      vi.mocked(db.delete).mockReturnValue(deleteChain as never);

      await expect(service.revokeApiKey('key_1', 'ws_abc')).resolves.toBeUndefined();
    });
  });
});

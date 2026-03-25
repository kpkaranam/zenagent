import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Module mocks (must precede all imports) ─────────────────────────────────

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((_col, _val) => ({ type: 'eq', _col, _val })),
  and: vi.fn((...args) => ({ type: 'and', args })),
  count: vi.fn(() => ({ type: 'count' })),
}));

vi.mock('@zenagent/db', () => ({
  createDb: vi.fn(() => ({
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  })),
  workspaces: {
    id: 'id',
    name: 'name',
    slug: 'slug',
    clerkOrgId: 'clerkOrgId',
    plan: 'plan',
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
  },
  memberships: {
    id: 'id',
    userId: 'userId',
    workspaceId: 'workspaceId',
    role: 'role',
    createdAt: 'createdAt',
  },
  users: {
    id: 'id',
    email: 'email',
    name: 'name',
    avatarUrl: 'avatarUrl',
    clerkId: 'clerkId',
  },
}));

import { createDb } from '@zenagent/db';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { WorkspacesService } from './workspaces.service.js';

// ─── Helper to build a Drizzle query chain mock ──────────────────────────────

type ChainOverride = {
  select?: unknown[];
  insert?: unknown[];
  update?: unknown[];
  delete?: unknown[];
};

function makeChain(resolved: unknown[] = []) {
  const chain = {
    from: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(resolved),
    values: vi.fn().mockReturnThis(),
    returning: vi.fn().mockResolvedValue(resolved),
    set: vi.fn().mockReturnThis(),
  };
  return chain;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('WorkspacesService', () => {
  let service: WorkspacesService;
  let db: ReturnType<typeof createDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new WorkspacesService();
    const createDbMock = vi.mocked(createDb);
    db = createDbMock.mock.results[createDbMock.mock.results.length - 1]
      ?.value as ReturnType<typeof createDb>;
  });

  // ─── generateSlug ──────────────────────────────────────────────────────────

  describe('generateSlug', () => {
    it('lowercases and replaces spaces with hyphens', () => {
      expect(service.generateSlug('My Workspace')).toBe('my-workspace');
    });

    it('removes special characters', () => {
      expect(service.generateSlug('Hello, World!')).toBe('hello-world');
    });

    it('collapses multiple spaces/hyphens into a single hyphen', () => {
      expect(service.generateSlug('Hello   World')).toBe('hello-world');
    });

    it('strips leading and trailing hyphens', () => {
      expect(service.generateSlug('  --my slug--  ')).toBe('my-slug');
    });
  });

  // ─── createWorkspace ──────────────────────────────────────────────────────

  describe('createWorkspace', () => {
    it('throws BadRequestException when name is empty', async () => {
      await expect(service.createWorkspace('user_1', { name: '' })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('auto-generates slug from name when not provided', async () => {
      const fakeWorkspace = {
        id: 'ws_1',
        name: 'My Workspace',
        slug: 'my-workspace',
        plan: 'free',
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      // makeUniqueSlug — select returns empty (no conflict)
      const selectChain = makeChain([]);
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      const insertChain = makeChain([fakeWorkspace]);
      vi.mocked(db.insert).mockReturnValue(insertChain as never);

      const result = await service.createWorkspace('user_1', { name: 'My Workspace' });

      expect(result).toEqual(fakeWorkspace);
      // insert called twice: once for workspace, once for membership
      expect(db.insert).toHaveBeenCalledTimes(2);
    });

    it('uses provided slug (sanitised) instead of generating from name', async () => {
      const fakeWorkspace = {
        id: 'ws_2',
        name: 'My Workspace',
        slug: 'custom-slug',
        plan: 'free',
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const selectChain = makeChain([]);
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      const insertChain = makeChain([fakeWorkspace]);
      vi.mocked(db.insert).mockReturnValue(insertChain as never);

      const result = await service.createWorkspace('user_1', {
        name: 'My Workspace',
        slug: 'Custom Slug',
      });

      expect(result).toEqual(fakeWorkspace);
    });

    it('throws BadRequestException when slug cannot be generated', async () => {
      await expect(service.createWorkspace('user_1', { name: '!!!' })).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ─── getWorkspace ──────────────────────────────────────────────────────────

  describe('getWorkspace', () => {
    it('throws NotFoundException when workspace does not exist', async () => {
      const selectChain = makeChain([]);
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      await expect(service.getWorkspace('nonexistent')).rejects.toThrow(NotFoundException);
    });

    it('returns workspace when found', async () => {
      const fakeWorkspace = { id: 'ws_1', name: 'Test', slug: 'test' };
      const selectChain = makeChain([fakeWorkspace]);
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      const result = await service.getWorkspace('ws_1');
      expect(result).toEqual(fakeWorkspace);
    });
  });

  // ─── listWorkspaces ────────────────────────────────────────────────────────

  describe('listWorkspaces', () => {
    it('returns empty array when user has no memberships', async () => {
      // listWorkspaces uses innerJoin and resolves at .where() — no .limit()
      const selectChain = {
        from: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      const result = await service.listWorkspaces('user_1');
      expect(result).toEqual([]);
    });

    it('returns workspaces the user belongs to', async () => {
      const fakeWorkspaces = [
        { id: 'ws_1', name: 'WS 1', slug: 'ws-1' },
        { id: 'ws_2', name: 'WS 2', slug: 'ws-2' },
      ];
      const selectChain = {
        from: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue(fakeWorkspaces),
      };
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      const result = await service.listWorkspaces('user_1');
      expect(result).toHaveLength(2);
    });
  });

  // ─── updateWorkspace ───────────────────────────────────────────────────────

  describe('updateWorkspace', () => {
    it('throws NotFoundException when workspace does not exist', async () => {
      const selectChain = makeChain([]);
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      await expect(service.updateWorkspace('nonexistent', { name: 'New' })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('returns existing workspace when no update fields are provided', async () => {
      const fakeWorkspace = { id: 'ws_1', name: 'Old', slug: 'old' };
      const selectChain = makeChain([fakeWorkspace]);
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      const result = await service.updateWorkspace('ws_1', {});
      expect(result).toEqual(fakeWorkspace);
    });

    it('updates name when provided', async () => {
      const fakeWorkspace = { id: 'ws_1', name: 'Old', slug: 'old' };
      const updatedWorkspace = { ...fakeWorkspace, name: 'New Name' };

      // First call: getWorkspace select; subsequent: makeUniqueSlug (if slug provided) + update
      const selectChain = makeChain([fakeWorkspace]);
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      const updateChain = makeChain([updatedWorkspace]);
      vi.mocked(db.update).mockReturnValue(updateChain as never);

      const result = await service.updateWorkspace('ws_1', { name: 'New Name' });
      expect(result).toEqual(updatedWorkspace);
    });

    it('throws BadRequestException when new name is empty string', async () => {
      const fakeWorkspace = { id: 'ws_1', name: 'Old', slug: 'old' };
      const selectChain = makeChain([fakeWorkspace]);
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      await expect(service.updateWorkspace('ws_1', { name: '' })).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ─── assertMembership ─────────────────────────────────────────────────────

  describe('assertMembership', () => {
    it('throws ForbiddenException when user is not a member', async () => {
      const selectChain = makeChain([]);
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      await expect(service.assertMembership('ws_1', 'user_x')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('returns membership when user is a member', async () => {
      const fakeMembership = { id: 'mem_1', userId: 'user_1', workspaceId: 'ws_1', role: 'editor', createdAt: new Date() };
      const selectChain = makeChain([fakeMembership]);
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      const result = await service.assertMembership('ws_1', 'user_1');
      expect(result).toEqual(fakeMembership);
    });
  });

  // ─── inviteMember ─────────────────────────────────────────────────────────

  describe('inviteMember', () => {
    it('throws BadRequestException when role is invalid', async () => {
      await expect(service.inviteMember('ws_1', 'a@b.com', 'superadmin')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws NotFoundException when user email does not exist', async () => {
      const selectChain = makeChain([]);
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      await expect(service.inviteMember('ws_1', 'nobody@x.com', 'editor')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws ConflictException when user is already a member', async () => {
      const fakeUser = { id: 'user_1', email: 'alice@x.com', name: 'Alice', avatarUrl: null };
      const fakeMembership = { id: 'mem_1', userId: 'user_1', workspaceId: 'ws_1', role: 'editor', createdAt: new Date() };

      const selectChain = makeChain([fakeUser]);
      vi.mocked(db.select)
        .mockReturnValueOnce(selectChain as never)  // users lookup
        .mockReturnValueOnce(makeChain([fakeMembership]) as never); // existing membership check

      await expect(service.inviteMember('ws_1', 'alice@x.com', 'editor')).rejects.toThrow(
        ConflictException,
      );
    });

    it('creates and returns new membership on success', async () => {
      const fakeUser = { id: 'user_1', email: 'alice@x.com', name: 'Alice', avatarUrl: null };
      const newMembership = { id: 'mem_2', userId: 'user_1', workspaceId: 'ws_1', role: 'editor', createdAt: new Date() };

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([fakeUser]) as never)   // users lookup
        .mockReturnValueOnce(makeChain([]) as never);           // no existing membership

      const insertChain = makeChain([newMembership]);
      vi.mocked(db.insert).mockReturnValue(insertChain as never);

      const result = await service.inviteMember('ws_1', 'alice@x.com', 'editor');
      expect(result).toEqual(newMembership);
    });
  });

  // ─── updateMemberRole ─────────────────────────────────────────────────────

  describe('updateMemberRole', () => {
    it('throws BadRequestException for invalid role', async () => {
      await expect(
        service.updateMemberRole('ws_1', 'user_1', 'god'),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when member does not exist', async () => {
      const selectChain = makeChain([]);
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      await expect(
        service.updateMemberRole('ws_1', 'user_x', 'editor'),
      ).rejects.toThrow(NotFoundException);
    });

    it('updates role when member exists', async () => {
      const fakeMembership = { id: 'mem_1', userId: 'user_1', workspaceId: 'ws_1', role: 'editor', createdAt: new Date() };
      const selectChain = makeChain([fakeMembership]);
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      const updateChain = {
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.update).mockReturnValue(updateChain as never);

      await expect(service.updateMemberRole('ws_1', 'user_1', 'viewer')).resolves.toBeUndefined();
    });
  });

  // ─── removeMember ─────────────────────────────────────────────────────────

  describe('removeMember', () => {
    it('throws NotFoundException when member does not exist', async () => {
      const selectChain = makeChain([]);
      vi.mocked(db.select).mockReturnValue(selectChain as never);

      await expect(service.removeMember('ws_1', 'user_x')).rejects.toThrow(NotFoundException);
    });

    it('throws ForbiddenException when removing the last owner', async () => {
      const ownerMembership = { id: 'mem_1', userId: 'user_1', workspaceId: 'ws_1', role: 'owner', createdAt: new Date() };
      // ownerCount = 1
      const ownerCountRow = [{ ownerCount: 1 }];

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([ownerMembership]) as never) // first select: get membership
        .mockReturnValueOnce({                                        // second select: count owners
          from: vi.fn().mockReturnThis(),
          where: vi.fn().mockResolvedValue(ownerCountRow),
        } as never);

      await expect(service.removeMember('ws_1', 'user_1')).rejects.toThrow(ForbiddenException);
    });

    it('removes member when not the last owner', async () => {
      const editorMembership = { id: 'mem_2', userId: 'user_2', workspaceId: 'ws_1', role: 'editor', createdAt: new Date() };

      vi.mocked(db.select).mockReturnValueOnce(makeChain([editorMembership]) as never);

      const deleteChain = {
        where: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.delete).mockReturnValue(deleteChain as never);

      await expect(service.removeMember('ws_1', 'user_2')).resolves.toBeUndefined();
      expect(db.delete).toHaveBeenCalled();
    });

    it('removes an owner member when there are multiple owners', async () => {
      const ownerMembership = { id: 'mem_1', userId: 'user_1', workspaceId: 'ws_1', role: 'owner', createdAt: new Date() };
      const ownerCountRow = [{ ownerCount: 2 }]; // two owners → safe to remove one

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([ownerMembership]) as never)
        .mockReturnValueOnce({
          from: vi.fn().mockReturnThis(),
          where: vi.fn().mockResolvedValue(ownerCountRow),
        } as never);

      const deleteChain = { where: vi.fn().mockResolvedValue([]) };
      vi.mocked(db.delete).mockReturnValue(deleteChain as never);

      await expect(service.removeMember('ws_1', 'user_1')).resolves.toBeUndefined();
    });
  });
});

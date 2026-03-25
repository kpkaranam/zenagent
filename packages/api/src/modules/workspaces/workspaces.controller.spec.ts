import 'reflect-metadata';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { WorkspacesController } from './workspaces.controller.js';
import type { WorkspacesService } from './workspaces.service.js';

/**
 * WorkspacesController unit tests.
 * WorkspacesService is provided as a plain mock object.
 */

type MockService = {
  createWorkspace: ReturnType<typeof vi.fn>;
  listWorkspaces: ReturnType<typeof vi.fn>;
  getWorkspace: ReturnType<typeof vi.fn>;
  updateWorkspace: ReturnType<typeof vi.fn>;
  getMembers: ReturnType<typeof vi.fn>;
  inviteMember: ReturnType<typeof vi.fn>;
  updateMemberRole: ReturnType<typeof vi.fn>;
  removeMember: ReturnType<typeof vi.fn>;
  assertMembership: ReturnType<typeof vi.fn>;
  assertRole: ReturnType<typeof vi.fn>;
};

describe('WorkspacesController', () => {
  let controller: WorkspacesController;
  let svc: MockService;

  const fakeAuth = { userId: 'user_1', workspaceId: 'ws_1' };

  beforeEach(() => {
    vi.clearAllMocks();
    svc = {
      createWorkspace: vi.fn(),
      listWorkspaces: vi.fn(),
      getWorkspace: vi.fn(),
      updateWorkspace: vi.fn(),
      getMembers: vi.fn(),
      inviteMember: vi.fn(),
      updateMemberRole: vi.fn(),
      removeMember: vi.fn(),
      assertMembership: vi.fn(),
      assertRole: vi.fn(),
    };
    controller = new WorkspacesController(svc as unknown as WorkspacesService);
  });

  // ─── createWorkspace ──────────────────────────────────────────────────────

  describe('createWorkspace', () => {
    it('throws BadRequestException when name is missing', async () => {
      await expect(
        controller.createWorkspace(fakeAuth, { name: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('delegates to service and returns workspace', async () => {
      const fakeWs = { id: 'ws_1', name: 'Test', slug: 'test' };
      svc.createWorkspace.mockResolvedValue(fakeWs);

      const result = await controller.createWorkspace(fakeAuth, { name: 'Test' });

      expect(svc.createWorkspace).toHaveBeenCalledWith('user_1', { name: 'Test', slug: undefined });
      expect(result).toEqual(fakeWs);
    });
  });

  // ─── listWorkspaces ───────────────────────────────────────────────────────

  describe('listWorkspaces', () => {
    it('returns wrapped data array', async () => {
      const fakeList = [{ id: 'ws_1', name: 'Test' }];
      svc.listWorkspaces.mockResolvedValue(fakeList);

      const result = await controller.listWorkspaces(fakeAuth);

      expect(result).toEqual({ data: fakeList });
      expect(svc.listWorkspaces).toHaveBeenCalledWith('user_1');
    });
  });

  // ─── getWorkspace ─────────────────────────────────────────────────────────

  describe('getWorkspace', () => {
    it('asserts membership before returning workspace', async () => {
      const fakeWs = { id: 'ws_1', name: 'Test', slug: 'test' };
      svc.assertMembership.mockResolvedValue({ role: 'editor' });
      svc.getWorkspace.mockResolvedValue(fakeWs);

      const result = await controller.getWorkspace('ws_1', fakeAuth);

      expect(svc.assertMembership).toHaveBeenCalledWith('ws_1', 'user_1');
      expect(result).toEqual(fakeWs);
    });

    it('propagates ForbiddenException from assertMembership', async () => {
      svc.assertMembership.mockRejectedValue(new ForbiddenException());

      await expect(controller.getWorkspace('ws_1', fakeAuth)).rejects.toThrow(ForbiddenException);
    });
  });

  // ─── updateWorkspace ──────────────────────────────────────────────────────

  describe('updateWorkspace', () => {
    it('asserts role before updating', async () => {
      const fakeWs = { id: 'ws_1', name: 'Updated', slug: 'updated' };
      svc.assertRole.mockResolvedValue(undefined);
      svc.updateWorkspace.mockResolvedValue(fakeWs);

      const result = await controller.updateWorkspace('ws_1', fakeAuth, { name: 'Updated' });

      expect(svc.assertRole).toHaveBeenCalledWith('ws_1', 'user_1', ['owner', 'editor']);
      expect(result).toEqual(fakeWs);
    });
  });

  // ─── getMembers ───────────────────────────────────────────────────────────

  describe('getMembers', () => {
    it('asserts membership and returns member list', async () => {
      const fakeMembers = [
        { userId: 'user_1', email: 'alice@x.com', name: 'Alice', avatarUrl: null, role: 'owner', joinedAt: '2026-01-01T00:00:00.000Z' },
      ];
      svc.assertMembership.mockResolvedValue({ role: 'owner' });
      svc.getMembers.mockResolvedValue(fakeMembers);

      const result = await controller.getMembers('ws_1', fakeAuth);

      expect(svc.assertMembership).toHaveBeenCalledWith('ws_1', 'user_1');
      expect(result).toEqual({ data: fakeMembers });
    });
  });

  // ─── inviteMember ─────────────────────────────────────────────────────────

  describe('inviteMember', () => {
    it('throws BadRequestException when email is missing', async () => {
      await expect(
        controller.inviteMember('ws_1', fakeAuth, { email: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('asserts role and delegates to service', async () => {
      const fakeMembership = { id: 'mem_1', userId: 'user_2', workspaceId: 'ws_1', role: 'editor', createdAt: new Date() };
      svc.assertRole.mockResolvedValue(undefined);
      svc.inviteMember.mockResolvedValue(fakeMembership);

      const result = await controller.inviteMember('ws_1', fakeAuth, {
        email: 'bob@x.com',
        role: 'editor',
      });

      expect(svc.assertRole).toHaveBeenCalledWith('ws_1', 'user_1', ['owner', 'editor']);
      expect(svc.inviteMember).toHaveBeenCalledWith('ws_1', 'bob@x.com', 'editor');
      expect(result).toEqual(fakeMembership);
    });

    it('defaults role to editor when not specified', async () => {
      svc.assertRole.mockResolvedValue(undefined);
      svc.inviteMember.mockResolvedValue({ id: 'mem_2', role: 'editor' });

      await controller.inviteMember('ws_1', fakeAuth, { email: 'bob@x.com' });

      expect(svc.inviteMember).toHaveBeenCalledWith('ws_1', 'bob@x.com', 'editor');
    });
  });

  // ─── updateMemberRole ─────────────────────────────────────────────────────

  describe('updateMemberRole', () => {
    it('throws BadRequestException when role is missing', async () => {
      await expect(
        controller.updateMemberRole('ws_1', 'user_2', fakeAuth, { role: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('asserts owner role and delegates to service', async () => {
      svc.assertRole.mockResolvedValue(undefined);
      svc.updateMemberRole.mockResolvedValue(undefined);

      const result = await controller.updateMemberRole('ws_1', 'user_2', fakeAuth, {
        role: 'viewer',
      });

      expect(svc.assertRole).toHaveBeenCalledWith('ws_1', 'user_1', ['owner']);
      expect(svc.updateMemberRole).toHaveBeenCalledWith('ws_1', 'user_2', 'viewer');
      expect(result).toEqual({ workspaceId: 'ws_1', userId: 'user_2', role: 'viewer' });
    });
  });

  // ─── removeMember ─────────────────────────────────────────────────────────

  describe('removeMember', () => {
    it('asserts owner role and calls removeMember', async () => {
      svc.assertRole.mockResolvedValue(undefined);
      svc.removeMember.mockResolvedValue(undefined);

      await controller.removeMember('ws_1', 'user_2', fakeAuth);

      expect(svc.assertRole).toHaveBeenCalledWith('ws_1', 'user_1', ['owner']);
      expect(svc.removeMember).toHaveBeenCalledWith('ws_1', 'user_2');
    });

    it('propagates error from service (e.g. last owner guard)', async () => {
      svc.assertRole.mockResolvedValue(undefined);
      svc.removeMember.mockRejectedValue(
        new ForbiddenException('Cannot remove the last owner'),
      );

      await expect(
        controller.removeMember('ws_1', 'user_1', fakeAuth),
      ).rejects.toThrow(ForbiddenException);
    });

    it('propagates NotFoundException from service', async () => {
      svc.assertRole.mockResolvedValue(undefined);
      svc.removeMember.mockRejectedValue(new NotFoundException());

      await expect(
        controller.removeMember('ws_1', 'nonexistent', fakeAuth),
      ).rejects.toThrow(NotFoundException);
    });
  });
});

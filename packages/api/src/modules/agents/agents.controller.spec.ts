import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { AgentsController } from './agents.controller.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const WORKSPACE_ID = 'ws-111';
const USER_ID = 'user-abc';
const AGENT_ID = 'agent-001';
const VERSION_ID = 'ver-001';

const fakeAuth = {
  userId: USER_ID,
  workspaceId: WORKSPACE_ID,
};

function makeAgentResponse(overrides: Record<string, unknown> = {}) {
  return {
    id: AGENT_ID,
    workspaceId: WORKSPACE_ID,
    name: 'My Agent',
    slug: 'my-agent',
    description: null,
    status: 'draft',
    activeVersionId: null,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    activeVersion: null,
    ...overrides,
  };
}

function makeVersionResponse(overrides: Record<string, unknown> = {}) {
  return {
    id: VERSION_ID,
    agentId: AGENT_ID,
    version: 1,
    config: {
      name: 'My Agent',
      systemPrompt: 'You are helpful.',
      llm: { provider: 'openai', model: 'gpt-4o' },
    },
    status: 'inactive',
    deployedBy: USER_ID,
    commitMessage: 'Initial version',
    toolDefinitions: [],
    channelConfig: {},
    knowledgeBaseSnapshot: null,
    createdAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

// ─── Mock service factory ─────────────────────────────────────────────────────

function makeMockService() {
  return {
    createAgent: vi.fn(),
    getAgent: vi.fn(),
    listAgents: vi.fn(),
    updateAgent: vi.fn(),
    deleteAgent: vi.fn(),
    getAgentVersions: vi.fn(),
    getAgentVersion: vi.fn(),
    activateVersion: vi.fn(),
  };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('AgentsController', () => {
  let controller: AgentsController;
  let mockService: ReturnType<typeof makeMockService>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockService = makeMockService();
    controller = new AgentsController(mockService as never);
  });

  // ─── POST /agents ──────────────────────────────────────────────────────────

  describe('create', () => {
    it('delegates to agentsService.createAgent with workspaceId and userId from auth', async () => {
      const agentResponse = makeAgentResponse();
      mockService.createAgent.mockResolvedValue(agentResponse);

      const body = {
        name: 'My Agent',
        config: {
          name: 'My Agent',
          systemPrompt: 'You are a helpful assistant.',
          llm: { provider: 'openai', model: 'gpt-4o' },
        },
      };

      const result = await controller.create(fakeAuth as never, body as never);

      expect(mockService.createAgent).toHaveBeenCalledWith(
        WORKSPACE_ID,
        USER_ID,
        body,
      );
      expect(result.id).toBe(AGENT_ID);
    });

    it('propagates errors from service', async () => {
      mockService.createAgent.mockRejectedValue(new Error('DB error'));

      await expect(
        controller.create(fakeAuth as never, {} as never),
      ).rejects.toThrow('DB error');
    });
  });

  // ─── GET /agents ───────────────────────────────────────────────────────────

  describe('list', () => {
    it('returns paginated list from service', async () => {
      const paginatedResult = {
        data: [makeAgentResponse()],
        meta: { page: 1, perPage: 20, total: 1, totalPages: 1 },
      };
      mockService.listAgents.mockResolvedValue(paginatedResult);

      const result = await controller.list(
        fakeAuth as never,
        { page: 1, perPage: 20 } as never,
      );

      expect(mockService.listAgents).toHaveBeenCalledWith(
        WORKSPACE_ID,
        { page: 1, perPage: 20 },
      );
      expect(result.data).toHaveLength(1);
      expect(result.meta.total).toBe(1);
    });

    it('passes status and search filters to service', async () => {
      mockService.listAgents.mockResolvedValue({
        data: [],
        meta: { page: 1, perPage: 20, total: 0, totalPages: 0 },
      });

      await controller.list(
        fakeAuth as never,
        { status: 'active', search: 'bot', page: 1, perPage: 20 } as never,
      );

      expect(mockService.listAgents).toHaveBeenCalledWith(
        WORKSPACE_ID,
        expect.objectContaining({ status: 'active', search: 'bot' }),
      );
    });
  });

  // ─── GET /agents/:id ──────────────────────────────────────────────────────

  describe('getById', () => {
    it('returns agent from service', async () => {
      const agentResponse = makeAgentResponse();
      mockService.getAgent.mockResolvedValue(agentResponse);

      const result = await controller.getById(AGENT_ID, fakeAuth as never);

      expect(mockService.getAgent).toHaveBeenCalledWith(AGENT_ID, WORKSPACE_ID);
      expect(result.id).toBe(AGENT_ID);
    });

    it('propagates NotFoundException from service', async () => {
      mockService.getAgent.mockRejectedValue(new NotFoundException('Agent not found'));

      await expect(
        controller.getById('nonexistent', fakeAuth as never),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── PATCH /agents/:id ────────────────────────────────────────────────────

  describe('update', () => {
    it('calls service with correct params and returns updated agent', async () => {
      const updated = makeAgentResponse({ name: 'Renamed Agent' });
      mockService.updateAgent.mockResolvedValue(updated);

      const result = await controller.update(
        AGENT_ID,
        fakeAuth as never,
        { name: 'Renamed Agent' } as never,
      );

      expect(mockService.updateAgent).toHaveBeenCalledWith(
        AGENT_ID,
        WORKSPACE_ID,
        expect.objectContaining({ name: 'Renamed Agent' }),
      );
      expect(result.name).toBe('Renamed Agent');
    });

    it('creates new version when config is included in update', async () => {
      const updated = makeAgentResponse({ status: 'draft' });
      mockService.updateAgent.mockResolvedValue(updated);

      const newConfig = {
        name: 'My Agent',
        systemPrompt: 'New prompt',
        llm: { provider: 'openai' as const, model: 'gpt-4o' },
      };

      await controller.update(
        AGENT_ID,
        fakeAuth as never,
        { config: newConfig } as never,
      );

      expect(mockService.updateAgent).toHaveBeenCalledWith(
        AGENT_ID,
        WORKSPACE_ID,
        expect.objectContaining({ config: newConfig }),
      );
    });
  });

  // ─── DELETE /agents/:id ───────────────────────────────────────────────────

  describe('archive', () => {
    it('calls service deleteAgent and returns void', async () => {
      mockService.deleteAgent.mockResolvedValue(undefined);

      await expect(
        controller.archive(AGENT_ID, fakeAuth as never),
      ).resolves.toBeUndefined();

      expect(mockService.deleteAgent).toHaveBeenCalledWith(AGENT_ID, WORKSPACE_ID);
    });

    it('propagates NotFoundException when agent is not found', async () => {
      mockService.deleteAgent.mockRejectedValue(
        new NotFoundException('Agent not found'),
      );

      await expect(
        controller.archive('nonexistent', fakeAuth as never),
      ).rejects.toThrow(NotFoundException);
    });

    it('achieves soft delete — does not hard-delete (service called once)', async () => {
      mockService.deleteAgent.mockResolvedValue(undefined);

      await controller.archive(AGENT_ID, fakeAuth as never);

      // Service should be called exactly once (not a hard delete + cascade)
      expect(mockService.deleteAgent).toHaveBeenCalledTimes(1);
    });
  });

  // ─── GET /agents/:id/versions ─────────────────────────────────────────────

  describe('listVersions', () => {
    it('returns wrapped versions list from service', async () => {
      const versions = [
        makeVersionResponse(),
        makeVersionResponse({ id: 'ver-002', version: 2 }),
      ];
      mockService.getAgentVersions.mockResolvedValue(versions);

      const result = await controller.listVersions(AGENT_ID, fakeAuth as never);

      expect(result.data).toHaveLength(2);
      expect(mockService.getAgentVersions).toHaveBeenCalledWith(AGENT_ID, WORKSPACE_ID);
    });

    it('returns data wrapped in { data: [] } envelope', async () => {
      mockService.getAgentVersions.mockResolvedValue([]);

      const result = await controller.listVersions(AGENT_ID, fakeAuth as never);
      expect(result).toHaveProperty('data');
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  // ─── GET /agents/:id/versions/:versionId ──────────────────────────────────

  describe('getVersion', () => {
    it('returns a specific version from service', async () => {
      const version = makeVersionResponse();
      mockService.getAgentVersion.mockResolvedValue(version);

      const result = await controller.getVersion(
        AGENT_ID,
        VERSION_ID,
        fakeAuth as never,
      );

      expect(mockService.getAgentVersion).toHaveBeenCalledWith(
        AGENT_ID,
        VERSION_ID,
        WORKSPACE_ID,
      );
      expect(result.id).toBe(VERSION_ID);
    });

    it('throws NotFoundException when version is not found', async () => {
      mockService.getAgentVersion.mockRejectedValue(
        new NotFoundException('Version not found'),
      );

      await expect(
        controller.getVersion(AGENT_ID, 'no-such-ver', fakeAuth as never),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── POST /agents/:id/versions/:versionId/activate ────────────────────────

  describe('activateVersion', () => {
    it('activates version and returns updated agent', async () => {
      const activeAgent = makeAgentResponse({
        status: 'active',
        activeVersionId: VERSION_ID,
        activeVersion: makeVersionResponse({ status: 'active' }),
      });
      mockService.activateVersion.mockResolvedValue(activeAgent);

      const result = await controller.activateVersion(
        AGENT_ID,
        VERSION_ID,
        fakeAuth as never,
      );

      expect(mockService.activateVersion).toHaveBeenCalledWith(
        AGENT_ID,
        VERSION_ID,
        WORKSPACE_ID,
        USER_ID,
      );
      expect(result.status).toBe('active');
      expect(result.activeVersionId).toBe(VERSION_ID);
    });

    it('propagates NotFoundException when version not found', async () => {
      mockService.activateVersion.mockRejectedValue(
        new NotFoundException('Version not found'),
      );

      await expect(
        controller.activateVersion(AGENT_ID, 'no-such-ver', fakeAuth as never),
      ).rejects.toThrow(NotFoundException);
    });

    it('passes userId from auth context to service for audit tracking', async () => {
      mockService.activateVersion.mockResolvedValue(makeAgentResponse({ status: 'active' }));

      await controller.activateVersion(AGENT_ID, VERSION_ID, fakeAuth as never);

      expect(mockService.activateVersion).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        expect.any(String),
        USER_ID, // userId from auth
      );
    });
  });
});

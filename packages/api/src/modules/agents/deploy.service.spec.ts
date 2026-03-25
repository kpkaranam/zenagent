import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Module mocks (must precede all imports) ──────────────────────────────────

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((_col, _val) => ({ type: 'eq', _col, _val })),
  and: vi.fn((...args) => ({ type: 'and', args })),
  desc: vi.fn((_col) => ({ type: 'desc', _col })),
  sql: Object.assign(
    vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
      type: 'sql',
      strings,
      values,
    })),
    { raw: vi.fn() },
  ),
}));

vi.mock('@zenagent/db', () => ({
  createDb: vi.fn(() => ({
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  })),
  agents: {
    id: 'id',
    workspaceId: 'workspaceId',
    name: 'name',
    slug: 'slug',
    description: 'description',
    status: 'status',
    activeVersionId: 'activeVersionId',
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
  },
  agentVersions: {
    id: 'id',
    agentId: 'agentId',
    version: 'version',
    config: 'config',
    status: 'status',
    deployedBy: 'deployedBy',
    commitMessage: 'commitMessage',
    createdAt: 'createdAt',
  },
}));

import { createDb } from '@zenagent/db';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { DeployService } from './deploy.service.js';
import type { AuditService } from '../audit/audit.service.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const WORKSPACE_ID = 'ws-111';
const USER_ID = 'user-abc';
const AGENT_ID = 'agent-001';
const VERSION_ID_1 = 'ver-001';
const VERSION_ID_2 = 'ver-002';

// ─── Factories ────────────────────────────────────────────────────────────────

function makeAgent(overrides: Record<string, unknown> = {}) {
  return {
    id: AGENT_ID,
    workspaceId: WORKSPACE_ID,
    name: 'My Agent',
    slug: 'my-agent',
    description: null,
    status: 'draft',
    activeVersionId: null,
    createdAt: new Date('2024-01-01T00:00:00Z'),
    updatedAt: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  };
}

function makeVersion(overrides: Record<string, unknown> = {}) {
  return {
    id: VERSION_ID_1,
    agentId: AGENT_ID,
    version: 1,
    config: { name: 'My Agent', systemPrompt: 'You are helpful.', llm: { provider: 'openai', model: 'gpt-4o' } },
    status: 'inactive',
    deployedBy: null,
    commitMessage: null,
    toolDefinitions: [],
    channelConfig: {},
    knowledgeBaseSnapshot: null,
    createdAt: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  };
}

/**
 * Build a Drizzle-style query chain mock that resolves to `resolved`.
 * Every method returns the same chain instance so arbitrary call sequences
 * (e.g. .select().from().where().limit()) work without extra setup.
 */
function makeChain(resolved: unknown[] = []) {
  function buildChain(): Record<string, unknown> {
    const c: Record<string, unknown> = {
      then: (onFulfilled: (v: unknown[]) => unknown, onRejected?: (e: unknown) => unknown) =>
        Promise.resolve(resolved).then(onFulfilled, onRejected),
      catch: (onRejected: (e: unknown) => unknown) => Promise.resolve(resolved).catch(onRejected),
    };

    const methods = ['from', 'where', 'innerJoin', 'limit', 'offset', 'orderBy', 'values', 'returning', 'set'];
    for (const m of methods) {
      c[m] = vi.fn().mockReturnValue(c);
    }

    // `returning` resolves directly — it terminates insert/update chains
    (c['returning'] as ReturnType<typeof vi.fn>).mockResolvedValue(resolved);

    return c;
  }

  return buildChain();
}

/** Mock AuditService that records calls without hitting the DB. */
function makeMockAuditService(): AuditService {
  return {
    log: vi.fn().mockResolvedValue(undefined),
    query: vi.fn(),
    getRecentActivity: vi.fn(),
  } as unknown as AuditService;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('DeployService', () => {
  let service: DeployService;
  let db: ReturnType<typeof createDb>;
  let auditService: AuditService;

  beforeEach(() => {
    vi.clearAllMocks();
    auditService = makeMockAuditService();
    service = new DeployService(auditService);
    const createDbMock = vi.mocked(createDb);
    db = createDbMock.mock.results[createDbMock.mock.results.length - 1]
      ?.value as ReturnType<typeof createDb>;
  });

  // ─── getAgentUrl ──────────────────────────────────────────────────────────

  describe('getAgentUrl', () => {
    it('returns a valid HTTPS URL for the agent chat endpoint', () => {
      const url = service.getAgentUrl(AGENT_ID);
      expect(url).toBe(`https://api.zenagent.dev/agents/${AGENT_ID}/chat`);
    });
  });

  // ─── deploy ───────────────────────────────────────────────────────────────

  describe('deploy', () => {
    it('deploys latest version by default when no versionId is provided', async () => {
      const agent = makeAgent();
      const latestVersion = makeVersion({ id: VERSION_ID_2, version: 2 });
      const activatedVersion = makeVersion({ id: VERSION_ID_2, version: 2, status: 'active', deployedBy: USER_ID });

      // agent lookup
      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);
      // latest version (desc order)
      vi.mocked(db.select).mockReturnValueOnce(makeChain([latestVersion]) as never);
      // deactivate all versions
      vi.mocked(db.update).mockReturnValueOnce(makeChain([]) as never);
      // activate target version
      vi.mocked(db.update).mockReturnValueOnce(makeChain([activatedVersion]) as never);
      // update agent record
      vi.mocked(db.update).mockReturnValueOnce(makeChain([makeAgent({ status: 'active', activeVersionId: VERSION_ID_2 })]) as never);

      const result = await service.deploy(AGENT_ID, WORKSPACE_ID, USER_ID);

      expect(result.versionId).toBe(VERSION_ID_2);
      expect(result.version).toBe(2);
      expect(result.url).toBe(`https://api.zenagent.dev/agents/${AGENT_ID}/chat`);
    });

    it('deploys a specific version when versionId is provided', async () => {
      const agent = makeAgent();
      const specificVersion = makeVersion({ id: VERSION_ID_1, version: 1 });
      const activatedVersion = makeVersion({ id: VERSION_ID_1, version: 1, status: 'active', deployedBy: USER_ID });

      // agent lookup
      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);
      // specific version lookup
      vi.mocked(db.select).mockReturnValueOnce(makeChain([specificVersion]) as never);
      // deactivate all
      vi.mocked(db.update).mockReturnValueOnce(makeChain([]) as never);
      // activate specific version
      vi.mocked(db.update).mockReturnValueOnce(makeChain([activatedVersion]) as never);
      // update agent
      vi.mocked(db.update).mockReturnValueOnce(makeChain([makeAgent({ status: 'active', activeVersionId: VERSION_ID_1 })]) as never);

      const result = await service.deploy(AGENT_ID, WORKSPACE_ID, USER_ID, { versionId: VERSION_ID_1 });

      expect(result.versionId).toBe(VERSION_ID_1);
      expect(result.version).toBe(1);
    });

    it('sets agent status to active after deploy', async () => {
      const agent = makeAgent();
      const latestVersion = makeVersion({ id: VERSION_ID_1, version: 1 });
      const activatedVersion = makeVersion({ id: VERSION_ID_1, version: 1, status: 'active', deployedBy: USER_ID });

      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);
      vi.mocked(db.select).mockReturnValueOnce(makeChain([latestVersion]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([activatedVersion]) as never);
      const agentUpdateChain = makeChain([makeAgent({ status: 'active' })]);
      vi.mocked(db.update).mockReturnValueOnce(agentUpdateChain as never);

      await service.deploy(AGENT_ID, WORKSPACE_ID, USER_ID);

      // Third update call should set agent status to 'active'
      expect(db.update).toHaveBeenCalledTimes(3);
    });

    it('deactivates previously active version before deploying new version', async () => {
      const agent = makeAgent({ status: 'active', activeVersionId: VERSION_ID_1 });
      const latestVersion = makeVersion({ id: VERSION_ID_2, version: 2 });
      const activatedVersion = makeVersion({ id: VERSION_ID_2, version: 2, status: 'active' });

      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);
      vi.mocked(db.select).mockReturnValueOnce(makeChain([latestVersion]) as never);
      const deactivateChain = makeChain([]);
      vi.mocked(db.update).mockReturnValueOnce(deactivateChain as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([activatedVersion]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([]) as never);

      await service.deploy(AGENT_ID, WORKSPACE_ID, USER_ID);

      // First update must be to deactivate all, second to activate target
      expect(db.update).toHaveBeenCalledTimes(3);
    });

    it('returns a valid agent URL after deploy', async () => {
      const agent = makeAgent();
      const latestVersion = makeVersion({ id: VERSION_ID_1, version: 1 });
      const activatedVersion = makeVersion({ id: VERSION_ID_1, version: 1, status: 'active' });

      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);
      vi.mocked(db.select).mockReturnValueOnce(makeChain([latestVersion]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([activatedVersion]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([]) as never);

      const result = await service.deploy(AGENT_ID, WORKSPACE_ID, USER_ID);

      expect(result.url).toMatch(/^https:\/\/api\.zenagent\.dev\/agents\/.+\/chat$/);
    });

    it('logs an audit event on successful deploy', async () => {
      const agent = makeAgent();
      const latestVersion = makeVersion({ id: VERSION_ID_1, version: 1 });
      const activatedVersion = makeVersion({ id: VERSION_ID_1, version: 1, status: 'active', deployedBy: USER_ID });

      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);
      vi.mocked(db.select).mockReturnValueOnce(makeChain([latestVersion]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([activatedVersion]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([]) as never);

      await service.deploy(AGENT_ID, WORKSPACE_ID, USER_ID);

      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'agent.deployed',
          resourceType: 'agent',
          resourceId: AGENT_ID,
          userId: USER_ID,
          workspaceId: WORKSPACE_ID,
        }),
      );
    });

    it('throws NotFoundException when deploying non-existent agent', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.deploy('nonexistent', WORKSPACE_ID, USER_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException when deploying an archived agent', async () => {
      const archivedAgent = makeAgent({ status: 'archived' });

      vi.mocked(db.select).mockReturnValueOnce(makeChain([archivedAgent]) as never);

      await expect(
        service.deploy(AGENT_ID, WORKSPACE_ID, USER_ID),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when specified versionId does not exist', async () => {
      const agent = makeAgent();

      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.deploy(AGENT_ID, WORKSPACE_ID, USER_ID, { versionId: 'nonexistent-ver' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── rollback ─────────────────────────────────────────────────────────────

  describe('rollback', () => {
    it('rolls back to a previous version and returns version numbers', async () => {
      const agent = makeAgent({ status: 'active', activeVersionId: VERSION_ID_2 });
      const currentVersion = makeVersion({ id: VERSION_ID_2, version: 2, status: 'active' });
      const targetVersion = makeVersion({ id: VERSION_ID_1, version: 1, status: 'inactive' });
      const activatedVersion = makeVersion({ id: VERSION_ID_1, version: 1, status: 'active', deployedBy: USER_ID });

      // agent lookup
      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);
      // current active version lookup
      vi.mocked(db.select).mockReturnValueOnce(makeChain([currentVersion]) as never);
      // target version lookup
      vi.mocked(db.select).mockReturnValueOnce(makeChain([targetVersion]) as never);
      // deactivate all
      vi.mocked(db.update).mockReturnValueOnce(makeChain([]) as never);
      // activate target
      vi.mocked(db.update).mockReturnValueOnce(makeChain([activatedVersion]) as never);
      // update agent
      vi.mocked(db.update).mockReturnValueOnce(makeChain([]) as never);

      const result = await service.rollback(AGENT_ID, WORKSPACE_ID, USER_ID, 1);

      expect(result.previousVersion).toBe(2);
      expect(result.rolledBackTo).toBe(1);
      expect(result.versionId).toBe(VERSION_ID_1);
    });

    it('deactivates the current version during rollback', async () => {
      const agent = makeAgent({ status: 'active', activeVersionId: VERSION_ID_2 });
      const currentVersion = makeVersion({ id: VERSION_ID_2, version: 2, status: 'active' });
      const targetVersion = makeVersion({ id: VERSION_ID_1, version: 1, status: 'inactive' });
      const activatedVersion = makeVersion({ id: VERSION_ID_1, version: 1, status: 'active', deployedBy: USER_ID });

      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);
      vi.mocked(db.select).mockReturnValueOnce(makeChain([currentVersion]) as never);
      vi.mocked(db.select).mockReturnValueOnce(makeChain([targetVersion]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([activatedVersion]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([]) as never);

      await service.rollback(AGENT_ID, WORKSPACE_ID, USER_ID, 1);

      // 3 updates: deactivate all, activate target, update agent
      expect(db.update).toHaveBeenCalledTimes(3);
    });

    it('throws NotFoundException when rolling back to a non-existent version', async () => {
      const agent = makeAgent({ status: 'active', activeVersionId: VERSION_ID_2 });
      const currentVersion = makeVersion({ id: VERSION_ID_2, version: 2, status: 'active' });

      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);
      vi.mocked(db.select).mockReturnValueOnce(makeChain([currentVersion]) as never);
      // target version not found
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.rollback(AGENT_ID, WORKSPACE_ID, USER_ID, 999),
      ).rejects.toThrow(NotFoundException);
    });

    it('logs an audit event on successful rollback', async () => {
      const agent = makeAgent({ status: 'active', activeVersionId: VERSION_ID_2 });
      const currentVersion = makeVersion({ id: VERSION_ID_2, version: 2, status: 'active' });
      const targetVersion = makeVersion({ id: VERSION_ID_1, version: 1, status: 'inactive' });
      const activatedVersion = makeVersion({ id: VERSION_ID_1, version: 1, status: 'active', deployedBy: USER_ID });

      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);
      vi.mocked(db.select).mockReturnValueOnce(makeChain([currentVersion]) as never);
      vi.mocked(db.select).mockReturnValueOnce(makeChain([targetVersion]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([activatedVersion]) as never);
      vi.mocked(db.update).mockReturnValueOnce(makeChain([]) as never);

      await service.rollback(AGENT_ID, WORKSPACE_ID, USER_ID, 1);

      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'agent.rolled_back',
          resourceType: 'agent',
          resourceId: AGENT_ID,
        }),
      );
    });
  });

  // ─── getDeploymentStatus ──────────────────────────────────────────────────

  describe('getDeploymentStatus', () => {
    it('returns deployed status when agent is active', async () => {
      const agent = makeAgent({ status: 'active', activeVersionId: VERSION_ID_1 });
      const activeVersion = makeVersion({ id: VERSION_ID_1, version: 1, status: 'active', deployedBy: USER_ID });

      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);
      vi.mocked(db.select).mockReturnValueOnce(makeChain([activeVersion]) as never);

      const result = await service.getDeploymentStatus(AGENT_ID, WORKSPACE_ID);

      expect(result.status).toBe('deployed');
      expect(result.activeVersion).toBe(1);
      expect(result.url).toBe(`https://api.zenagent.dev/agents/${AGENT_ID}/chat`);
    });

    it('returns draft status when agent is in draft state', async () => {
      const agent = makeAgent({ status: 'draft', activeVersionId: null });

      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);

      const result = await service.getDeploymentStatus(AGENT_ID, WORKSPACE_ID);

      expect(result.status).toBe('draft');
      expect(result.activeVersion).toBeUndefined();
      expect(result.url).toBeUndefined();
    });

    it('throws NotFoundException when agent does not exist', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.getDeploymentStatus('nonexistent', WORKSPACE_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── getDeploymentHistory ─────────────────────────────────────────────────

  describe('getDeploymentHistory', () => {
    it('returns deployment history ordered by version descending (newest first)', async () => {
      const agent = makeAgent({ status: 'active' });
      const v1 = makeVersion({ id: VERSION_ID_1, version: 1, deployedBy: USER_ID, status: 'inactive' });
      const v2 = makeVersion({ id: VERSION_ID_2, version: 2, deployedBy: USER_ID, status: 'active' });

      // agent ownership check
      vi.mocked(db.select).mockReturnValueOnce(makeChain([{ id: AGENT_ID }]) as never);
      // history rows (already ordered by the DB mock; we return v2 first)
      vi.mocked(db.select).mockReturnValueOnce(makeChain([v2, v1]) as never);

      const result = await service.getDeploymentHistory(AGENT_ID, WORKSPACE_ID);

      expect(result).toHaveLength(2);
      expect(result[0].version).toBe(2);
      expect(result[1].version).toBe(1);
    });

    it('throws NotFoundException when agent does not exist', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.getDeploymentHistory('nonexistent', WORKSPACE_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('respects limit and offset options', async () => {
      const agent = makeAgent({ status: 'active' });
      const v1 = makeVersion({ id: VERSION_ID_1, version: 1, deployedBy: USER_ID });

      vi.mocked(db.select).mockReturnValueOnce(makeChain([{ id: AGENT_ID }]) as never);
      vi.mocked(db.select).mockReturnValueOnce(makeChain([v1]) as never);

      const result = await service.getDeploymentHistory(AGENT_ID, WORKSPACE_ID, { limit: 1, offset: 1 });

      expect(result).toHaveLength(1);
    });
  });
});

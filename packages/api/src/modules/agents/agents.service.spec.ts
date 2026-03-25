import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Module mocks (must precede all imports) ──────────────────────────────────

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((_col, _val) => ({ type: 'eq', _col, _val })),
  and: vi.fn((...args) => ({ type: 'and', args })),
  ilike: vi.fn((_col, _val) => ({ type: 'ilike', _col, _val })),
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
import { NotFoundException, ConflictException } from '@nestjs/common';
import { AgentsService } from './agents.service.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const WORKSPACE_ID = 'ws-111';
const OTHER_WORKSPACE_ID = 'ws-999';
const USER_ID = 'user-abc';
const AGENT_ID = 'agent-001';
const VERSION_ID = 'ver-001';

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
    id: VERSION_ID,
    agentId: AGENT_ID,
    version: 1,
    config: makeConfig(),
    status: 'inactive',
    deployedBy: USER_ID,
    commitMessage: 'Initial version',
    toolDefinitions: [],
    channelConfig: {},
    knowledgeBaseSnapshot: null,
    createdAt: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  };
}

function makeConfig() {
  return {
    name: 'My Agent',
    systemPrompt: 'You are a helpful assistant.',
    llm: { provider: 'openai', model: 'gpt-4o' },
  };
}

function makeCreateDto(overrides: Record<string, unknown> = {}) {
  return {
    name: 'My Agent',
    config: makeConfig(),
    ...overrides,
  };
}

/**
 * Build a Drizzle-style query chain mock.
 * The chain is a fully-recursive thenable structure: every method returns
 * the same chain so arbitrary call sequences work. Awaiting the chain
 * (or any sub-chain) resolves to `resolved`.
 */
function makeChain(resolved: unknown[] = []) {
  // We use a function that creates a recursive thenable chain object.
  function buildChain(): Record<string, unknown> {
    const c: Record<string, unknown> = {
      then: (
        onFulfilled: (v: unknown[]) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) => Promise.resolve(resolved).then(onFulfilled, onRejected),
      catch: (onRejected: (e: unknown) => unknown) =>
        Promise.resolve(resolved).catch(onRejected),
    };

    const methods = [
      'from', 'where', 'innerJoin', 'limit', 'offset',
      'orderBy', 'values', 'returning', 'set',
    ];

    for (const m of methods) {
      c[m] = vi.fn().mockReturnValue(c);
    }

    // `returning` should resolve directly as it ends insert/update chains
    (c['returning'] as ReturnType<typeof vi.fn>).mockResolvedValue(resolved);

    return c;
  }

  return buildChain();
}

/**
 * A chain where resolution happens at .where() itself (no .limit() call),
 * e.g. for count queries.
 */
function makeCountChain(countValue: number) {
  return {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockResolvedValue([{ total: countValue, maxVersion: countValue }]),
  };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('AgentsService', () => {
  let service: AgentsService;
  let db: ReturnType<typeof createDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AgentsService();
    const createDbMock = vi.mocked(createDb);
    db = createDbMock.mock.results[createDbMock.mock.results.length - 1]
      ?.value as ReturnType<typeof createDb>;
  });

  // ─── generateSlug ──────────────────────────────────────────────────────────

  describe('generateSlug', () => {
    it('lowercases and replaces spaces with hyphens', () => {
      expect(service.generateSlug('My Agent')).toBe('my-agent');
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

  // ─── createAgent ──────────────────────────────────────────────────────────

  describe('createAgent', () => {
    it('creates agent with valid config and returns formatted record', async () => {
      const agent = makeAgent();
      const version = makeVersion();

      // slug uniqueness check — no conflict
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);
      // agent insert
      vi.mocked(db.insert).mockReturnValueOnce(makeChain([agent]) as never);
      // version insert
      vi.mocked(db.insert).mockReturnValueOnce(makeChain([version]) as never);

      const result = await service.createAgent(WORKSPACE_ID, USER_ID, makeCreateDto() as never);

      expect(result.id).toBe(AGENT_ID);
      expect(result.name).toBe('My Agent');
      expect(result.slug).toBe('my-agent');
      expect(result.status).toBe('draft');
      expect(result.workspaceId).toBe(WORKSPACE_ID);
      expect(db.insert).toHaveBeenCalledTimes(2);
    });

    it('auto-generates slug from name', async () => {
      const agent = makeAgent({ name: 'Customer Support Bot', slug: 'customer-support-bot' });
      const version = makeVersion();

      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);
      vi.mocked(db.insert)
        .mockReturnValueOnce(makeChain([agent]) as never)
        .mockReturnValueOnce(makeChain([version]) as never);

      const result = await service.createAgent(
        WORKSPACE_ID,
        USER_ID,
        makeCreateDto({ name: 'Customer Support Bot' }) as never,
      );

      expect(result.slug).toBe('customer-support-bot');
    });

    it('appends numeric suffix when slug conflicts within workspace', async () => {
      // First slug check: conflict exists → try with suffix
      const conflictingAgent = makeAgent({ slug: 'my-agent' });
      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([conflictingAgent]) as never) // 'my-agent' taken
        .mockReturnValueOnce(makeChain([]) as never);                // 'my-agent-1' free

      const agent = makeAgent({ slug: 'my-agent-1' });
      const version = makeVersion();
      vi.mocked(db.insert)
        .mockReturnValueOnce(makeChain([agent]) as never)
        .mockReturnValueOnce(makeChain([version]) as never);

      const result = await service.createAgent(WORKSPACE_ID, USER_ID, makeCreateDto() as never);
      expect(result.slug).toBe('my-agent-1');
    });

    it('creates initial version with version number 1', async () => {
      const agent = makeAgent();
      const version = makeVersion({ version: 1 });

      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);
      vi.mocked(db.insert)
        .mockReturnValueOnce(makeChain([agent]) as never)
        .mockReturnValueOnce(makeChain([version]) as never);

      const result = await service.createAgent(WORKSPACE_ID, USER_ID, makeCreateDto() as never);
      expect(result.activeVersion?.version).toBe(1);
    });
  });

  // ─── getAgent ─────────────────────────────────────────────────────────────

  describe('getAgent', () => {
    it('returns agent with active version when activeVersionId is set', async () => {
      const activeVersionId = 'ver-active';
      const agent = makeAgent({ activeVersionId, status: 'active' });
      const version = makeVersion({ id: activeVersionId, status: 'active' });

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([agent]) as never) // agent lookup
        .mockReturnValueOnce(makeChain([version]) as never); // version lookup

      const result = await service.getAgent(AGENT_ID, WORKSPACE_ID);

      expect(result.id).toBe(AGENT_ID);
      expect(result.activeVersion?.id).toBe(activeVersionId);
      expect(result.activeVersion?.status).toBe('active');
    });

    it('returns agent with null activeVersion when no active version is set', async () => {
      const agent = makeAgent();
      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);

      const result = await service.getAgent(AGENT_ID, WORKSPACE_ID);
      expect(result.activeVersion).toBeNull();
    });

    it('throws NotFoundException when agent does not exist', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(service.getAgent('nonexistent', WORKSPACE_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws NotFoundException when agent belongs to a different workspace', async () => {
      // Workspace isolation: db query scoped by workspaceId returns empty
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(service.getAgent(AGENT_ID, OTHER_WORKSPACE_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ─── listAgents ───────────────────────────────────────────────────────────

  describe('listAgents', () => {
    it('returns paginated list with default page=1 and perPage=20', async () => {
      const agentRows = [makeAgent(), makeAgent({ id: 'agent-002', slug: 'agent-2' })];

      vi.mocked(db.select)
        .mockReturnValueOnce(makeCountChain(2) as never) // count query
        .mockReturnValueOnce(makeChain(agentRows) as never); // data query

      const result = await service.listAgents(WORKSPACE_ID);

      expect(result.data).toHaveLength(2);
      expect(result.meta.page).toBe(1);
      expect(result.meta.perPage).toBe(20);
      expect(result.meta.total).toBe(2);
      expect(result.meta.totalPages).toBe(1);
    });

    it('filters by status when provided', async () => {
      const activeAgent = makeAgent({ status: 'active' });

      vi.mocked(db.select)
        .mockReturnValueOnce(makeCountChain(1) as never)
        .mockReturnValueOnce(makeChain([activeAgent]) as never);

      const result = await service.listAgents(WORKSPACE_ID, {
        status: 'active',
        page: 1,
        perPage: 20,
      });

      expect(result.data).toHaveLength(1);
      expect(result.data[0].status).toBe('active');
    });

    it('searches by name (ilike) when search is provided', async () => {
      const matchingAgent = makeAgent({ name: 'Support Bot' });

      vi.mocked(db.select)
        .mockReturnValueOnce(makeCountChain(1) as never)
        .mockReturnValueOnce(makeChain([matchingAgent]) as never);

      const result = await service.listAgents(WORKSPACE_ID, {
        search: 'support',
        page: 1,
        perPage: 20,
      });

      expect(result.data).toHaveLength(1);
      expect(result.data[0].name).toBe('Support Bot');
    });

    it('respects custom page and perPage parameters', async () => {
      const agentRows = [makeAgent()];

      vi.mocked(db.select)
        .mockReturnValueOnce(makeCountChain(50) as never)
        .mockReturnValueOnce(makeChain(agentRows) as never);

      const result = await service.listAgents(WORKSPACE_ID, { page: 3, perPage: 10 });

      expect(result.meta.page).toBe(3);
      expect(result.meta.perPage).toBe(10);
      expect(result.meta.total).toBe(50);
      expect(result.meta.totalPages).toBe(5);
    });

    it('returns empty list when workspace has no agents', async () => {
      vi.mocked(db.select)
        .mockReturnValueOnce(makeCountChain(0) as never)
        .mockReturnValueOnce(makeChain([]) as never);

      const result = await service.listAgents(WORKSPACE_ID);

      expect(result.data).toHaveLength(0);
      expect(result.meta.total).toBe(0);
    });
  });

  // ─── updateAgent ──────────────────────────────────────────────────────────

  describe('updateAgent', () => {
    it('updates metadata only without creating a new version', async () => {
      const agent = makeAgent();
      const updatedAgent = makeAgent({ name: 'Updated Name', slug: 'updated-name' });

      // existing agent check
      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);
      // makeUniqueSlug — check 'updated-name' is free
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);
      // agent update
      vi.mocked(db.update).mockReturnValueOnce(makeChain([updatedAgent]) as never);

      const result = await service.updateAgent(AGENT_ID, WORKSPACE_ID, { name: 'Updated Name' });

      expect(result.name).toBe('Updated Name');
      // No new version created (db.insert not called)
      expect(db.insert).not.toHaveBeenCalled();
    });

    it('creates new version when config changes', async () => {
      const agent = makeAgent();
      const newVersionRow = makeVersion({ id: 'ver-002', version: 2 });
      const updatedAgent = makeAgent();

      // existing agent check
      vi.mocked(db.select).mockReturnValueOnce(makeChain([agent]) as never);
      // max version query (count-style)
      vi.mocked(db.select).mockReturnValueOnce(makeCountChain(1) as never);
      // new version insert
      vi.mocked(db.insert).mockReturnValueOnce(makeChain([newVersionRow]) as never);
      // agent update
      vi.mocked(db.update).mockReturnValueOnce(makeChain([updatedAgent]) as never);
      // active version fetch (agent.activeVersionId is null)
      // no additional select needed

      const newConfig = {
        name: 'My Agent',
        systemPrompt: 'Updated prompt',
        llm: { provider: 'openai' as const, model: 'gpt-4o' },
      };

      const result = await service.updateAgent(AGENT_ID, WORKSPACE_ID, {
        config: newConfig,
      });

      expect(db.insert).toHaveBeenCalledTimes(1);
      expect(result).toBeDefined();
    });

    it('throws NotFoundException when agent does not exist', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.updateAgent('nonexistent', WORKSPACE_ID, { name: 'New Name' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('enforces workspace isolation — cannot update agent in another workspace', async () => {
      // db returns empty when filtering by wrong workspaceId
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.updateAgent(AGENT_ID, OTHER_WORKSPACE_ID, { name: 'Hijack' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── deleteAgent ──────────────────────────────────────────────────────────

  describe('deleteAgent', () => {
    it('soft-deletes agent by setting status to archived', async () => {
      const agent = makeAgent();

      vi.mocked(db.select).mockReturnValueOnce(makeChain([{ id: agent.id }]) as never);
      const updateChain = makeChain([makeAgent({ status: 'archived' })]);
      vi.mocked(db.update).mockReturnValueOnce(updateChain as never);

      await expect(service.deleteAgent(AGENT_ID, WORKSPACE_ID)).resolves.toBeUndefined();
      expect(db.update).toHaveBeenCalledTimes(1);
    });

    it('throws NotFoundException when agent does not exist', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(service.deleteAgent('nonexistent', WORKSPACE_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('enforces workspace isolation — cannot delete agent in another workspace', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(service.deleteAgent(AGENT_ID, OTHER_WORKSPACE_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ─── getAgentVersions ─────────────────────────────────────────────────────

  describe('getAgentVersions', () => {
    it('returns versions ordered by version number ascending', async () => {
      const v1 = makeVersion({ version: 1 });
      const v2 = makeVersion({ id: 'ver-002', version: 2 });

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([{ id: AGENT_ID }]) as never) // ownership check
        .mockReturnValueOnce(makeChain([v1, v2]) as never);            // versions

      const result = await service.getAgentVersions(AGENT_ID, WORKSPACE_ID);

      expect(result).toHaveLength(2);
      expect(result[0].version).toBe(1);
      expect(result[1].version).toBe(2);
    });

    it('throws NotFoundException when agent does not exist', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.getAgentVersions('nonexistent', WORKSPACE_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('enforces workspace isolation for version listing', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.getAgentVersions(AGENT_ID, OTHER_WORKSPACE_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── getAgentVersion ──────────────────────────────────────────────────────

  describe('getAgentVersion', () => {
    it('returns a specific version by ID', async () => {
      const version = makeVersion();

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([{ id: AGENT_ID }]) as never) // ownership check
        .mockReturnValueOnce(makeChain([version]) as never);           // version fetch

      const result = await service.getAgentVersion(AGENT_ID, VERSION_ID, WORKSPACE_ID);
      expect(result.id).toBe(VERSION_ID);
      expect(result.version).toBe(1);
    });

    it('throws NotFoundException for non-existent version', async () => {
      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([{ id: AGENT_ID }]) as never)
        .mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.getAgentVersion(AGENT_ID, 'nonexistent-ver', WORKSPACE_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when agent is not in workspace', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.getAgentVersion(AGENT_ID, VERSION_ID, OTHER_WORKSPACE_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── activateVersion ──────────────────────────────────────────────────────

  describe('activateVersion', () => {
    it('activates a version and sets agent status to active', async () => {
      const agent = makeAgent();
      const version = makeVersion();
      const activatedVersion = makeVersion({ status: 'active', deployedBy: USER_ID });
      const updatedAgent = makeAgent({ status: 'active', activeVersionId: VERSION_ID });

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([agent]) as never)    // agent ownership
        .mockReturnValueOnce(makeChain([version]) as never); // version check

      vi.mocked(db.update)
        .mockReturnValueOnce(makeChain([]) as never)                   // set all inactive
        .mockReturnValueOnce(makeChain([activatedVersion]) as never)   // activate target
        .mockReturnValueOnce(makeChain([updatedAgent]) as never);      // update agent

      const result = await service.activateVersion(
        AGENT_ID,
        VERSION_ID,
        WORKSPACE_ID,
        USER_ID,
      );

      expect(result.status).toBe('active');
      expect(result.activeVersionId).toBe(VERSION_ID);
      expect(result.activeVersion?.status).toBe('active');
      expect(db.update).toHaveBeenCalledTimes(3);
    });

    it('throws NotFoundException when agent does not exist', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.activateVersion('nonexistent', VERSION_ID, WORKSPACE_ID, USER_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when version does not belong to the agent', async () => {
      const agent = makeAgent();

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([agent]) as never) // agent found
        .mockReturnValueOnce(makeChain([]) as never);     // version not found for this agent

      await expect(
        service.activateVersion(AGENT_ID, 'foreign-version', WORKSPACE_ID, USER_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('enforces workspace isolation during activation', async () => {
      vi.mocked(db.select).mockReturnValueOnce(makeChain([]) as never);

      await expect(
        service.activateVersion(AGENT_ID, VERSION_ID, OTHER_WORKSPACE_ID, USER_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });
});

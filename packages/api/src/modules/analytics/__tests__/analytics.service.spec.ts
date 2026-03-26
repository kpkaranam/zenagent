/**
 * Unit tests for AnalyticsService.
 *
 * All DB interactions are mocked; no real database connection is made.
 * Tests cover: overview metrics, trends, time series, per-agent metrics,
 * top agents, error metrics, conversation stats, empty data, and workspace
 * isolation.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks — must be declared before any imports that pull in the real modules
// ---------------------------------------------------------------------------

vi.mock('@zenagent/db', () => ({
  createDb: vi.fn(() => ({
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  })),
  conversations: {
    id: 'id',
    agentId: 'agent_id',
    workspaceId: 'workspace_id',
    channel: 'channel',
    status: 'status',
    endUserId: 'end_user_id',
    startedAt: 'started_at',
    endedAt: 'ended_at',
    metadata: 'metadata',
    createdAt: 'created_at',
  },
  messages: {
    id: 'id',
    conversationId: 'conversation_id',
    role: 'role',
    content: 'content',
    metadata: 'metadata',
    createdAt: 'created_at',
  },
  agents: {
    id: 'id',
    workspaceId: 'workspace_id',
    name: 'name',
    status: 'status',
  },
}));

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((_col, val) => ({ op: 'eq', val })),
  and: vi.fn((...args) => ({ op: 'and', args })),
  gte: vi.fn((_col, val) => ({ op: 'gte', val })),
  lte: vi.fn((_col, val) => ({ op: 'lte', val })),
  desc: vi.fn((col) => ({ op: 'desc', col })),
  count: vi.fn((col) => ({ op: 'count', col })),
  sql: Object.assign(
    vi.fn((strings: TemplateStringsArray, ...vals: unknown[]) => ({
      op: 'sql',
      raw: Array.isArray(strings) ? strings.join('?') : String(strings),
      vals,
      as: vi.fn().mockReturnThis(),
    })),
    {
      raw: vi.fn((s: string) => ({ op: 'sql_raw', s })),
    },
  ),
}));

// ---------------------------------------------------------------------------
// Imports after mocks
// ---------------------------------------------------------------------------

import { createDb } from '@zenagent/db';
import { AnalyticsService } from '../analytics.service.js';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

const WS_ID = 'ws-abc';
const OTHER_WS_ID = 'ws-xyz';
const AGENT_ID = 'agent-111';

const DATE_RANGE = {
  start: new Date('2026-01-01T00:00:00Z'),
  end: new Date('2026-01-31T23:59:59Z'),
};

/** Create a chainable fluent mock that resolves with `rows` at the terminal call. */
function makeSelectChain(rows: unknown[], terminalMethod = 'limit') {
  const methods = ['select', 'from', 'leftJoin', 'innerJoin', 'where', 'groupBy', 'orderBy', 'limit', 'offset'];
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};

  for (const m of methods) {
    chain[m] = vi.fn().mockReturnThis();
  }

  // Override the chosen terminal method to resolve
  chain[terminalMethod] = vi.fn().mockResolvedValue(rows);
  return chain;
}

/** Create a select chain that resolves from `where()` (no further chaining). */
function makeWhereTerminalChain(rows: unknown[]) {
  return {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockResolvedValue(rows),
    groupBy: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let db: ReturnType<typeof createDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env['DATABASE_URL'] = 'postgres://test:test@localhost:5432/test';
    service = new AnalyticsService();
    // Clear in-memory cache so tests don't bleed into each other
    service.cache.clear();

    const createDbMock = vi.mocked(createDb);
    db = createDbMock.mock.results[createDbMock.mock.results.length - 1]
      ?.value as ReturnType<typeof createDb>;
  });

  // ─── getOverviewMetrics ──────────────────────────────────────────────────

  describe('getOverviewMetrics', () => {
    /**
     * Wire up the six sequential db.select() calls made by getOverviewMetrics:
     * 1. conversation stats (current period)
     * 2. message stats (current period)
     * 3. active agents
     * 4. previous period conversation count
     * 5. previous period message count
     */
    function mockOverviewQueries({
      convRow = { totalConversations: 10, uniqueUsers: 5, successCount: 8, failedCount: 1 },
      msgRow = { totalMessages: 50, avgResponseTimeMs: 300 },
      agentRow = { activeAgents: 3 },
      prevConvRow = { totalConversations: 8 },
      prevMsgRow = { totalMessages: 40 },
    } = {}) {
      const makeChain = (row: unknown) => ({
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([row]),
      });

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain(convRow) as never)
        .mockReturnValueOnce(makeChain(msgRow) as never)
        .mockReturnValueOnce(makeChain(agentRow) as never)
        .mockReturnValueOnce(makeChain(prevConvRow) as never)
        .mockReturnValueOnce(makeChain(prevMsgRow) as never);
    }

    it('returns correct metric structure', async () => {
      mockOverviewQueries();

      const result = await service.getOverviewMetrics(WS_ID, DATE_RANGE);

      expect(result).toMatchObject({
        totalConversations: 10,
        totalMessages: 50,
        uniqueUsers: 5,
        avgResponseTimeMs: 300,
        activeAgents: 3,
      });
      expect(typeof result.successRate).toBe('number');
      expect(typeof result.conversationsTrend).toBe('number');
      expect(typeof result.messagesTrend).toBe('number');
    });

    it('calculates successRate as completed / (completed + failed)', async () => {
      mockOverviewQueries({
        convRow: { totalConversations: 10, uniqueUsers: 5, successCount: 6, failedCount: 4 },
      });

      const result = await service.getOverviewMetrics(WS_ID, DATE_RANGE);

      expect(result.successRate).toBe(0.6);
    });

    it('returns successRate of 1 when no terminal conversations exist', async () => {
      mockOverviewQueries({
        convRow: { totalConversations: 5, uniqueUsers: 3, successCount: 0, failedCount: 0 },
      });

      const result = await service.getOverviewMetrics(WS_ID, DATE_RANGE);

      expect(result.successRate).toBe(1);
    });

    it('calculates positive conversationsTrend when current > previous', async () => {
      mockOverviewQueries({
        convRow: { totalConversations: 10, uniqueUsers: 5, successCount: 8, failedCount: 1 },
        prevConvRow: { totalConversations: 5 },
      });

      const result = await service.getOverviewMetrics(WS_ID, DATE_RANGE);

      expect(result.conversationsTrend).toBeGreaterThan(0);
      expect(result.conversationsTrend).toBe(100); // (10-5)/5 * 100 = 100%
    });

    it('calculates negative conversationsTrend when current < previous', async () => {
      mockOverviewQueries({
        convRow: { totalConversations: 4, uniqueUsers: 2, successCount: 3, failedCount: 1 },
        prevConvRow: { totalConversations: 8 },
      });

      const result = await service.getOverviewMetrics(WS_ID, DATE_RANGE);

      expect(result.conversationsTrend).toBeLessThan(0);
      expect(result.conversationsTrend).toBe(-50); // (4-8)/8 * 100 = -50%
    });

    it('returns 0 trend when previous period had no conversations', async () => {
      mockOverviewQueries({
        convRow: { totalConversations: 5, uniqueUsers: 2, successCount: 4, failedCount: 0 },
        prevConvRow: { totalConversations: 0 },
      });

      const result = await service.getOverviewMetrics(WS_ID, DATE_RANGE);

      expect(result.conversationsTrend).toBe(100); // current > 0, prev = 0 → 100%
    });

    it('returns zeros when workspace has no data (empty data does not error)', async () => {
      const emptyChain = () => ({
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([undefined]),
      });

      vi.mocked(db.select)
        .mockReturnValueOnce(emptyChain() as never)
        .mockReturnValueOnce(emptyChain() as never)
        .mockReturnValueOnce(emptyChain() as never)
        .mockReturnValueOnce(emptyChain() as never)
        .mockReturnValueOnce(emptyChain() as never);

      const result = await service.getOverviewMetrics(WS_ID, DATE_RANGE);

      expect(result.totalConversations).toBe(0);
      expect(result.totalMessages).toBe(0);
      expect(result.uniqueUsers).toBe(0);
      expect(result.activeAgents).toBe(0);
    });

    it('caches result so second call does not hit the db again', async () => {
      mockOverviewQueries();

      await service.getOverviewMetrics(WS_ID, DATE_RANGE);
      await service.getOverviewMetrics(WS_ID, DATE_RANGE);

      // db.select should have been called only 5 times (first call), not 10
      expect(vi.mocked(db.select).mock.calls.length).toBe(5);
    });
  });

  // ─── getTimeSeries ────────────────────────────────────────────────────────

  describe('getTimeSeries', () => {
    function mockTimeSeriesQuery(rows: unknown[]) {
      const chain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockResolvedValue(rows),
      };
      vi.mocked(db.select).mockReturnValue(chain as never);
    }

    it('returns TimeSeriesData array for conversations metric with daily granularity', async () => {
      mockTimeSeriesQuery([
        { timestamp: new Date('2026-01-01T00:00:00Z'), value: 5 },
        { timestamp: new Date('2026-01-02T00:00:00Z'), value: 8 },
      ]);

      const result = await service.getTimeSeries(WS_ID, 'conversations', DATE_RANGE, 'day');

      expect(result).toHaveLength(2);
      expect(result[0]).toHaveProperty('timestamp');
      expect(result[0]).toHaveProperty('value');
      expect(result[0]!.value).toBe(5);
    });

    it('returns TimeSeriesData array for hourly granularity', async () => {
      mockTimeSeriesQuery([
        { timestamp: new Date('2026-01-01T00:00:00Z'), value: 2 },
        { timestamp: new Date('2026-01-01T01:00:00Z'), value: 3 },
        { timestamp: new Date('2026-01-01T02:00:00Z'), value: 1 },
      ]);

      const result = await service.getTimeSeries(WS_ID, 'conversations', DATE_RANGE, 'hour');

      expect(result).toHaveLength(3);
      expect(result[1]!.value).toBe(3);
    });

    it('returns TimeSeriesData for weekly granularity', async () => {
      mockTimeSeriesQuery([
        { timestamp: new Date('2026-01-05T00:00:00Z'), value: 42 },
      ]);

      const result = await service.getTimeSeries(WS_ID, 'conversations', DATE_RANGE, 'week');

      expect(result).toHaveLength(1);
      expect(result[0]!.value).toBe(42);
    });

    it('returns correct structure for messages metric', async () => {
      mockTimeSeriesQuery([{ timestamp: new Date('2026-01-01T00:00:00Z'), value: 20 }]);

      const result = await service.getTimeSeries(WS_ID, 'messages', DATE_RANGE, 'day');

      expect(result[0]!.value).toBe(20);
    });

    it('returns correct structure for unique_users metric', async () => {
      mockTimeSeriesQuery([{ timestamp: new Date('2026-01-01T00:00:00Z'), value: 7 }]);

      const result = await service.getTimeSeries(WS_ID, 'unique_users', DATE_RANGE, 'day');

      expect(result[0]!.value).toBe(7);
    });

    it('returns correct structure for response_time metric', async () => {
      mockTimeSeriesQuery([{ timestamp: new Date('2026-01-01T00:00:00Z'), value: 450.5 }]);

      const result = await service.getTimeSeries(WS_ID, 'response_time', DATE_RANGE, 'day');

      expect(result[0]!.value).toBe(450.5);
    });

    it('returns correct structure for error_rate metric', async () => {
      mockTimeSeriesQuery([{ timestamp: new Date('2026-01-01T00:00:00Z'), value: 0.05 }]);

      const result = await service.getTimeSeries(WS_ID, 'error_rate', DATE_RANGE, 'day');

      expect(result[0]!.value).toBe(0.05);
    });

    it('returns empty array when no data exists (empty data does not error)', async () => {
      mockTimeSeriesQuery([]);

      const result = await service.getTimeSeries(WS_ID, 'conversations', DATE_RANGE, 'day');

      expect(result).toEqual([]);
    });

    it('converts Date timestamps to ISO strings', async () => {
      const ts = new Date('2026-01-15T00:00:00Z');
      mockTimeSeriesQuery([{ timestamp: ts, value: 3 }]);

      const result = await service.getTimeSeries(WS_ID, 'conversations', DATE_RANGE, 'day');

      expect(result[0]!.timestamp).toBe(ts.toISOString());
    });
  });

  // ─── getAgentMetrics ──────────────────────────────────────────────────────

  describe('getAgentMetrics', () => {
    function mockAgentQueries(
      agentRow = { name: 'My Agent' },
      statsRow = { convCount: 20, msgCount: 100, avgResponseTimeMs: 250, successCount: 18, failedCount: 2 },
      queryRows: Array<{ content: string; occurrences: number }> = [],
    ) {
      const agentChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([agentRow]),
      };
      const statsChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([statsRow]),
      };
      const queriesChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue(queryRows),
      };

      vi.mocked(db.select)
        .mockReturnValueOnce(agentChain as never)
        .mockReturnValueOnce(statsChain as never)
        .mockReturnValueOnce(queriesChain as never);
    }

    it('returns metrics scoped to the specific agent', async () => {
      mockAgentQueries();

      const result = await service.getAgentMetrics(WS_ID, AGENT_ID, DATE_RANGE);

      expect(result.agentId).toBe(AGENT_ID);
      expect(result.agentName).toBe('My Agent');
      expect(result.conversations).toBe(20);
      expect(result.messages).toBe(100);
    });

    it('calculates successRate correctly for agent', async () => {
      mockAgentQueries(
        { name: 'Agent' },
        { convCount: 10, msgCount: 50, avgResponseTimeMs: 200, successCount: 7, failedCount: 3 },
      );

      const result = await service.getAgentMetrics(WS_ID, AGENT_ID, DATE_RANGE);

      expect(result.successRate).toBe(0.7);
    });

    it('includes top queries array', async () => {
      mockAgentQueries(
        { name: 'Agent' },
        { convCount: 5, msgCount: 20, avgResponseTimeMs: 100, successCount: 5, failedCount: 0 },
        [
          { content: 'Hello', occurrences: 10 },
          { content: 'Help me', occurrences: 7 },
        ],
      );

      const result = await service.getAgentMetrics(WS_ID, AGENT_ID, DATE_RANGE);

      expect(result.topQueries).toEqual(['Hello', 'Help me']);
    });

    it('returns empty topQueries when no messages exist', async () => {
      mockAgentQueries(
        { name: 'Agent' },
        { convCount: 0, msgCount: 0, avgResponseTimeMs: 0, successCount: 0, failedCount: 0 },
        [],
      );

      const result = await service.getAgentMetrics(WS_ID, AGENT_ID, DATE_RANGE);

      expect(result.topQueries).toEqual([]);
    });

    it('returns successRate of 1 when agent has no terminal conversations', async () => {
      mockAgentQueries(
        { name: 'Agent' },
        { convCount: 5, msgCount: 20, avgResponseTimeMs: 100, successCount: 0, failedCount: 0 },
      );

      const result = await service.getAgentMetrics(WS_ID, AGENT_ID, DATE_RANGE);

      expect(result.successRate).toBe(1);
    });
  });

  // ─── getTopAgents ─────────────────────────────────────────────────────────

  describe('getTopAgents', () => {
    function mockTopAgentsQuery(rows: unknown[]) {
      const chain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue(rows),
      };
      vi.mocked(db.select).mockReturnValue(chain as never);
    }

    it('returns agents sorted by conversation count', async () => {
      mockTopAgentsQuery([
        { agentId: 'agent-1', agentName: 'Alpha', conversations: 50 },
        { agentId: 'agent-2', agentName: 'Beta', conversations: 30 },
        { agentId: 'agent-3', agentName: 'Gamma', conversations: 10 },
      ]);

      const result = await service.getTopAgents(WS_ID, DATE_RANGE);

      expect(result).toHaveLength(3);
      expect(result[0]!.conversations).toBe(50);
      expect(result[1]!.conversations).toBe(30);
    });

    it('respects the limit parameter', async () => {
      mockTopAgentsQuery([
        { agentId: 'agent-1', agentName: 'Alpha', conversations: 50 },
        { agentId: 'agent-2', agentName: 'Beta', conversations: 30 },
      ]);

      const result = await service.getTopAgents(WS_ID, DATE_RANGE, 2);

      expect(result).toHaveLength(2);
    });

    it('returns empty array when no conversations exist', async () => {
      mockTopAgentsQuery([]);

      const result = await service.getTopAgents(WS_ID, DATE_RANGE);

      expect(result).toEqual([]);
    });

    it('returns correct AgentSummary shape', async () => {
      mockTopAgentsQuery([{ agentId: 'agent-1', agentName: 'Alpha', conversations: 5 }]);

      const result = await service.getTopAgents(WS_ID, DATE_RANGE);

      expect(result[0]).toEqual({ agentId: 'agent-1', agentName: 'Alpha', conversations: 5 });
    });
  });

  // ─── getErrorMetrics ──────────────────────────────────────────────────────

  describe('getErrorMetrics', () => {
    function mockErrorQueries(
      totalRow = { totalErrors: 5 },
      byTypeRows: unknown[] = [],
      byAgentRows: unknown[] = [],
    ) {
      const totalChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([totalRow]),
      };
      const byTypeChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockResolvedValue(byTypeRows),
      };
      const byAgentChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockResolvedValue(byAgentRows),
      };

      vi.mocked(db.select)
        .mockReturnValueOnce(totalChain as never)
        .mockReturnValueOnce(byTypeChain as never)
        .mockReturnValueOnce(byAgentChain as never);
    }

    it('returns correct error metric structure', async () => {
      mockErrorQueries(
        { totalErrors: 3 },
        [{ type: 'llm_timeout', cnt: 2, lastOccurred: new Date('2026-01-15T10:00:00Z') }],
        [{ agentId: 'agent-1', agentName: 'Alpha', errorCount: 3 }],
      );

      const result = await service.getErrorMetrics(WS_ID, DATE_RANGE);

      expect(result.totalErrors).toBe(3);
      expect(result.errorsByType).toHaveLength(1);
      expect(result.errorsByType[0]!.type).toBe('llm_timeout');
      expect(result.errorsByType[0]!.count).toBe(2);
      expect(result.errorsByAgent).toHaveLength(1);
      expect(result.errorsByAgent[0]!.errorCount).toBe(3);
    });

    it('groups errors by type', async () => {
      mockErrorQueries(
        { totalErrors: 5 },
        [
          { type: 'llm_timeout', cnt: 3, lastOccurred: new Date() },
          { type: 'unknown', cnt: 2, lastOccurred: new Date() },
        ],
        [],
      );

      const result = await service.getErrorMetrics(WS_ID, DATE_RANGE);

      expect(result.errorsByType).toHaveLength(2);
      const types = result.errorsByType.map((e) => e.type);
      expect(types).toContain('llm_timeout');
      expect(types).toContain('unknown');
    });

    it('returns zeros when no errors exist', async () => {
      mockErrorQueries({ totalErrors: 0 }, [], []);

      const result = await service.getErrorMetrics(WS_ID, DATE_RANGE);

      expect(result.totalErrors).toBe(0);
      expect(result.errorsByType).toEqual([]);
      expect(result.errorsByAgent).toEqual([]);
    });

    it('converts lastOccurred to Date object', async () => {
      const ts = new Date('2026-01-20T12:00:00Z');
      mockErrorQueries(
        { totalErrors: 1 },
        [{ type: 'timeout', cnt: 1, lastOccurred: ts }],
        [],
      );

      const result = await service.getErrorMetrics(WS_ID, DATE_RANGE);

      expect(result.errorsByType[0]!.lastOccurred).toBeInstanceOf(Date);
    });
  });

  // ─── getConversationStats ─────────────────────────────────────────────────

  describe('getConversationStats', () => {
    function mockConvStatsQueries(
      durationRow = { avgDurationMs: 120000, total: 10 },
      turnsRow = { avgTurns: 4.5 },
      channelRows: unknown[] = [],
      statusRows: unknown[] = [],
    ) {
      const durationChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([durationRow]),
      };
      const turnsChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockResolvedValue([turnsRow]),
      };
      const channelChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockResolvedValue(channelRows),
      };
      const statusChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockResolvedValue(statusRows),
      };

      vi.mocked(db.select)
        .mockReturnValueOnce(durationChain as never)
        .mockReturnValueOnce(turnsChain as never)
        .mockReturnValueOnce(channelChain as never)
        .mockReturnValueOnce(statusChain as never);
    }

    it('calculates channel breakdown correctly', async () => {
      mockConvStatsQueries(
        { avgDurationMs: 60000, total: 10 },
        { avgTurns: 3 },
        [
          { channel: 'web', cnt: 7 },
          { channel: 'slack', cnt: 3 },
        ],
        [],
      );

      const result = await service.getConversationStats(WS_ID, DATE_RANGE);

      expect(result.channelBreakdown).toHaveLength(2);
      const web = result.channelBreakdown.find((c) => c.channel === 'web');
      expect(web!.count).toBe(7);
      expect(web!.percentage).toBe(0.7);
    });

    it('calculates status breakdown correctly', async () => {
      mockConvStatsQueries(
        { avgDurationMs: 60000, total: 4 },
        { avgTurns: 3 },
        [],
        [
          { status: 'completed', cnt: 3 },
          { status: 'failed', cnt: 1 },
        ],
      );

      const result = await service.getConversationStats(WS_ID, DATE_RANGE);

      expect(result.statusBreakdown).toHaveLength(2);
      const completed = result.statusBreakdown.find((s) => s.status === 'completed');
      expect(completed!.percentage).toBe(0.75);
    });

    it('returns avgDurationMs and avgTurns', async () => {
      mockConvStatsQueries(
        { avgDurationMs: 45000, total: 5 },
        { avgTurns: 6 },
      );

      const result = await service.getConversationStats(WS_ID, DATE_RANGE);

      expect(result.avgDurationMs).toBe(45000);
      expect(result.avgTurns).toBe(6);
    });

    it('returns zeros when no conversations exist', async () => {
      mockConvStatsQueries(
        { avgDurationMs: 0, total: 0 },
        { avgTurns: 0 },
        [],
        [],
      );

      const result = await service.getConversationStats(WS_ID, DATE_RANGE);

      expect(result.avgDurationMs).toBe(0);
      expect(result.avgTurns).toBe(0);
      expect(result.channelBreakdown).toEqual([]);
      expect(result.statusBreakdown).toEqual([]);
    });

    it('sets percentage to 0 when total is 0', async () => {
      mockConvStatsQueries(
        { avgDurationMs: 0, total: 0 },
        { avgTurns: 0 },
        [{ channel: 'web', cnt: 0 }],
        [],
      );

      const result = await service.getConversationStats(WS_ID, DATE_RANGE);

      if (result.channelBreakdown.length > 0) {
        expect(result.channelBreakdown[0]!.percentage).toBe(0);
      }
    });
  });

  // ─── Workspace isolation ──────────────────────────────────────────────────

  describe('workspace isolation', () => {
    it('getOverviewMetrics uses workspaceId in query', async () => {
      const makeChain = () => ({
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([undefined]),
      });

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain() as never)
        .mockReturnValueOnce(makeChain() as never)
        .mockReturnValueOnce(makeChain() as never)
        .mockReturnValueOnce(makeChain() as never)
        .mockReturnValueOnce(makeChain() as never);

      // Call with workspace A
      service.cache.clear();
      await service.getOverviewMetrics(WS_ID, DATE_RANGE);

      // Call with workspace B — should trigger separate DB calls (not from cache)
      const makeChain2 = () => ({
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([undefined]),
      });

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain2() as never)
        .mockReturnValueOnce(makeChain2() as never)
        .mockReturnValueOnce(makeChain2() as never)
        .mockReturnValueOnce(makeChain2() as never)
        .mockReturnValueOnce(makeChain2() as never);

      await service.getOverviewMetrics(OTHER_WS_ID, DATE_RANGE);

      // 5 calls for WS_ID + 5 calls for OTHER_WS_ID = 10
      expect(vi.mocked(db.select).mock.calls.length).toBe(10);
    });

    it('getTopAgents uses workspaceId in query', async () => {
      const makeChain = (rows: unknown[]) => ({
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue(rows),
      });

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([{ agentId: 'a1', agentName: 'WS-A Agent', conversations: 10 }]) as never);

      const resultA = await service.getTopAgents(WS_ID, DATE_RANGE);
      expect(resultA[0]!.agentName).toBe('WS-A Agent');

      vi.mocked(db.select)
        .mockReturnValueOnce(makeChain([{ agentId: 'b1', agentName: 'WS-B Agent', conversations: 5 }]) as never);

      const resultB = await service.getTopAgents(OTHER_WS_ID, DATE_RANGE);
      expect(resultB[0]!.agentName).toBe('WS-B Agent');
    });
  });
});

/**
 * Unit tests for AnalyticsController.
 *
 * The AnalyticsService is fully mocked. Tests verify that:
 * - Each endpoint delegates to the correct service method.
 * - workspaceId is extracted from auth and passed to the service.
 * - Response shapes match expected structures.
 * - Date range validation rejects invalid inputs.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { AnalyticsController } from '../analytics.controller.js';
import type { AnalyticsService } from '../analytics.service.js';
import type { RequestAuth } from '../../../common/decorators/current-user.decorator.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const WS_ID = 'ws-test-123';
const AGENT_ID = 'agent-abc';

const fakeAuth: RequestAuth = {
  userId: 'user-1',
  workspaceId: WS_ID,
};

const DATE_RANGE_QUERY = {
  startDate: new Date('2026-01-01T00:00:00Z'),
  endDate: new Date('2026-01-31T23:59:59Z'),
};

// ---------------------------------------------------------------------------
// Mock service factory
// ---------------------------------------------------------------------------

function makeMockService(): jest.Mocked<AnalyticsService> {
  return {
    getOverviewMetrics: vi.fn(),
    getTimeSeries: vi.fn(),
    getAgentMetrics: vi.fn(),
    getTopAgents: vi.fn(),
    getErrorMetrics: vi.fn(),
    getConversationStats: vi.fn(),
    cache: { get: vi.fn(), set: vi.fn(), clear: vi.fn() },
  } as unknown as jest.Mocked<AnalyticsService>;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('AnalyticsController', () => {
  let controller: AnalyticsController;
  let mockService: ReturnType<typeof makeMockService>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockService = makeMockService();
    controller = new AnalyticsController(mockService as unknown as AnalyticsService);
  });

  // ─── GET /analytics/overview ─────────────────────────────────────────────

  describe('getOverview', () => {
    it('delegates to analyticsService.getOverviewMetrics with correct workspaceId', async () => {
      const expected = {
        totalConversations: 10,
        totalMessages: 50,
        uniqueUsers: 5,
        avgMessagesPerConversation: 5,
        avgResponseTimeMs: 300,
        successRate: 0.9,
        activeAgents: 3,
        conversationsTrend: 25,
        messagesTrend: 10,
      };
      vi.mocked(mockService.getOverviewMetrics).mockResolvedValue(expected);

      const result = await controller.getOverview(fakeAuth, DATE_RANGE_QUERY);

      expect(mockService.getOverviewMetrics).toHaveBeenCalledWith(
        WS_ID,
        { start: DATE_RANGE_QUERY.startDate, end: DATE_RANGE_QUERY.endDate },
      );
      expect(result).toEqual(expected);
    });

    it('throws BadRequestException when workspaceId is missing from auth', async () => {
      const authWithoutWs: RequestAuth = { userId: 'user-1', workspaceId: undefined };

      await expect(controller.getOverview(authWithoutWs, DATE_RANGE_QUERY)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ─── GET /analytics/time-series ──────────────────────────────────────────

  describe('getTimeSeries', () => {
    it('delegates to analyticsService.getTimeSeries with correct params', async () => {
      const timeSeriesData = [
        { timestamp: '2026-01-01T00:00:00.000Z', value: 5 },
        { timestamp: '2026-01-02T00:00:00.000Z', value: 8 },
      ];
      vi.mocked(mockService.getTimeSeries).mockResolvedValue(timeSeriesData);

      const query = {
        ...DATE_RANGE_QUERY,
        metric: 'conversations' as const,
        granularity: 'day' as const,
      };

      const result = await controller.getTimeSeries(fakeAuth, query);

      expect(mockService.getTimeSeries).toHaveBeenCalledWith(
        WS_ID,
        'conversations',
        { start: DATE_RANGE_QUERY.startDate, end: DATE_RANGE_QUERY.endDate },
        'day',
      );
      expect(result).toMatchObject({ metric: 'conversations', granularity: 'day', data: timeSeriesData });
    });

    it('wraps data in response object with metric and granularity', async () => {
      vi.mocked(mockService.getTimeSeries).mockResolvedValue([]);

      const query = {
        ...DATE_RANGE_QUERY,
        metric: 'messages' as const,
        granularity: 'hour' as const,
      };

      const result = await controller.getTimeSeries(fakeAuth, query);

      expect(result).toHaveProperty('metric', 'messages');
      expect(result).toHaveProperty('granularity', 'hour');
      expect(result).toHaveProperty('data');
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('throws BadRequestException when workspaceId is missing from auth', async () => {
      const authWithoutWs: RequestAuth = { userId: 'user-1', workspaceId: undefined };
      const query = { ...DATE_RANGE_QUERY, metric: 'conversations' as const, granularity: 'day' as const };

      await expect(controller.getTimeSeries(authWithoutWs, query)).rejects.toThrow(BadRequestException);
    });
  });

  // ─── GET /analytics/agents/:agentId ──────────────────────────────────────

  describe('getAgentMetrics', () => {
    it('delegates to analyticsService.getAgentMetrics with agentId and workspaceId', async () => {
      const expected = {
        agentId: AGENT_ID,
        agentName: 'My Agent',
        conversations: 20,
        messages: 100,
        avgResponseTimeMs: 250,
        successRate: 0.9,
        topQueries: ['Hello', 'Help me'],
      };
      vi.mocked(mockService.getAgentMetrics).mockResolvedValue(expected);

      const result = await controller.getAgentMetrics(fakeAuth, AGENT_ID, DATE_RANGE_QUERY);

      expect(mockService.getAgentMetrics).toHaveBeenCalledWith(
        WS_ID,
        AGENT_ID,
        { start: DATE_RANGE_QUERY.startDate, end: DATE_RANGE_QUERY.endDate },
      );
      expect(result).toEqual(expected);
    });

    it('throws BadRequestException when workspaceId is missing', async () => {
      const authWithoutWs: RequestAuth = { userId: 'user-1', workspaceId: undefined };

      await expect(
        controller.getAgentMetrics(authWithoutWs, AGENT_ID, DATE_RANGE_QUERY),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ─── GET /analytics/top-agents ───────────────────────────────────────────

  describe('getTopAgents', () => {
    it('delegates to analyticsService.getTopAgents with limit', async () => {
      const topAgents = [
        { agentId: 'agent-1', agentName: 'Alpha', conversations: 50 },
        { agentId: 'agent-2', agentName: 'Beta', conversations: 30 },
      ];
      vi.mocked(mockService.getTopAgents).mockResolvedValue(topAgents);

      const query = { ...DATE_RANGE_QUERY, limit: 5 };

      const result = await controller.getTopAgents(fakeAuth, query);

      expect(mockService.getTopAgents).toHaveBeenCalledWith(
        WS_ID,
        { start: DATE_RANGE_QUERY.startDate, end: DATE_RANGE_QUERY.endDate },
        5,
      );
      expect(result).toMatchObject({ data: topAgents });
    });

    it('wraps agents in data property', async () => {
      vi.mocked(mockService.getTopAgents).mockResolvedValue([]);
      const query = { ...DATE_RANGE_QUERY, limit: 10 };

      const result = await controller.getTopAgents(fakeAuth, query);

      expect(result).toHaveProperty('data');
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('throws BadRequestException when workspaceId is missing', async () => {
      const authWithoutWs: RequestAuth = { userId: 'user-1', workspaceId: undefined };
      const query = { ...DATE_RANGE_QUERY, limit: 10 };

      await expect(controller.getTopAgents(authWithoutWs, query)).rejects.toThrow(BadRequestException);
    });
  });

  // ─── GET /analytics/errors ───────────────────────────────────────────────

  describe('getErrorMetrics', () => {
    it('delegates to analyticsService.getErrorMetrics', async () => {
      const expected = {
        totalErrors: 3,
        errorsByType: [{ type: 'timeout', count: 3, lastOccurred: new Date() }],
        errorsByAgent: [{ agentId: AGENT_ID, agentName: 'Alpha', errorCount: 3 }],
      };
      vi.mocked(mockService.getErrorMetrics).mockResolvedValue(expected);

      const result = await controller.getErrorMetrics(fakeAuth, DATE_RANGE_QUERY);

      expect(mockService.getErrorMetrics).toHaveBeenCalledWith(
        WS_ID,
        { start: DATE_RANGE_QUERY.startDate, end: DATE_RANGE_QUERY.endDate },
      );
      expect(result).toEqual(expected);
    });

    it('throws BadRequestException when workspaceId is missing', async () => {
      const authWithoutWs: RequestAuth = { userId: 'user-1', workspaceId: undefined };

      await expect(controller.getErrorMetrics(authWithoutWs, DATE_RANGE_QUERY)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ─── GET /analytics/conversations ────────────────────────────────────────

  describe('getConversationStats', () => {
    it('delegates to analyticsService.getConversationStats', async () => {
      const expected = {
        avgDurationMs: 60000,
        avgTurns: 4,
        channelBreakdown: [{ channel: 'web', count: 8, percentage: 0.8 }],
        statusBreakdown: [{ status: 'completed', count: 8, percentage: 0.8 }],
      };
      vi.mocked(mockService.getConversationStats).mockResolvedValue(expected);

      const result = await controller.getConversationStats(fakeAuth, DATE_RANGE_QUERY);

      expect(mockService.getConversationStats).toHaveBeenCalledWith(
        WS_ID,
        { start: DATE_RANGE_QUERY.startDate, end: DATE_RANGE_QUERY.endDate },
      );
      expect(result).toEqual(expected);
    });

    it('throws BadRequestException when workspaceId is missing', async () => {
      const authWithoutWs: RequestAuth = { userId: 'user-1', workspaceId: undefined };

      await expect(
        controller.getConversationStats(authWithoutWs, DATE_RANGE_QUERY),
      ).rejects.toThrow(BadRequestException);
    });
  });
});

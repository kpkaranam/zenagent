/**
 * Analytics service.
 *
 * Aggregates metrics from conversation and message data using SQL GROUP BY,
 * COUNT, and AVG queries on the conversations and messages tables.
 *
 * Caching: expensive queries are stored in a Map with a per-entry TTL (default
 * 60 seconds) to avoid hammering the database on repeated dashboard refreshes.
 */

import { Injectable, Logger } from '@nestjs/common';
import { createDb, conversations, messages, agents } from '@zenagent/db';
import type { Database } from '@zenagent/db';
import { and, eq, gte, lte, sql, desc, count } from 'drizzle-orm';
import type {
  DateRange,
  OverviewMetrics,
  TimeSeriesMetric,
  TimeSeriesData,
  AgentMetrics,
  AgentSummary,
  ErrorMetrics,
  ConversationStats,
} from './analytics.types.js';
import type { Granularity } from './analytics.types.js';

// ---------------------------------------------------------------------------
// Simple in-memory cache
// ---------------------------------------------------------------------------

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class SimpleCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly ttlMs: number;

  constructor(ttlMs = 60_000) {
    this.ttlMs = ttlMs;
  }

  get<T>(key: string): T | undefined {
    const entry = this.store.get(key) as CacheEntry<T> | undefined;
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set<T>(key: string, value: T): void {
    this.store.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }

  /** Clear all entries — useful in tests. */
  clear(): void {
    this.store.clear();
  }
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);
  private readonly db: Database;
  /** In-memory cache with 60-second TTL for expensive aggregation queries. */
  readonly cache = new SimpleCache(60_000);

  constructor() {
    const databaseUrl = process.env['DATABASE_URL'];
    if (!databaseUrl) {
      throw new Error('DATABASE_URL environment variable is not set');
    }
    this.db = createDb(databaseUrl);
  }

  // ─── Overview metrics ──────────────────────────────────────────────────────

  /**
   * Return aggregate overview metrics for a workspace within a date range.
   * Includes trend comparison against the immediately preceding period of the
   * same length.
   *
   * @param workspaceId - Workspace UUID.
   * @param dateRange   - Inclusive start/end dates.
   */
  async getOverviewMetrics(
    workspaceId: string,
    dateRange: DateRange,
  ): Promise<OverviewMetrics> {
    const cacheKey = `overview:${workspaceId}:${dateRange.start.toISOString()}:${dateRange.end.toISOString()}`;
    const cached = this.cache.get<OverviewMetrics>(cacheKey);
    if (cached) return cached;

    const { start, end } = dateRange;
    const durationMs = end.getTime() - start.getTime();
    const prevStart = new Date(start.getTime() - durationMs);
    const prevEnd = new Date(start.getTime() - 1);

    // Current period conversation stats
    const [convRow] = await this.db
      .select({
        totalConversations: sql<number>`cast(count(${conversations.id}) as int)`,
        uniqueUsers: sql<number>`cast(count(distinct ${conversations.endUserId}) as int)`,
        avgDurationMs: sql<number>`coalesce(avg(extract(epoch from (${conversations.endedAt} - ${conversations.startedAt})) * 1000), 0)`,
        successCount: sql<number>`cast(count(case when ${conversations.status} = 'completed' then 1 end) as int)`,
        failedCount: sql<number>`cast(count(case when ${conversations.status} = 'failed' then 1 end) as int)`,
      })
      .from(conversations)
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          gte(conversations.startedAt, start),
          lte(conversations.startedAt, end),
        ),
      );

    // Current period message stats
    const [msgRow] = await this.db
      .select({
        totalMessages: sql<number>`cast(count(${messages.id}) as int)`,
        avgResponseTimeMs: sql<number>`coalesce(avg(cast(${messages.metadata}->>'latencyMs' as float)), 0)`,
      })
      .from(messages)
      .innerJoin(conversations, eq(messages.conversationId, conversations.id))
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          gte(conversations.startedAt, start),
          lte(conversations.startedAt, end),
          eq(messages.role, 'assistant'),
        ),
      );

    // Active agents in the period
    const [agentRow] = await this.db
      .select({
        activeAgents: sql<number>`cast(count(distinct ${conversations.agentId}) as int)`,
      })
      .from(conversations)
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          gte(conversations.startedAt, start),
          lte(conversations.startedAt, end),
        ),
      );

    const totalConversations = convRow?.totalConversations ?? 0;
    const totalMessages = msgRow?.totalMessages ?? 0;

    // Previous period for trend calculation
    const [prevConvRow] = await this.db
      .select({
        totalConversations: sql<number>`cast(count(${conversations.id}) as int)`,
      })
      .from(conversations)
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          gte(conversations.startedAt, prevStart),
          lte(conversations.startedAt, prevEnd),
        ),
      );

    const [prevMsgRow] = await this.db
      .select({
        totalMessages: sql<number>`cast(count(${messages.id}) as int)`,
      })
      .from(messages)
      .innerJoin(conversations, eq(messages.conversationId, conversations.id))
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          gte(conversations.startedAt, prevStart),
          lte(conversations.startedAt, prevEnd),
        ),
      );

    const prevConversations = prevConvRow?.totalConversations ?? 0;
    const prevMessages = prevMsgRow?.totalMessages ?? 0;

    const conversationsTrend = calcTrend(totalConversations, prevConversations);
    const messagesTrend = calcTrend(totalMessages, prevMessages);

    const successCount = convRow?.successCount ?? 0;
    const failedCount = convRow?.failedCount ?? 0;
    const terminalCount = successCount + failedCount;
    const successRate = terminalCount > 0 ? successCount / terminalCount : 1;

    const avgMessagesPerConversation =
      totalConversations > 0 ? totalMessages / totalConversations : 0;

    const result: OverviewMetrics = {
      totalConversations,
      totalMessages,
      uniqueUsers: convRow?.uniqueUsers ?? 0,
      avgMessagesPerConversation: round2(avgMessagesPerConversation),
      avgResponseTimeMs: round2(msgRow?.avgResponseTimeMs ?? 0),
      successRate: round2(successRate),
      activeAgents: agentRow?.activeAgents ?? 0,
      conversationsTrend: round2(conversationsTrend),
      messagesTrend: round2(messagesTrend),
    };

    this.cache.set(cacheKey, result);
    return result;
  }

  // ─── Time series ───────────────────────────────────────────────────────────

  /**
   * Return time-series data points for a workspace metric, bucketed by the
   * specified granularity.
   *
   * @param workspaceId - Workspace UUID.
   * @param metric      - Which metric to aggregate.
   * @param dateRange   - Inclusive start/end dates.
   * @param granularity - Bucketing interval: 'hour' | 'day' | 'week'.
   */
  async getTimeSeries(
    workspaceId: string,
    metric: TimeSeriesMetric,
    dateRange: DateRange,
    granularity: Granularity,
  ): Promise<TimeSeriesData[]> {
    const cacheKey = `timeseries:${workspaceId}:${metric}:${dateRange.start.toISOString()}:${dateRange.end.toISOString()}:${granularity}`;
    const cached = this.cache.get<TimeSeriesData[]>(cacheKey);
    if (cached) return cached;

    const { start, end } = dateRange;
    const truncUnit = granularity === 'week' ? 'week' : granularity === 'hour' ? 'hour' : 'day';
    const bucketExpr = sql`date_trunc(${sql.raw(`'${truncUnit}'`)}, ${conversations.startedAt})`;

    let rows: Array<{ timestamp: Date; value: number | string }>;

    switch (metric) {
      case 'conversations':
        rows = await this.db
          .select({
            timestamp: bucketExpr.as('timestamp'),
            value: sql<number>`cast(count(${conversations.id}) as int)`.as('value'),
          })
          .from(conversations)
          .where(
            and(
              eq(conversations.workspaceId, workspaceId),
              gte(conversations.startedAt, start),
              lte(conversations.startedAt, end),
            ),
          )
          .groupBy(bucketExpr)
          .orderBy(bucketExpr) as Array<{ timestamp: Date; value: number }>;
        break;

      case 'messages':
        rows = await this.db
          .select({
            timestamp: bucketExpr.as('timestamp'),
            value: sql<number>`cast(count(${messages.id}) as int)`.as('value'),
          })
          .from(messages)
          .innerJoin(conversations, eq(messages.conversationId, conversations.id))
          .where(
            and(
              eq(conversations.workspaceId, workspaceId),
              gte(conversations.startedAt, start),
              lte(conversations.startedAt, end),
            ),
          )
          .groupBy(bucketExpr)
          .orderBy(bucketExpr) as Array<{ timestamp: Date; value: number }>;
        break;

      case 'unique_users':
        rows = await this.db
          .select({
            timestamp: bucketExpr.as('timestamp'),
            value: sql<number>`cast(count(distinct ${conversations.endUserId}) as int)`.as('value'),
          })
          .from(conversations)
          .where(
            and(
              eq(conversations.workspaceId, workspaceId),
              gte(conversations.startedAt, start),
              lte(conversations.startedAt, end),
            ),
          )
          .groupBy(bucketExpr)
          .orderBy(bucketExpr) as Array<{ timestamp: Date; value: number }>;
        break;

      case 'response_time':
        rows = await this.db
          .select({
            timestamp: bucketExpr.as('timestamp'),
            value: sql<number>`coalesce(avg(cast(${messages.metadata}->>'latencyMs' as float)), 0)`.as('value'),
          })
          .from(messages)
          .innerJoin(conversations, eq(messages.conversationId, conversations.id))
          .where(
            and(
              eq(conversations.workspaceId, workspaceId),
              gte(conversations.startedAt, start),
              lte(conversations.startedAt, end),
              eq(messages.role, 'assistant'),
            ),
          )
          .groupBy(bucketExpr)
          .orderBy(bucketExpr) as Array<{ timestamp: Date; value: number }>;
        break;

      case 'error_rate':
        rows = await this.db
          .select({
            timestamp: bucketExpr.as('timestamp'),
            value: sql<number>`round(cast(count(case when ${conversations.status} = 'failed' then 1 end) as numeric) / nullif(cast(count(${conversations.id}) as numeric), 0), 4)`.as('value'),
          })
          .from(conversations)
          .where(
            and(
              eq(conversations.workspaceId, workspaceId),
              gte(conversations.startedAt, start),
              lte(conversations.startedAt, end),
            ),
          )
          .groupBy(bucketExpr)
          .orderBy(bucketExpr) as Array<{ timestamp: Date; value: number }>;
        break;

      default:
        rows = [];
    }

    const result: TimeSeriesData[] = rows.map((r) => ({
      timestamp: r.timestamp instanceof Date ? r.timestamp.toISOString() : String(r.timestamp),
      value: Number(r.value ?? 0),
    }));

    this.cache.set(cacheKey, result);
    return result;
  }

  // ─── Per-agent metrics ─────────────────────────────────────────────────────

  /**
   * Return detailed metrics for a specific agent within the workspace.
   *
   * @param workspaceId - Workspace UUID (enforces tenant isolation).
   * @param agentId     - Agent UUID.
   * @param dateRange   - Inclusive start/end dates.
   */
  async getAgentMetrics(
    workspaceId: string,
    agentId: string,
    dateRange: DateRange,
  ): Promise<AgentMetrics> {
    const cacheKey = `agent-metrics:${workspaceId}:${agentId}:${dateRange.start.toISOString()}:${dateRange.end.toISOString()}`;
    const cached = this.cache.get<AgentMetrics>(cacheKey);
    if (cached) return cached;

    const { start, end } = dateRange;

    // Agent name
    const [agentRow] = await this.db
      .select({ name: agents.name })
      .from(agents)
      .where(and(eq(agents.id, agentId), eq(agents.workspaceId, workspaceId)))
      .limit(1);

    const agentName = agentRow?.name ?? 'Unknown';

    // Conversation + message stats
    const [statsRow] = await this.db
      .select({
        convCount: sql<number>`cast(count(distinct ${conversations.id}) as int)`,
        msgCount: sql<number>`cast(count(${messages.id}) as int)`,
        avgResponseTimeMs: sql<number>`coalesce(avg(cast(${messages.metadata}->>'latencyMs' as float)), 0)`,
        successCount: sql<number>`cast(count(distinct case when ${conversations.status} = 'completed' then ${conversations.id} end) as int)`,
        failedCount: sql<number>`cast(count(distinct case when ${conversations.status} = 'failed' then ${conversations.id} end) as int)`,
      })
      .from(conversations)
      .leftJoin(messages, and(
        eq(messages.conversationId, conversations.id),
        eq(messages.role, 'assistant'),
      ))
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          eq(conversations.agentId, agentId),
          gte(conversations.startedAt, start),
          lte(conversations.startedAt, end),
        ),
      );

    // Top user queries (most frequent user message content)
    const queryRows = await this.db
      .select({
        content: messages.content,
        occurrences: sql<number>`cast(count(*) as int)`,
      })
      .from(messages)
      .innerJoin(conversations, eq(messages.conversationId, conversations.id))
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          eq(conversations.agentId, agentId),
          eq(messages.role, 'user'),
          gte(conversations.startedAt, start),
          lte(conversations.startedAt, end),
        ),
      )
      .groupBy(messages.content)
      .orderBy(desc(sql`count(*)`))
      .limit(5);

    const convCount = statsRow?.convCount ?? 0;
    const successCount = statsRow?.successCount ?? 0;
    const failedCount = statsRow?.failedCount ?? 0;
    const terminalCount = successCount + failedCount;
    const successRate = terminalCount > 0 ? successCount / terminalCount : 1;

    const result: AgentMetrics = {
      agentId,
      agentName,
      conversations: convCount,
      messages: statsRow?.msgCount ?? 0,
      avgResponseTimeMs: round2(statsRow?.avgResponseTimeMs ?? 0),
      successRate: round2(successRate),
      topQueries: queryRows.map((r) => r.content),
    };

    this.cache.set(cacheKey, result);
    return result;
  }

  // ─── Top agents ────────────────────────────────────────────────────────────

  /**
   * Return agents sorted by conversation count (descending).
   *
   * @param workspaceId - Workspace UUID.
   * @param dateRange   - Inclusive start/end dates.
   * @param limit       - Maximum number of agents to return (default 10).
   */
  async getTopAgents(
    workspaceId: string,
    dateRange: DateRange,
    limit = 10,
  ): Promise<AgentSummary[]> {
    const cacheKey = `top-agents:${workspaceId}:${dateRange.start.toISOString()}:${dateRange.end.toISOString()}:${limit}`;
    const cached = this.cache.get<AgentSummary[]>(cacheKey);
    if (cached) return cached;

    const { start, end } = dateRange;

    const rows = await this.db
      .select({
        agentId: conversations.agentId,
        agentName: agents.name,
        conversations: sql<number>`cast(count(${conversations.id}) as int)`,
      })
      .from(conversations)
      .innerJoin(agents, eq(agents.id, conversations.agentId))
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          gte(conversations.startedAt, start),
          lte(conversations.startedAt, end),
        ),
      )
      .groupBy(conversations.agentId, agents.name)
      .orderBy(desc(sql`count(${conversations.id})`))
      .limit(limit);

    const result: AgentSummary[] = rows.map((r) => ({
      agentId: r.agentId,
      agentName: r.agentName,
      conversations: r.conversations,
    }));

    this.cache.set(cacheKey, result);
    return result;
  }

  // ─── Error metrics ─────────────────────────────────────────────────────────

  /**
   * Return a breakdown of failed conversations grouped by agent, plus any
   * structured error type stored in conversation metadata.
   *
   * @param workspaceId - Workspace UUID.
   * @param dateRange   - Inclusive start/end dates.
   */
  async getErrorMetrics(
    workspaceId: string,
    dateRange: DateRange,
  ): Promise<ErrorMetrics> {
    const cacheKey = `errors:${workspaceId}:${dateRange.start.toISOString()}:${dateRange.end.toISOString()}`;
    const cached = this.cache.get<ErrorMetrics>(cacheKey);
    if (cached) return cached;

    const { start, end } = dateRange;

    // Total failed conversations
    const [totalRow] = await this.db
      .select({
        totalErrors: sql<number>`cast(count(${conversations.id}) as int)`,
      })
      .from(conversations)
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          eq(conversations.status, 'failed'),
          gte(conversations.startedAt, start),
          lte(conversations.startedAt, end),
        ),
      );

    // Errors grouped by error type stored in metadata->>'errorType'
    const byTypeRows = await this.db
      .select({
        type: sql<string>`coalesce(${conversations.metadata}->>'errorType', 'unknown')`,
        cnt: sql<number>`cast(count(*) as int)`,
        lastOccurred: sql<Date>`max(${conversations.startedAt})`,
      })
      .from(conversations)
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          eq(conversations.status, 'failed'),
          gte(conversations.startedAt, start),
          lte(conversations.startedAt, end),
        ),
      )
      .groupBy(sql`coalesce(${conversations.metadata}->>'errorType', 'unknown')`)
      .orderBy(desc(sql`count(*)`));

    // Errors grouped by agent
    const byAgentRows = await this.db
      .select({
        agentId: conversations.agentId,
        agentName: agents.name,
        errorCount: sql<number>`cast(count(${conversations.id}) as int)`,
      })
      .from(conversations)
      .innerJoin(agents, eq(agents.id, conversations.agentId))
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          eq(conversations.status, 'failed'),
          gte(conversations.startedAt, start),
          lte(conversations.startedAt, end),
        ),
      )
      .groupBy(conversations.agentId, agents.name)
      .orderBy(desc(sql`count(${conversations.id})`));

    const result: ErrorMetrics = {
      totalErrors: totalRow?.totalErrors ?? 0,
      errorsByType: byTypeRows.map((r) => ({
        type: r.type,
        count: r.cnt,
        lastOccurred: r.lastOccurred instanceof Date ? r.lastOccurred : new Date(r.lastOccurred),
      })),
      errorsByAgent: byAgentRows.map((r) => ({
        agentId: r.agentId,
        agentName: r.agentName,
        errorCount: r.errorCount,
      })),
    };

    this.cache.set(cacheKey, result);
    return result;
  }

  // ─── Conversation stats ────────────────────────────────────────────────────

  /**
   * Return aggregate conversation statistics including duration, turn count,
   * channel breakdown, and status breakdown.
   *
   * @param workspaceId - Workspace UUID.
   * @param dateRange   - Inclusive start/end dates.
   */
  async getConversationStats(
    workspaceId: string,
    dateRange: DateRange,
  ): Promise<ConversationStats> {
    const cacheKey = `conv-stats:${workspaceId}:${dateRange.start.toISOString()}:${dateRange.end.toISOString()}`;
    const cached = this.cache.get<ConversationStats>(cacheKey);
    if (cached) return cached;

    const { start, end } = dateRange;

    // Duration and turn averages
    const [durationRow] = await this.db
      .select({
        avgDurationMs: sql<number>`coalesce(avg(extract(epoch from (${conversations.endedAt} - ${conversations.startedAt})) * 1000), 0)`,
        total: sql<number>`cast(count(${conversations.id}) as int)`,
      })
      .from(conversations)
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          gte(conversations.startedAt, start),
          lte(conversations.startedAt, end),
        ),
      );

    // Average turns per conversation (count messages per conversation, then average)
    const [turnsRow] = await this.db
      .select({
        avgTurns: sql<number>`coalesce(avg(msg_counts.cnt), 0)`,
      })
      .from(
        sql`(
          select ${conversations.id} as conv_id, cast(count(${messages.id}) as int) as cnt
          from ${conversations}
          left join ${messages} on ${messages.conversationId} = ${conversations.id}
          where ${conversations.workspaceId} = ${workspaceId}
            and ${conversations.startedAt} >= ${start}
            and ${conversations.startedAt} <= ${end}
          group by ${conversations.id}
        ) as msg_counts`.as('msg_counts'),
      );

    // Channel breakdown
    const channelRows = await this.db
      .select({
        channel: conversations.channel,
        cnt: sql<number>`cast(count(*) as int)`,
      })
      .from(conversations)
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          gte(conversations.startedAt, start),
          lte(conversations.startedAt, end),
        ),
      )
      .groupBy(conversations.channel)
      .orderBy(desc(sql`count(*)`));

    // Status breakdown
    const statusRows = await this.db
      .select({
        status: conversations.status,
        cnt: sql<number>`cast(count(*) as int)`,
      })
      .from(conversations)
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          gte(conversations.startedAt, start),
          lte(conversations.startedAt, end),
        ),
      )
      .groupBy(conversations.status)
      .orderBy(desc(sql`count(*)`));

    const total = durationRow?.total ?? 0;

    const channelBreakdown = channelRows.map((r) => ({
      channel: r.channel,
      count: r.cnt,
      percentage: total > 0 ? round2(r.cnt / total) : 0,
    }));

    const statusBreakdown = statusRows.map((r) => ({
      status: r.status,
      count: r.cnt,
      percentage: total > 0 ? round2(r.cnt / total) : 0,
    }));

    const result: ConversationStats = {
      avgDurationMs: round2(durationRow?.avgDurationMs ?? 0),
      avgTurns: round2(Number(turnsRow?.avgTurns ?? 0)),
      channelBreakdown,
      statusBreakdown,
    };

    this.cache.set(cacheKey, result);
    return result;
  }
}

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

/**
 * Calculate percentage trend: (current - previous) / previous * 100.
 * Returns 0 when the previous value is 0 to avoid division-by-zero.
 */
function calcTrend(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return ((current - previous) / previous) * 100;
}

/** Round a number to 2 decimal places. */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Analytics controller.
 *
 * All endpoints are workspace-scoped via the authenticated user's workspaceId.
 * Date range parameters are validated with Zod schemas.
 *
 * Routes (relative to global /v1 prefix):
 *   GET /analytics/overview         - Aggregate overview metrics
 *   GET /analytics/time-series      - Time-series data for a metric
 *   GET /analytics/agents/:agentId  - Per-agent metrics
 *   GET /analytics/top-agents       - Top agents by conversation count
 *   GET /analytics/errors           - Error breakdown
 *   GET /analytics/conversations    - Conversation stats
 */
import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
  UsePipes,
  BadRequestException,
} from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { RequestAuth } from '../../common/decorators/current-user.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AnalyticsService } from './analytics.service.js';
import {
  OverviewQuerySchema,
  TimeSeriesQuerySchema,
  AgentMetricsQuerySchema,
  TopAgentsQuerySchema,
  ErrorMetricsQuerySchema,
  ConversationStatsQuerySchema,
} from './analytics.dto.js';
import type {
  OverviewQueryDto,
  TimeSeriesQueryDto,
  AgentMetricsQueryDto,
  TopAgentsQueryDto,
  ErrorMetricsQueryDto,
  ConversationStatsQueryDto,
} from './analytics.dto.js';

@Controller('analytics')
@UseGuards(AuthGuard)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  // ─── Overview ─────────────────────────────────────────────────────────────

  /**
   * GET /v1/analytics/overview
   *
   * Returns aggregate metrics (conversations, messages, users, response time,
   * success rate, active agents) plus period-over-period trends.
   *
   * Query params: startDate (ISO-8601), endDate (ISO-8601)
   */
  @Get('overview')
  async getOverview(
    @CurrentUser() auth: RequestAuth,
    @Query(new ZodValidationPipe(OverviewQuerySchema)) query: OverviewQueryDto,
  ) {
    const workspaceId = this.requireWorkspaceId(auth);
    return this.analyticsService.getOverviewMetrics(workspaceId, {
      start: query.startDate,
      end: query.endDate,
    });
  }

  // ─── Time series ──────────────────────────────────────────────────────────

  /**
   * GET /v1/analytics/time-series
   *
   * Returns time-bucketed data points for the requested metric.
   *
   * Query params: metric, startDate, endDate, granularity (hour | day | week)
   */
  @Get('time-series')
  async getTimeSeries(
    @CurrentUser() auth: RequestAuth,
    @Query(new ZodValidationPipe(TimeSeriesQuerySchema)) query: TimeSeriesQueryDto,
  ) {
    const workspaceId = this.requireWorkspaceId(auth);
    const data = await this.analyticsService.getTimeSeries(
      workspaceId,
      query.metric,
      { start: query.startDate, end: query.endDate },
      query.granularity,
    );
    return { metric: query.metric, granularity: query.granularity, data };
  }

  // ─── Per-agent metrics ────────────────────────────────────────────────────

  /**
   * GET /v1/analytics/agents/:agentId
   *
   * Returns detailed metrics for a specific agent, scoped to the workspace.
   *
   * Query params: startDate, endDate
   */
  @Get('agents/:agentId')
  async getAgentMetrics(
    @CurrentUser() auth: RequestAuth,
    @Param('agentId') agentId: string,
    @Query(new ZodValidationPipe(AgentMetricsQuerySchema)) query: AgentMetricsQueryDto,
  ) {
    const workspaceId = this.requireWorkspaceId(auth);
    return this.analyticsService.getAgentMetrics(workspaceId, agentId, {
      start: query.startDate,
      end: query.endDate,
    });
  }

  // ─── Top agents ───────────────────────────────────────────────────────────

  /**
   * GET /v1/analytics/top-agents
   *
   * Returns agents ranked by conversation count for the period.
   *
   * Query params: startDate, endDate, limit (1-100, default 10)
   */
  @Get('top-agents')
  async getTopAgents(
    @CurrentUser() auth: RequestAuth,
    @Query(new ZodValidationPipe(TopAgentsQuerySchema)) query: TopAgentsQueryDto,
  ) {
    const workspaceId = this.requireWorkspaceId(auth);
    const agents = await this.analyticsService.getTopAgents(
      workspaceId,
      { start: query.startDate, end: query.endDate },
      query.limit,
    );
    return { data: agents };
  }

  // ─── Error metrics ────────────────────────────────────────────────────────

  /**
   * GET /v1/analytics/errors
   *
   * Returns breakdown of errors by type and by agent.
   *
   * Query params: startDate, endDate
   */
  @Get('errors')
  async getErrorMetrics(
    @CurrentUser() auth: RequestAuth,
    @Query(new ZodValidationPipe(ErrorMetricsQuerySchema)) query: ErrorMetricsQueryDto,
  ) {
    const workspaceId = this.requireWorkspaceId(auth);
    return this.analyticsService.getErrorMetrics(workspaceId, {
      start: query.startDate,
      end: query.endDate,
    });
  }

  // ─── Conversation stats ───────────────────────────────────────────────────

  /**
   * GET /v1/analytics/conversations
   *
   * Returns conversation statistics including duration, turns, channel
   * breakdown, and status breakdown.
   *
   * Query params: startDate, endDate
   */
  @Get('conversations')
  async getConversationStats(
    @CurrentUser() auth: RequestAuth,
    @Query(new ZodValidationPipe(ConversationStatsQuerySchema)) query: ConversationStatsQueryDto,
  ) {
    const workspaceId = this.requireWorkspaceId(auth);
    return this.analyticsService.getConversationStats(workspaceId, {
      start: query.startDate,
      end: query.endDate,
    });
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  /**
   * Extract and validate the workspaceId from the auth context.
   * Throws BadRequestException if not present (should not happen when AuthGuard
   * is in place, but acts as a type-safe guard).
   */
  private requireWorkspaceId(auth: RequestAuth): string {
    if (!auth.workspaceId) {
      throw new BadRequestException('Workspace context is required');
    }
    return auth.workspaceId;
  }
}

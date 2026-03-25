import {
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { CurrentUser, AuthenticatedUser } from '../../common/decorators/current-user.decorator.js';
import { AnalyticsService } from './analytics.service.js';

/**
 * Analytics controller.
 *
 * Routes (relative to global /v1 prefix):
 *   GET /analytics/overview       - Aggregate metrics summary
 *   GET /analytics/conversations  - Conversation time-series
 *   GET /analytics/errors         - Error log
 *
 * Common query params: from, to, agentId, channel
 */
@Controller('analytics')
@UseGuards(AuthGuard)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  /** GET /v1/analytics/overview */
  @Get('overview')
  async getOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('agentId') agentId?: string,
    @Query('channel') channel?: string,
  ) {
    // TODO: implement
    void agentId; void channel;
    return {
      period: { from: from ?? '2026-01-01', to: to ?? new Date().toISOString() },
      workspaceId: user.workspaceId,
      totalConversations: 0,
      totalMessages: 0,
      uniqueUsers: 0,
      avgMessagesPerConversation: 0,
      avgResponseTimeMs: 0,
      successRate: 1,
      errorRate: 0,
      byChannel: {},
    };
  }

  /** GET /v1/analytics/conversations */
  @Get('conversations')
  async getConversationTimeSeries(
    @CurrentUser() user: AuthenticatedUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('agentId') agentId?: string,
    @Query('channel') channel?: string,
  ) {
    // TODO: implement — daily/hourly bucketed conversation counts
    void from; void to; void agentId; void channel;
    return { data: [], workspaceId: user.workspaceId };
  }

  /** GET /v1/analytics/errors */
  @Get('errors')
  async getErrorLog(
    @CurrentUser() user: AuthenticatedUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('agentId') agentId?: string,
  ) {
    // TODO: implement — paginated error events with stack traces
    void from; void to; void agentId;
    return { data: [], workspaceId: user.workspaceId };
  }
}

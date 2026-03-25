import { Injectable } from '@nestjs/common';

/**
 * Analytics service.
 * Aggregates metrics from conversation and message data.
 *
 * TODO: Inject Drizzle DB client.
 * TODO: Implement async aggregation via Redis Streams / analytics-writer job.
 */
@Injectable()
export class AnalyticsService {
  /** Get aggregate overview metrics for a workspace in a time range. */
  async getOverview(
    _workspaceId: string,
    _filters?: {
      from?: Date;
      to?: Date;
      agentId?: string;
      channel?: string;
    },
  ): Promise<Record<string, unknown>> {
    // TODO: implement — aggregate conversations and messages
    return {};
  }

  /** Get conversation count time-series bucketed by day or hour. */
  async getConversationTimeSeries(
    _workspaceId: string,
    _filters?: {
      from?: Date;
      to?: Date;
      agentId?: string;
      channel?: string;
      granularity?: 'hour' | 'day';
    },
  ): Promise<Array<{ timestamp: string; count: number }>> {
    // TODO: implement
    return [];
  }

  /** Get recent error events for a workspace. */
  async getErrorLog(
    _workspaceId: string,
    _filters?: {
      from?: Date;
      to?: Date;
      agentId?: string;
      limit?: number;
      offset?: number;
    },
  ): Promise<Record<string, unknown>[]> {
    // TODO: implement
    return [];
  }
}

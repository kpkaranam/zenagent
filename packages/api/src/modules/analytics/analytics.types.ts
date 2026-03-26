/**
 * Analytics module type definitions.
 * Shared interfaces for analytics service responses.
 */

export interface DateRange {
  start: Date;
  end: Date;
}

export type TimeSeriesMetric =
  | 'conversations'
  | 'messages'
  | 'unique_users'
  | 'response_time'
  | 'error_rate';

export type Granularity = 'hour' | 'day' | 'week';

export interface TimeSeriesData {
  timestamp: string;
  value: number;
}

export interface OverviewMetrics {
  totalConversations: number;
  totalMessages: number;
  uniqueUsers: number;
  avgMessagesPerConversation: number;
  avgResponseTimeMs: number;
  /** Percentage of conversations with status 'completed' vs all terminal statuses. */
  successRate: number;
  activeAgents: number;
  /** Trend vs previous same-length period: positive = growth, negative = decline. */
  conversationsTrend: number;
  messagesTrend: number;
}

export interface AgentMetrics {
  agentId: string;
  agentName: string;
  conversations: number;
  messages: number;
  avgResponseTimeMs: number;
  successRate: number;
  topQueries: string[];
}

export interface AgentSummary {
  agentId: string;
  agentName: string;
  conversations: number;
}

export interface ErrorMetrics {
  totalErrors: number;
  errorsByType: Array<{ type: string; count: number; lastOccurred: Date }>;
  errorsByAgent: Array<{ agentId: string; agentName: string; errorCount: number }>;
}

export interface ConversationStats {
  avgDurationMs: number;
  avgTurns: number;
  channelBreakdown: Array<{ channel: string; count: number; percentage: number }>;
  statusBreakdown: Array<{ status: string; count: number; percentage: number }>;
}

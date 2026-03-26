/**
 * Mock analytics data for UI development.
 * Replace with real API calls when the backend is connected.
 */

// ---------------------------------------------------------------------------
// Time-series helpers
// ---------------------------------------------------------------------------

function daysAgo(n: number): string {
  const d = new Date("2026-03-26T00:00:00.000Z");
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Overview metrics
// ---------------------------------------------------------------------------

export interface MetricSummary {
  value: number;
  prev: number;
  /** formatted display string */
  formatted: string;
  /** formatted trend percentage, e.g. "+12.3%" */
  trend: string;
  /** positive or negative direction */
  direction: "up" | "down" | "flat";
}

function makeTrend(value: number, prev: number, format: (n: number) => string): MetricSummary {
  const pct = prev === 0 ? 0 : ((value - prev) / prev) * 100;
  const direction: MetricSummary["direction"] =
    Math.abs(pct) < 0.5 ? "flat" : pct > 0 ? "up" : "down";
  const sign = pct > 0 ? "+" : "";
  return {
    value,
    prev,
    formatted: format(value),
    trend: `${sign}${pct.toFixed(1)}%`,
    direction,
  };
}

export const MOCK_OVERVIEW_7D = {
  totalConversations: makeTrend(1_248, 1_116, (n) => n.toLocaleString()),
  totalMessages: makeTrend(14_892, 13_204, (n) => n.toLocaleString()),
  uniqueUsers: makeTrend(834, 901, (n) => n.toLocaleString()),
  avgResponseTimeMs: makeTrend(1_340, 1_580, (n) => `${(n / 1000).toFixed(2)}s`),
};

export const MOCK_OVERVIEW_30D = {
  totalConversations: makeTrend(5_104, 4_230, (n) => n.toLocaleString()),
  totalMessages: makeTrend(61_248, 49_810, (n) => n.toLocaleString()),
  uniqueUsers: makeTrend(3_201, 2_980, (n) => n.toLocaleString()),
  avgResponseTimeMs: makeTrend(1_410, 1_600, (n) => `${(n / 1000).toFixed(2)}s`),
};

export const MOCK_OVERVIEW_90D = {
  totalConversations: makeTrend(14_820, 11_004, (n) => n.toLocaleString()),
  totalMessages: makeTrend(181_040, 134_890, (n) => n.toLocaleString()),
  uniqueUsers: makeTrend(9_844, 7_210, (n) => n.toLocaleString()),
  avgResponseTimeMs: makeTrend(1_490, 1_720, (n) => `${(n / 1000).toFixed(2)}s`),
};

// ---------------------------------------------------------------------------
// Time-series data points
// ---------------------------------------------------------------------------

export interface DailyPoint {
  date: string;
  conversations: number;
  messages: number;
  responseTimeMs: number;
  errorRate: number;
}

export const MOCK_DAILY_7D: DailyPoint[] = [
  { date: daysAgo(6), conversations: 168, messages: 2_014, responseTimeMs: 1_460, errorRate: 1.2 },
  { date: daysAgo(5), conversations: 184, messages: 2_208, responseTimeMs: 1_390, errorRate: 0.9 },
  { date: daysAgo(4), conversations: 156, messages: 1_872, responseTimeMs: 1_510, errorRate: 2.1 },
  { date: daysAgo(3), conversations: 201, messages: 2_412, responseTimeMs: 1_280, errorRate: 0.7 },
  { date: daysAgo(2), conversations: 190, messages: 2_280, responseTimeMs: 1_320, errorRate: 1.4 },
  { date: daysAgo(1), conversations: 176, messages: 2_112, responseTimeMs: 1_340, errorRate: 1.1 },
  { date: daysAgo(0), conversations: 173, messages: 1_994, responseTimeMs: 1_310, errorRate: 0.8 },
];

export const MOCK_DAILY_30D: DailyPoint[] = Array.from({ length: 30 }, (_, i) => ({
  date: daysAgo(29 - i),
  conversations: 140 + Math.round(Math.sin(i * 0.4) * 60 + Math.random() * 40),
  messages: 1_600 + Math.round(Math.sin(i * 0.4) * 700 + Math.random() * 400),
  responseTimeMs: 1_300 + Math.round(Math.cos(i * 0.3) * 200 + Math.random() * 100),
  errorRate: parseFloat((0.5 + Math.abs(Math.sin(i * 0.5)) * 1.8).toFixed(1)),
}));

export const MOCK_DAILY_90D: DailyPoint[] = Array.from({ length: 90 }, (_, i) => ({
  date: daysAgo(89 - i),
  conversations: 120 + Math.round(Math.sin(i * 0.15) * 80 + Math.random() * 50),
  messages: 1_400 + Math.round(Math.sin(i * 0.15) * 900 + Math.random() * 500),
  responseTimeMs: 1_500 + Math.round(Math.cos(i * 0.1) * 300 + Math.random() * 150),
  errorRate: parseFloat((0.4 + Math.abs(Math.sin(i * 0.2)) * 2.2).toFixed(1)),
}));

// ---------------------------------------------------------------------------
// Top agents table
// ---------------------------------------------------------------------------

export interface AgentStats {
  agentId: string;
  agentName: string;
  conversations: number;
  messages: number;
  successRate: number;
  avgResponseTimeMs: number;
}

export const MOCK_TOP_AGENTS_7D: AgentStats[] = [
  {
    agentId: "agent_01",
    agentName: "Customer Support Agent",
    conversations: 712,
    messages: 8_544,
    successRate: 96.8,
    avgResponseTimeMs: 1_240,
  },
  {
    agentId: "agent_02",
    agentName: "Sales Qualifier",
    conversations: 348,
    messages: 4_176,
    successRate: 89.1,
    avgResponseTimeMs: 1_580,
  },
  {
    agentId: "agent_03",
    agentName: "Onboarding Assistant",
    conversations: 188,
    messages: 2_172,
    successRate: 94.2,
    avgResponseTimeMs: 1_110,
  },
];

// ---------------------------------------------------------------------------
// Channel breakdown
// ---------------------------------------------------------------------------

export interface ChannelBreakdown {
  channel: string;
  conversations: number;
  color: string;
}

export const MOCK_CHANNEL_BREAKDOWN: ChannelBreakdown[] = [
  { channel: "Web", conversations: 868, color: "#6366f1" },
  { channel: "Slack", conversations: 248, color: "#22d3ee" },
  { channel: "Webhook", conversations: 132, color: "#f59e0b" },
];

// ---------------------------------------------------------------------------
// Conversations
// ---------------------------------------------------------------------------

export type ConversationStatus = "completed" | "active" | "error" | "abandoned";
export type ConversationChannel = "web" | "slack" | "webhook";

export interface ConversationMessage {
  id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  timestamp: string;
  toolName?: string;
  toolInput?: string;
  toolOutput?: string;
}

export interface ConversationCitation {
  documentName: string;
  excerpt: string;
  score: number;
}

export interface Conversation {
  id: string;
  agentId: string;
  agentName: string;
  userId: string;
  channel: ConversationChannel;
  status: ConversationStatus;
  messageCount: number;
  durationSec: number;
  startedAt: string;
  endedAt?: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  messages: ConversationMessage[];
  citations?: ConversationCitation[];
}

export const MOCK_CONVERSATIONS: Conversation[] = [
  {
    id: "conv_001",
    agentId: "agent_01",
    agentName: "Customer Support Agent",
    userId: "user_a81f",
    channel: "web",
    status: "completed",
    messageCount: 8,
    durationSec: 214,
    startedAt: "2026-03-26T09:14:00.000Z",
    endedAt: "2026-03-26T09:17:34.000Z",
    inputTokens: 1_240,
    outputTokens: 680,
    costUsd: 0.0182,
    citations: [
      {
        documentName: "return-policy-2026.pdf",
        excerpt:
          "Acme Corp accepts returns within 30 days of purchase for most items. Items must be in original condition with all packaging intact.",
        score: 0.93,
      },
    ],
    messages: [
      {
        id: "msg_001_01",
        role: "user",
        content: "Hi, I'd like to return an order I placed last week.",
        timestamp: "2026-03-26T09:14:00.000Z",
      },
      {
        id: "msg_001_02",
        role: "assistant",
        content:
          "Hello! I'd be happy to help you with a return. Could you please provide your order number so I can look it up?",
        timestamp: "2026-03-26T09:14:03.000Z",
      },
      {
        id: "msg_001_03",
        role: "user",
        content: "Sure, it's ORD-29841.",
        timestamp: "2026-03-26T09:14:22.000Z",
      },
      {
        id: "msg_001_04",
        role: "tool",
        content: "",
        toolName: "lookup_order",
        toolInput: JSON.stringify({ order_id: "ORD-29841" }),
        toolOutput: JSON.stringify({
          orderId: "ORD-29841",
          status: "delivered",
          deliveredAt: "2026-03-20T14:30:00Z",
          items: [{ name: "Acme Wireless Keyboard", qty: 1, price: 79.99 }],
        }),
        timestamp: "2026-03-26T09:14:25.000Z",
      },
      {
        id: "msg_001_05",
        role: "assistant",
        content:
          "I found your order ORD-29841 — a Wireless Keyboard delivered on March 20th. Since it was delivered within the last 30 days, it is eligible for a return. Would you like me to initiate the return process?",
        timestamp: "2026-03-26T09:14:28.000Z",
      },
      {
        id: "msg_001_06",
        role: "user",
        content: "Yes please, the keyboard has a defective key.",
        timestamp: "2026-03-26T09:15:10.000Z",
      },
      {
        id: "msg_001_07",
        role: "assistant",
        content:
          "I've initiated a return for order ORD-29841 due to a defective item. You will receive a prepaid return label at your registered email within the next 1–2 hours. Once we receive the item, your refund will be processed within 5–7 business days.",
        timestamp: "2026-03-26T09:15:14.000Z",
      },
      {
        id: "msg_001_08",
        role: "user",
        content: "Great, thank you so much!",
        timestamp: "2026-03-26T09:17:34.000Z",
      },
    ],
  },
  {
    id: "conv_002",
    agentId: "agent_02",
    agentName: "Sales Qualifier",
    userId: "user_b92c",
    channel: "slack",
    status: "completed",
    messageCount: 12,
    durationSec: 428,
    startedAt: "2026-03-26T08:30:00.000Z",
    endedAt: "2026-03-26T08:37:08.000Z",
    inputTokens: 2_180,
    outputTokens: 1_140,
    costUsd: 0.0341,
    messages: [
      {
        id: "msg_002_01",
        role: "user",
        content: "Hey, I came across ZenAgent and I'm curious if it could work for our team.",
        timestamp: "2026-03-26T08:30:00.000Z",
      },
      {
        id: "msg_002_02",
        role: "assistant",
        content:
          "Great to hear that! I'd love to learn more about your use case. What kind of work does your team do, and what problem are you hoping an AI agent might solve?",
        timestamp: "2026-03-26T08:30:04.000Z",
      },
      {
        id: "msg_002_03",
        role: "user",
        content:
          "We're a B2B SaaS company with about 50 people. Our support team is overwhelmed with Tier-1 tickets.",
        timestamp: "2026-03-26T08:31:15.000Z",
      },
      {
        id: "msg_002_04",
        role: "assistant",
        content:
          "That's a perfect fit for ZenAgent. Many teams your size see a 60–70% deflection rate on Tier-1 tickets with our Customer Support agent template. What channels do your customers use to reach support today?",
        timestamp: "2026-03-26T08:31:19.000Z",
      },
      {
        id: "msg_002_05",
        role: "user",
        content: "Mainly email and web chat.",
        timestamp: "2026-03-26T08:33:00.000Z",
      },
      {
        id: "msg_002_06",
        role: "assistant",
        content:
          "Perfect — ZenAgent supports both natively. Do you have a ballpark budget for tooling like this? Just so I can suggest the right plan.",
        timestamp: "2026-03-26T08:33:04.000Z",
      },
    ],
  },
  {
    id: "conv_003",
    agentId: "agent_01",
    agentName: "Customer Support Agent",
    userId: "user_c45d",
    channel: "web",
    status: "error",
    messageCount: 4,
    durationSec: 62,
    startedAt: "2026-03-26T07:52:00.000Z",
    endedAt: "2026-03-26T07:53:02.000Z",
    inputTokens: 540,
    outputTokens: 120,
    costUsd: 0.0041,
    messages: [
      {
        id: "msg_003_01",
        role: "user",
        content: "What is the status of my shipment for order ORD-99102?",
        timestamp: "2026-03-26T07:52:00.000Z",
      },
      {
        id: "msg_003_02",
        role: "tool",
        content: "",
        toolName: "lookup_order",
        toolInput: JSON.stringify({ order_id: "ORD-99102" }),
        toolOutput: JSON.stringify({ error: "Order not found" }),
        timestamp: "2026-03-26T07:52:03.000Z",
      },
      {
        id: "msg_003_03",
        role: "assistant",
        content:
          "I wasn't able to find an order with that number. Could you double-check the order ID? It should be in your confirmation email.",
        timestamp: "2026-03-26T07:52:05.000Z",
      },
      {
        id: "msg_003_04",
        role: "user",
        content: "That IS the right number. Your system is broken!",
        timestamp: "2026-03-26T07:53:02.000Z",
      },
    ],
  },
  {
    id: "conv_004",
    agentId: "agent_03",
    agentName: "Onboarding Assistant",
    userId: "user_d78e",
    channel: "web",
    status: "completed",
    messageCount: 6,
    durationSec: 185,
    startedAt: "2026-03-25T16:40:00.000Z",
    endedAt: "2026-03-25T16:43:05.000Z",
    inputTokens: 890,
    outputTokens: 420,
    costUsd: 0.0098,
    messages: [
      {
        id: "msg_004_01",
        role: "user",
        content: "I just signed up. How do I create my first agent?",
        timestamp: "2026-03-25T16:40:00.000Z",
      },
      {
        id: "msg_004_02",
        role: "assistant",
        content:
          "Welcome! Creating your first agent is quick. Head to the Agents section in the sidebar, then click \"New Agent\". You can start from a template or build from scratch.",
        timestamp: "2026-03-25T16:40:04.000Z",
      },
      {
        id: "msg_004_03",
        role: "user",
        content: "What templates are available?",
        timestamp: "2026-03-25T16:41:20.000Z",
      },
      {
        id: "msg_004_04",
        role: "assistant",
        content:
          "We have templates for Customer Support, Sales Qualification, HR FAQ, IT Helpdesk, and more. Each template includes a pre-built system prompt and suggested tools so you can go live in minutes.",
        timestamp: "2026-03-25T16:41:23.000Z",
      },
      {
        id: "msg_004_05",
        role: "user",
        content: "Great, I'll start with Customer Support. Thanks!",
        timestamp: "2026-03-25T16:43:00.000Z",
      },
      {
        id: "msg_004_06",
        role: "assistant",
        content:
          "Excellent choice! Let me know if you have any questions as you set it up. Good luck!",
        timestamp: "2026-03-25T16:43:05.000Z",
      },
    ],
  },
  {
    id: "conv_005",
    agentId: "agent_02",
    agentName: "Sales Qualifier",
    userId: "user_e11f",
    channel: "webhook",
    status: "abandoned",
    messageCount: 2,
    durationSec: 28,
    startedAt: "2026-03-25T14:10:00.000Z",
    endedAt: "2026-03-25T14:10:28.000Z",
    inputTokens: 210,
    outputTokens: 95,
    costUsd: 0.0018,
    messages: [
      {
        id: "msg_005_01",
        role: "user",
        content: "Tell me more about pricing.",
        timestamp: "2026-03-25T14:10:00.000Z",
      },
      {
        id: "msg_005_02",
        role: "assistant",
        content:
          "We offer three plans — Starter, Pro, and Enterprise. Pricing depends on your usage volume and team size. Could you share a bit about your company so I can suggest the best fit?",
        timestamp: "2026-03-25T14:10:04.000Z",
      },
    ],
  },
  {
    id: "conv_006",
    agentId: "agent_01",
    agentName: "Customer Support Agent",
    userId: "user_f23g",
    channel: "web",
    status: "completed",
    messageCount: 5,
    durationSec: 142,
    startedAt: "2026-03-25T11:05:00.000Z",
    endedAt: "2026-03-25T11:07:22.000Z",
    inputTokens: 720,
    outputTokens: 360,
    costUsd: 0.0112,
    messages: [
      {
        id: "msg_006_01",
        role: "user",
        content: "Do you ship internationally?",
        timestamp: "2026-03-25T11:05:00.000Z",
      },
      {
        id: "msg_006_02",
        role: "assistant",
        content:
          "Yes! We ship to 45+ countries. Delivery times vary by destination, typically 7–21 business days. Customers are responsible for any import duties or taxes.",
        timestamp: "2026-03-25T11:05:04.000Z",
      },
      {
        id: "msg_006_03",
        role: "user",
        content: "What about to Canada?",
        timestamp: "2026-03-25T11:06:00.000Z",
      },
      {
        id: "msg_006_04",
        role: "assistant",
        content:
          "Canada is one of our most common shipping destinations. Typical delivery is 5–10 business days. Duties and taxes may apply depending on the order value.",
        timestamp: "2026-03-25T11:06:03.000Z",
      },
      {
        id: "msg_006_05",
        role: "user",
        content: "Perfect, thanks!",
        timestamp: "2026-03-25T11:07:22.000Z",
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export type ErrorType =
  | "tool_call_failed"
  | "llm_timeout"
  | "context_window_exceeded"
  | "rate_limit"
  | "validation_error"
  | "unknown";

export interface AgentError {
  id: string;
  timestamp: string;
  agentId: string;
  agentName: string;
  errorType: ErrorType;
  message: string;
  stackTrace?: string;
  conversationId?: string;
  contextMessages: ConversationMessage[];
}

export const MOCK_ERRORS: AgentError[] = [
  {
    id: "err_001",
    timestamp: "2026-03-26T09:52:14.000Z",
    agentId: "agent_01",
    agentName: "Customer Support Agent",
    errorType: "tool_call_failed",
    message: "Tool 'lookup_order' returned non-200 status: 503 Service Unavailable",
    stackTrace: `Error: Tool call failed
  at ToolRunner.execute (tool-runner.ts:142)
  at AgentLoop.step (agent-loop.ts:89)
  at AgentLoop.run (agent-loop.ts:54)
  at ConversationHandler.handle (conversation.ts:31)`,
    conversationId: "conv_003",
    contextMessages: [
      {
        id: "ctx_001_01",
        role: "user",
        content: "What is the status of my shipment for order ORD-99102?",
        timestamp: "2026-03-26T09:52:10.000Z",
      },
      {
        id: "ctx_001_02",
        role: "tool",
        content: "",
        toolName: "lookup_order",
        toolInput: JSON.stringify({ order_id: "ORD-99102" }),
        toolOutput: JSON.stringify({ error: "Order not found" }),
        timestamp: "2026-03-26T09:52:14.000Z",
      },
    ],
  },
  {
    id: "err_002",
    timestamp: "2026-03-26T08:14:02.000Z",
    agentId: "agent_02",
    agentName: "Sales Qualifier",
    errorType: "llm_timeout",
    message: "LLM provider request timed out after 30000ms (model: claude-3-5-sonnet-20241022)",
    stackTrace: `TimeoutError: LLM request timed out
  at LLMClient.complete (llm-client.ts:78)
  at AgentLoop.step (agent-loop.ts:94)
  at AgentLoop.run (agent-loop.ts:54)`,
    conversationId: "conv_002",
    contextMessages: [
      {
        id: "ctx_002_01",
        role: "user",
        content: "We need a solution that can handle 10,000 conversations per day.",
        timestamp: "2026-03-26T08:13:58.000Z",
      },
    ],
  },
  {
    id: "err_003",
    timestamp: "2026-03-26T07:33:45.000Z",
    agentId: "agent_01",
    agentName: "Customer Support Agent",
    errorType: "rate_limit",
    message: "OpenAI rate limit exceeded: 429 Too Many Requests. Retry after 60s.",
    conversationId: undefined,
    contextMessages: [],
  },
  {
    id: "err_004",
    timestamp: "2026-03-25T22:10:18.000Z",
    agentId: "agent_02",
    agentName: "Sales Qualifier",
    errorType: "context_window_exceeded",
    message:
      "Token count 16,432 exceeds model context window 16,384 (model: claude-3-5-sonnet-20241022)",
    stackTrace: `ContextWindowError: Token count exceeds limit
  at TokenCounter.validate (token-counter.ts:34)
  at AgentLoop.step (agent-loop.ts:67)
  at AgentLoop.run (agent-loop.ts:54)`,
    conversationId: "conv_002",
    contextMessages: [
      {
        id: "ctx_004_01",
        role: "user",
        content: "Can you summarize everything we discussed about our enterprise requirements?",
        timestamp: "2026-03-25T22:10:15.000Z",
      },
    ],
  },
  {
    id: "err_005",
    timestamp: "2026-03-25T18:44:33.000Z",
    agentId: "agent_01",
    agentName: "Customer Support Agent",
    errorType: "validation_error",
    message: "Agent response failed output schema validation: required field 'intent' missing",
    stackTrace: `ValidationError: Schema validation failed
  at OutputValidator.validate (output-validator.ts:52)
  at AgentLoop.step (agent-loop.ts:110)`,
    conversationId: "conv_006",
    contextMessages: [],
  },
  {
    id: "err_006",
    timestamp: "2026-03-25T14:22:09.000Z",
    agentId: "agent_02",
    agentName: "Sales Qualifier",
    errorType: "tool_call_failed",
    message: "Tool 'schedule_demo' returned error: calendar service authentication failed",
    stackTrace: `Error: Calendar service auth failure
  at CalendarTool.execute (calendar-tool.ts:88)
  at ToolRunner.execute (tool-runner.ts:142)
  at AgentLoop.step (agent-loop.ts:89)`,
    conversationId: undefined,
    contextMessages: [],
  },
  {
    id: "err_007",
    timestamp: "2026-03-24T11:08:51.000Z",
    agentId: "agent_01",
    agentName: "Customer Support Agent",
    errorType: "unknown",
    message: "Unexpected error during conversation handling: Cannot read properties of undefined",
    stackTrace: `TypeError: Cannot read properties of undefined (reading 'id')
  at ConversationHandler.handle (conversation.ts:48)
  at MessageRouter.route (router.ts:22)`,
    conversationId: undefined,
    contextMessages: [],
  },
];

// ---------------------------------------------------------------------------
// Error summary stats
// ---------------------------------------------------------------------------

export interface ErrorSummary {
  totalErrors: number;
  errorsToday: number;
  mostCommonType: ErrorType;
  mostCommonTypeCount: number;
}

export const MOCK_ERROR_SUMMARY: ErrorSummary = {
  totalErrors: 7,
  errorsToday: 3,
  mostCommonType: "tool_call_failed",
  mostCommonTypeCount: 2,
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function formatDuration(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

export function formatCost(usd: number): string {
  return `$${usd.toFixed(4)}`;
}

export function formatTokens(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k`;
  return count.toString();
}

export function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export const ERROR_TYPE_LABELS: Record<ErrorType, string> = {
  tool_call_failed: "Tool Call Failed",
  llm_timeout: "LLM Timeout",
  context_window_exceeded: "Context Window Exceeded",
  rate_limit: "Rate Limit",
  validation_error: "Validation Error",
  unknown: "Unknown",
};

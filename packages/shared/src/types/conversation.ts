/**
 * Conversation and message shared TypeScript types and interfaces.
 * A Conversation is a session between an end-user and an agent over a given channel.
 * Messages are the individual turns within a conversation.
 */

import type { ChannelType } from './channel.js';

// ---------------------------------------------------------------------------
// Conversation
// ---------------------------------------------------------------------------

/** Lifecycle status of a conversation. */
export type ConversationStatus = 'active' | 'completed' | 'failed' | 'abandoned';

/** A single conversation session between an end-user and an agent. */
export interface Conversation {
  /** UUID primary key. */
  id: string;
  /** UUID of the agent handling this conversation. */
  agentId: string;
  /** UUID of the workspace that owns the agent. */
  workspaceId: string;
  /** Channel surface over which this conversation is occurring. */
  channel: ChannelType;
  /** External conversation identifier in the source channel (e.g. Slack thread `ts`). */
  channelConversationId?: string;
  /** Current lifecycle status. */
  status: ConversationStatus;
  /**
   * Anonymous or identified end-user identifier.
   * For web widget sessions this may be a fingerprint or auth token sub.
   */
  endUserId?: string;
  /** Arbitrary metadata bag (e.g. UTM parameters, locale, custom attributes). */
  metadata?: Record<string, unknown>;
  /** ISO-8601 timestamp when the conversation began. */
  startedAt: string;
  /** ISO-8601 timestamp when the conversation ended, if it has ended. */
  endedAt?: string;
  /** ISO-8601 creation timestamp (same as startedAt for most cases). */
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

/** Role of the author of a message within a conversation. */
export type MessageRole = 'user' | 'assistant' | 'system' | 'tool';

/** A single tool invocation requested by the assistant. */
export interface ToolCall {
  /** Unique identifier for this tool call within the message. */
  id: string;
  /** Name of the tool being called. */
  name: string;
  /** Arguments passed to the tool, serialised as a JSON string or object. */
  arguments: Record<string, unknown>;
}

/** The result of a tool invocation. */
export interface ToolResult {
  /** Identifier matching the `ToolCall.id` this result is for. */
  toolCallId: string;
  /** Tool output content (string or structured data). */
  content: string;
  /** Whether the tool execution resulted in an error. */
  isError?: boolean;
}

/** Per-message metadata captured for analytics and debugging. */
export interface MessageMetadata {
  /** Number of prompt tokens consumed (when available from the LLM response). */
  promptTokens?: number;
  /** Number of completion tokens generated. */
  completionTokens?: number;
  /** Wall-clock latency in milliseconds for the LLM call. */
  latencyMs?: number;
  /** LLM provider that served this response. */
  provider?: string;
  /** Model identifier used for this response. */
  model?: string;
}

/** A single message (turn) within a conversation. */
export interface Message {
  /** UUID primary key. */
  id: string;
  /** UUID of the parent conversation. */
  conversationId: string;
  /** Role of the message author. */
  role: MessageRole;
  /** Text content of the message. */
  content: string;
  /** Tool calls requested by the assistant in this message, if any. */
  toolCalls?: ToolCall[];
  /** Results of previously requested tool calls, if any. */
  toolResults?: ToolResult[];
  /** Optional metadata for analytics and debugging (token counts, latency, etc.). */
  metadata?: MessageMetadata;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
}

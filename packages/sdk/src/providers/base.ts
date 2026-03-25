/**
 * LLMProvider interface — the contract that all provider adapters must satisfy.
 */

import type { ChatMessage as MemoryChatMessage } from '../core/memory.js';

// ---------------------------------------------------------------------------
// Request / response types (original, used by LLMProvider interface)
// ---------------------------------------------------------------------------

export interface LLMChatRequest {
  messages: MemoryChatMessage[];
  model: string;
  temperature?: number;
  maxTokens?: number;
  /** Tool definitions to make available to the model. */
  tools?: LLMToolDefinition[];
}

export interface LLMToolDefinition {
  name: string;
  description: string;
  /** JSON Schema object. */
  parameters: Record<string, unknown>;
}

export interface LLMChatResponse {
  /** The assistant message content. */
  content: string;
  /** Tool calls requested by the model, if any. */
  toolCalls?: LLMToolCall[];
  /** Token usage statistics. */
  usage?: LLMUsage;
  /** Stop reason returned by the provider. */
  stopReason?: string;
}

export interface LLMToolCall {
  id: string;
  name: string;
  /** JSON-parsed arguments. */
  arguments: Record<string, unknown>;
}

export interface LLMUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface LLMStreamChunk {
  /** Partial content delta. */
  delta: string;
  /** Set on the final chunk. */
  done: boolean;
  usage?: LLMUsage;
}

// ---------------------------------------------------------------------------
// Extended request / response types (richer, used by provider adapters)
// ---------------------------------------------------------------------------

/** A message in a chat conversation, including optional tool call identifiers. */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  /** Only used when role is 'tool' — the ID of the tool call being responded to. */
  toolCallId?: string;
}

/** A tool the model can call. */
export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema describing the tool's parameters. */
  parameters: Record<string, unknown>;
}

/** Full chat request sent to a provider. */
export interface ChatRequest {
  messages: Array<ChatMessage>;
  model: string;
  temperature?: number;
  maxTokens?: number;
  tools?: ToolDefinition[];
  stream?: boolean;
}

/** A single tool call returned by the model. */
export interface ToolCall {
  id: string;
  name: string;
  /** Raw JSON string of the tool arguments. */
  arguments: string;
}

/** Full chat response from a provider. */
export interface ChatResponse {
  content: string;
  toolCalls?: ToolCall[];
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  model: string;
  finishReason: 'stop' | 'tool_calls' | 'length' | 'content_filter';
}

/** A single chunk yielded during streaming. */
export interface StreamChunk {
  type: 'text' | 'tool_call' | 'done' | 'error';
  content?: string;
  toolCall?: ToolCall;
  error?: string;
}

// ---------------------------------------------------------------------------
// Error class
// ---------------------------------------------------------------------------

/**
 * Base error class for all LLM provider errors.
 *
 * @example
 * ```ts
 * throw new LLMProviderError('Rate limited', 'openai', 429, true);
 * ```
 */
export class LLMProviderError extends Error {
  constructor(
    message: string,
    public readonly provider: string,
    public readonly statusCode?: number,
    public readonly retryable?: boolean,
  ) {
    super(message);
    this.name = 'LLMProviderError';
  }
}

// ---------------------------------------------------------------------------
// Provider interface
// ---------------------------------------------------------------------------

/**
 * Common interface implemented by every LLM provider adapter.
 */
export interface LLMProvider {
  /** Unique identifier for this provider (e.g. "openai", "anthropic"). */
  readonly providerId: string;

  /**
   * Send a chat request and wait for the full response.
   */
  chat(request: LLMChatRequest): Promise<LLMChatResponse>;

  /**
   * Send a chat request and stream the response token-by-token.
   */
  stream(request: LLMChatRequest): AsyncGenerator<LLMStreamChunk>;

  /**
   * Verify that the provider is reachable and the credentials are valid.
   * Returns true if healthy, false or throws otherwise.
   */
  healthCheck(): Promise<boolean>;
}

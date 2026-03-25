/**
 * LLMProvider interface — the contract that all provider adapters must satisfy.
 *
 * TODO: implement in Sprint 1
 */

import type { ChatMessage } from '../core/memory.js';

// ---------------------------------------------------------------------------
// Request / response types
// ---------------------------------------------------------------------------

export interface LLMChatRequest {
  messages: ChatMessage[];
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
   *
   * TODO: implement in Sprint 1
   */
  chat(request: LLMChatRequest): Promise<LLMChatResponse>;

  /**
   * Send a chat request and stream the response token-by-token.
   *
   * TODO: implement in Sprint 1
   */
  stream(request: LLMChatRequest): AsyncGenerator<LLMStreamChunk>;

  /**
   * Verify that the provider is reachable and the credentials are valid.
   * Returns true if healthy, false or throws otherwise.
   *
   * TODO: implement in Sprint 1
   */
  healthCheck(): Promise<boolean>;
}

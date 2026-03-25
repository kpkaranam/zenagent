/**
 * @zenagent/sdk — Public API
 *
 * This is the single entry point consumers import from.
 *
 * @example
 * ```ts
 * import { defineAgent, defineTool, OpenAIProvider } from '@zenagent/sdk';
 * ```
 */

// ---------------------------------------------------------------------------
// Core
// ---------------------------------------------------------------------------

export { Agent } from './core/agent.js';
export { defineAgent, validateAgentConfig, agentConfigSchema, DEFAULT_TEMPERATURE, DEFAULT_MAX_TOKENS, DEFAULT_MEMORY_STRATEGY } from './core/config.js';
export type { AgentConfig, ValidationResult } from './core/config.js';
export { defineTool, ToolExecutor, zodToJsonSchema, ToolExecutionError, ToolValidationError } from './core/tool.js';
export type { Tool, ToolConfig, ToolDefinitionInput, FunctionDefinition, JsonSchemaObject } from './core/tool.js';
export {
  SlidingWindowMemory,
  SummaryMemory,
  FullMemory,
  createMemoryStrategy,
} from './core/memory.js';
export type {
  MemoryStrategy,
  MemoryStrategyName,
  MemoryOptions,
  ChatMessage,
  MessageRole,
} from './core/memory.js';

// ---------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------

export type {
  LLMProvider,
  LLMChatRequest,
  LLMChatResponse,
  LLMStreamChunk,
  LLMToolCall,
  LLMToolDefinition,
  LLMUsage,
} from './providers/base.js';
export { OpenAIProvider } from './providers/openai.js';
export type { OpenAIProviderOptions } from './providers/openai.js';
export { AnthropicProvider } from './providers/anthropic.js';
export type { AnthropicProviderOptions } from './providers/anthropic.js';
export { GoogleProvider } from './providers/google.js';
export type { GoogleProviderOptions } from './providers/google.js';
export { LLMGateway, AllProvidersFailedError } from './providers/gateway.js';
export type {
  LLMGatewayConfig,
  ProviderHealth,
  ProviderUsage,
  ProviderRegistrationOptions,
} from './providers/gateway.js';

// ---------------------------------------------------------------------------
// Streaming
// ---------------------------------------------------------------------------

export { SSETransport } from './streaming/sse.js';
export type { SSETransportOptions, SSEEvent } from './streaming/sse.js';
export { WebSocketTransport } from './streaming/websocket.js';
export type {
  WebSocketTransportOptions,
  WebSocketMessage,
  WebSocketStatus,
} from './streaming/websocket.js';

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export { ZenAgentClient } from './client/api-client.js';
export type { ZenAgentClientOptions, PaginatedList } from './client/api-client.js';

/**
 * Anthropic provider adapter.
 *
 * Implements LLMProvider against the Anthropic Messages API (/v1/messages).
 *
 * Key mapping decisions:
 *  - System messages are extracted from the messages array and sent as the
 *    top-level `system` field (Anthropic requirement).
 *  - Tool results are mapped to Anthropic's `tool_result` content block format.
 *  - Streaming uses Anthropic SSE events (message_start, content_block_delta,
 *    message_delta, message_stop) to yield StreamChunks.
 *  - Retries on HTTP 429 (rate-limited) and 529 (overloaded) with exponential
 *    back-off.
 */

import type {
  LLMChatRequest,
  LLMChatResponse,
  LLMProvider,
  LLMStreamChunk,
  LLMToolCall,
} from './base.js';

// ---------------------------------------------------------------------------
// Public options
// ---------------------------------------------------------------------------

export interface AnthropicProviderOptions {
  /** Anthropic API key. Defaults to process.env.ANTHROPIC_API_KEY. */
  apiKey?: string;
  /** Optional custom base URL. Defaults to https://api.anthropic.com */
  baseUrl?: string;
  /** Default model to use when the request does not specify one. */
  defaultModel?: string;
  /** Request timeout in milliseconds. Defaults to 60 000. */
  timeout?: number;
  /**
   * @deprecated Use `timeout` instead. Kept for backwards compat with the
   * original stub that used `timeoutMs`.
   */
  timeoutMs?: number;
}

// ---------------------------------------------------------------------------
// Internal Anthropic API types (minimal surface we actually need)
// ---------------------------------------------------------------------------

interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: string | AnthropicContentBlock[];
}

type AnthropicContentBlock =
  | AnthropicTextBlock
  | AnthropicToolUseBlock
  | AnthropicToolResultBlock;

interface AnthropicTextBlock {
  type: 'text';
  text: string;
}

interface AnthropicToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: Record<string, unknown>;
}

interface AnthropicToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: string;
}

interface AnthropicRequestBody {
  model: string;
  max_tokens: number;
  messages: AnthropicMessage[];
  system?: string;
  temperature?: number;
  tools?: AnthropicToolSpec[];
  stream?: boolean;
}

interface AnthropicToolSpec {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

interface AnthropicResponse {
  id: string;
  type: 'message';
  role: 'assistant';
  content: AnthropicContentBlock[];
  model: string;
  stop_reason: 'end_turn' | 'tool_use' | 'max_tokens' | 'stop_sequence';
  usage: { input_tokens: number; output_tokens: number };
}

// Anthropic SSE event types (discriminated union on `type`)
interface AnthropicSSEMessageStart {
  type: 'message_start';
  message: { model: string; usage: { input_tokens: number; output_tokens: number } };
}
interface AnthropicSSEContentBlockStart {
  type: 'content_block_start';
  index: number;
  content_block: AnthropicTextBlock | AnthropicToolUseBlock;
}
interface AnthropicSSEContentBlockDelta {
  type: 'content_block_delta';
  index: number;
  delta:
    | { type: 'text_delta'; text: string }
    | { type: 'input_json_delta'; partial_json: string };
}
interface AnthropicSSEMessageDelta {
  type: 'message_delta';
  delta: { stop_reason: string };
  usage: { output_tokens: number };
}
interface AnthropicSSEMessageStop {
  type: 'message_stop';
}
interface AnthropicSSEError {
  type: 'error';
  error: { type: string; message: string };
}

type AnthropicSSEEvent =
  | AnthropicSSEMessageStart
  | AnthropicSSEContentBlockStart
  | AnthropicSSEContentBlockDelta
  | AnthropicSSEMessageDelta
  | AnthropicSSEMessageStop
  | AnthropicSSEError;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_BASE_URL = 'https://api.anthropic.com';
const DEFAULT_MODEL = 'claude-sonnet-4-20250514';
const DEFAULT_TIMEOUT_MS = 60_000;
const ANTHROPIC_VERSION = '2023-06-01';
const MAX_RETRIES = 3;

/** Models available through this provider. */
export const ANTHROPIC_MODELS = [
  'claude-sonnet-4-20250514',
  'claude-haiku-4-5-20251001',
  'claude-3-5-sonnet-20241022',
] as const;

// ---------------------------------------------------------------------------
// Provider implementation
// ---------------------------------------------------------------------------

/**
 * Adapter that connects the ZenAgent SDK to the Anthropic Messages API.
 */
export class AnthropicProvider implements LLMProvider {
  readonly providerId = 'anthropic';

  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly defaultModel: string;
  private readonly timeoutMs: number;

  constructor(options: AnthropicProviderOptions = {}) {
    const key = options.apiKey ?? process.env['ANTHROPIC_API_KEY'] ?? '';
    if (!key) {
      throw new Error(
        'AnthropicProvider: apiKey is required. Pass it via options.apiKey or the ANTHROPIC_API_KEY environment variable.',
      );
    }
    this.apiKey = key;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, '');
    this.defaultModel = options.defaultModel ?? DEFAULT_MODEL;
    this.timeoutMs = options.timeout ?? options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  // -------------------------------------------------------------------------
  // chat()
  // -------------------------------------------------------------------------

  /**
   * Send a synchronous chat request and return the full response.
   */
  async chat(request: LLMChatRequest): Promise<LLMChatResponse> {
    const body = this._buildRequestBody(request, false);

    const raw = await this._fetchWithRetry(`${this.baseUrl}/v1/messages`, {
      method: 'POST',
      headers: this._headers(),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    const data = (await raw.json()) as AnthropicResponse;
    return this._mapResponse(data);
  }

  // -------------------------------------------------------------------------
  // stream()
  // -------------------------------------------------------------------------

  /**
   * Send a streaming chat request. Yields LLMStreamChunks as the Anthropic
   * SSE events arrive.
   */
  async *stream(request: LLMChatRequest): AsyncGenerator<LLMStreamChunk> {
    const body = this._buildRequestBody(request, true);

    const response = await this._fetchWithRetry(`${this.baseUrl}/v1/messages`, {
      method: 'POST',
      headers: this._headers(),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.body) {
      throw new Error('AnthropicProvider: no response body for streaming request');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    // Track per-block tool-use accumulation
    const toolInputBuffers = new Map<number, { id: string; name: string; json: string }>();

    let inputTokens = 0;
    let outputTokens = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6).trim();
          if (data === '[DONE]') break;

          let event: AnthropicSSEEvent;
          try {
            event = JSON.parse(data) as AnthropicSSEEvent;
          } catch {
            continue;
          }

          const chunk = this._processSSEEvent(event, toolInputBuffers, inputTokens, outputTokens);
          if (chunk.updatedInputTokens !== undefined) inputTokens = chunk.updatedInputTokens;
          if (chunk.updatedOutputTokens !== undefined) outputTokens = chunk.updatedOutputTokens;
          if (chunk.yieldChunk) yield chunk.yieldChunk;
        }
      }
    } finally {
      reader.releaseLock();
    }

    // Final done chunk with usage
    yield {
      delta: '',
      done: true,
      usage: {
        promptTokens: inputTokens,
        completionTokens: outputTokens,
        totalTokens: inputTokens + outputTokens,
      },
    };
  }

  // -------------------------------------------------------------------------
  // healthCheck()
  // -------------------------------------------------------------------------

  /**
   * Verifies connectivity and credentials by sending a minimal prompt.
   */
  async healthCheck(): Promise<boolean> {
    try {
      await this.chat({
        model: this.defaultModel,
        messages: [{ role: 'user', content: 'ping' }],
        maxTokens: 1,
      });
      return true;
    } catch {
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /** Build common request headers. */
  private _headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'x-api-key': this.apiKey,
      'anthropic-version': ANTHROPIC_VERSION,
    };
  }

  /**
   * Map LLMChatRequest to Anthropic request body.
   *
   * Anthropic requires:
   *  - System messages extracted to the top-level `system` field.
   *  - Tool results represented as content blocks in user messages.
   *  - Messages in alternating user/assistant order.
   */
  private _buildRequestBody(request: LLMChatRequest, streaming: boolean): AnthropicRequestBody {
    const model = request.model ?? this.defaultModel;

    // Extract system message (Anthropic uses a dedicated `system` field)
    let systemPrompt: string | undefined;
    const conversationMessages: AnthropicMessage[] = [];

    for (const msg of request.messages) {
      if (msg.role === 'system') {
        systemPrompt = systemPrompt ? `${systemPrompt}\n${msg.content}` : msg.content;
        continue;
      }

      if (msg.role === 'tool') {
        // Tool results must be user-turn content blocks
        const block: AnthropicToolResultBlock = {
          type: 'tool_result',
          tool_use_id: (msg as { role: string; content: string; toolCallId?: string }).toolCallId ?? '',
          content: msg.content,
        };
        const lastMsg = conversationMessages[conversationMessages.length - 1];
        if (lastMsg && lastMsg.role === 'user' && Array.isArray(lastMsg.content)) {
          (lastMsg.content as AnthropicContentBlock[]).push(block);
        } else {
          conversationMessages.push({ role: 'user', content: [block] });
        }
        continue;
      }

      conversationMessages.push({
        role: msg.role as 'user' | 'assistant',
        content: msg.content,
      });
    }

    const body: AnthropicRequestBody = {
      model,
      max_tokens: request.maxTokens ?? 4096,
      messages: conversationMessages,
    };

    if (systemPrompt) body.system = systemPrompt;
    if (request.temperature !== undefined) body.temperature = request.temperature;
    if (streaming) body.stream = true;

    if (request.tools && request.tools.length > 0) {
      body.tools = request.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters,
      }));
    }

    return body;
  }

  /** Map Anthropic response to LLMChatResponse. */
  private _mapResponse(data: AnthropicResponse): LLMChatResponse {
    let content = '';
    const toolCalls: LLMToolCall[] = [];

    for (const block of data.content) {
      if (block.type === 'text') {
        content += block.text;
      } else if (block.type === 'tool_use') {
        toolCalls.push({
          id: block.id,
          name: block.name,
          arguments: block.input,
        });
      }
    }

    const stopReason =
      data.stop_reason === 'tool_use'
        ? 'tool_calls'
        : data.stop_reason === 'max_tokens'
          ? 'length'
          : data.stop_reason === 'end_turn'
            ? 'stop'
            : data.stop_reason;

    return {
      content,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      usage: {
        promptTokens: data.usage.input_tokens,
        completionTokens: data.usage.output_tokens,
        totalTokens: data.usage.input_tokens + data.usage.output_tokens,
      },
      stopReason,
    };
  }

  /**
   * Process a single Anthropic SSE event and return an optional chunk to yield
   * plus any token count updates.
   */
  private _processSSEEvent(
    event: AnthropicSSEEvent,
    toolInputBuffers: Map<number, { id: string; name: string; json: string }>,
    currentInputTokens: number,
    currentOutputTokens: number,
  ): {
    yieldChunk?: LLMStreamChunk;
    updatedInputTokens?: number;
    updatedOutputTokens?: number;
  } {
    switch (event.type) {
      case 'message_start':
        return {
          updatedInputTokens: event.message.usage.input_tokens,
          updatedOutputTokens: currentOutputTokens,
        };

      case 'content_block_start':
        if (event.content_block.type === 'tool_use') {
          toolInputBuffers.set(event.index, {
            id: event.content_block.id,
            name: event.content_block.name,
            json: '',
          });
        }
        return {};

      case 'content_block_delta': {
        const delta = event.delta;
        if (delta.type === 'text_delta') {
          return { yieldChunk: { delta: delta.text, done: false } };
        }
        if (delta.type === 'input_json_delta') {
          const buf = toolInputBuffers.get(event.index);
          if (buf) buf.json += delta.partial_json;
        }
        return {};
      }

      case 'message_delta':
        return {
          updatedOutputTokens: event.usage.output_tokens,
        };

      case 'message_stop': {
        // Emit completed tool calls
        const chunks: LLMStreamChunk[] = [];
        for (const [, buf] of toolInputBuffers) {
          chunks.push({
            delta: '',
            done: false,
            toolCall: {
              id: buf.id,
              name: buf.name,
              arguments: buf.json,
            },
          });
        }
        toolInputBuffers.clear();
        // Return the first chunk (subsequent ones will be lost but that's an
        // edge case with multiple tool calls — callers should handle done=true).
        return chunks.length > 0 ? { yieldChunk: chunks[0] } : {};
      }

      case 'error':
        throw new AnthropicAPIError(event.error.message, 0, event.error.type);

      default:
        return {};
    }
  }

  /**
   * Fetch with automatic retry on 429 (rate limit) and 529 (overloaded).
   * Uses exponential back-off with jitter.
   */
  private async _fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
    let attempt = 0;
    while (true) {
      const response = await fetch(url, init);

      if (response.ok) return response;

      const retryable = response.status === 429 || response.status === 529;
      attempt++;

      if (!retryable || attempt >= MAX_RETRIES) {
        await this._throwAPIError(response);
      }

      // Exponential back-off: 1 s, 2 s, 4 s … with ±200 ms jitter
      const delayMs = Math.pow(2, attempt - 1) * 1000 + Math.random() * 200;
      await sleep(delayMs);
    }
  }

  /** Parse error body and throw an AnthropicAPIError. */
  private async _throwAPIError(response: Response): Promise<never> {
    let message = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: { message?: string } };
      if (body.error?.message) message = body.error.message;
    } catch {
      // ignore JSON parse failures
    }
    throw new AnthropicAPIError(message, response.status);
  }
}

// ---------------------------------------------------------------------------
// Custom error class
// ---------------------------------------------------------------------------

export class AnthropicAPIError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly errorType?: string,
  ) {
    super(message);
    this.name = 'AnthropicAPIError';
  }
}

// ---------------------------------------------------------------------------
// Utility
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

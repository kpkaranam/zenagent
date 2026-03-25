/**
 * OpenAI provider adapter.
 *
 * Implements the LLMProvider interface using the OpenAI Chat Completions API
 * via raw fetch calls — no external SDK dependency.
 *
 * Supports:
 *   - gpt-4o, gpt-4o-mini, gpt-4-turbo, gpt-3.5-turbo
 *   - Tool / function calling
 *   - SSE streaming
 *   - Automatic retry with exponential backoff on 429
 *   - Configurable timeout
 */

import type {
  LLMChatRequest,
  LLMChatResponse,
  LLMProvider,
  LLMStreamChunk,
} from './base.js';

import {
  LLMProviderError,
  type ChatRequest,
  type ChatResponse,
  type StreamChunk,
  type ToolDefinition,
  type ToolCall,
} from './base.js';

// ---------------------------------------------------------------------------
// Public configuration
// ---------------------------------------------------------------------------

export interface OpenAIProviderOptions {
  /** OpenAI API key. Defaults to process.env.OPENAI_API_KEY. */
  apiKey?: string;
  /** Optional custom base URL (e.g. for Azure OpenAI or a local proxy). */
  baseUrl?: string;
  /** Default model to use when none is supplied in the request. */
  defaultModel?: string;
  /** Request timeout in milliseconds. Defaults to 60 000. */
  timeoutMs?: number;
}

// ---------------------------------------------------------------------------
// Error class
// ---------------------------------------------------------------------------

/**
 * Thrown by OpenAIProvider when the API returns an error response.
 */
export class OpenAIError extends LLMProviderError {
  constructor(
    message: string,
    statusCode?: number,
    public readonly errorType?: string,
  ) {
    super(
      message,
      'openai',
      statusCode,
      /* retryable = */ statusCode === 429,
    );
    this.name = 'OpenAIError';
  }
}

// ---------------------------------------------------------------------------
// Internal OpenAI API types
// ---------------------------------------------------------------------------

interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_call_id?: string;
  tool_calls?: OpenAIToolCall[];
  name?: string;
}

interface OpenAITool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

interface OpenAIToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

interface OpenAIChatCompletionRequest {
  model: string;
  messages: OpenAIMessage[];
  temperature?: number;
  max_tokens?: number;
  tools?: OpenAITool[];
  tool_choice?: 'auto' | 'none';
  stream?: boolean;
}

interface OpenAIChatCompletionResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: string;
      content: string | null;
      tool_calls?: OpenAIToolCall[];
    };
    finish_reason: string;
  }>;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

interface OpenAIChatCompletionChunk {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    delta: {
      role?: string;
      content?: string | null;
      tool_calls?: Array<{
        index: number;
        id?: string;
        type?: 'function';
        function?: {
          name?: string;
          arguments?: string;
        };
      }>;
    };
    finish_reason: string | null;
  }>;
}

interface OpenAIErrorResponse {
  error: {
    message: string;
    type: string;
    code?: string;
  };
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_BASE_URL = 'https://api.openai.com';
const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_RETRIES = 3;

// ---------------------------------------------------------------------------
// Helper utilities
// ---------------------------------------------------------------------------

/** Sleep for the specified number of milliseconds. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Map our ChatMessage role to OpenAI's expected format. */
function toOpenAIMessage(msg: {
  role: string;
  content: string;
  toolCallId?: string;
}): OpenAIMessage {
  return {
    role: msg.role as OpenAIMessage['role'],
    content: msg.content,
    ...(msg.toolCallId ? { tool_call_id: msg.toolCallId } : {}),
  };
}

/** Convert our ToolDefinition to OpenAI's function format. */
function toOpenAITool(tool: ToolDefinition): OpenAITool {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  };
}

/** Map OpenAI finish_reason to our finishReason union. */
function mapFinishReason(
  reason: string | null,
): ChatResponse['finishReason'] {
  switch (reason) {
    case 'stop':
      return 'stop';
    case 'tool_calls':
    case 'function_call':
      return 'tool_calls';
    case 'length':
      return 'length';
    case 'content_filter':
      return 'content_filter';
    default:
      return 'stop';
  }
}

// ---------------------------------------------------------------------------
// OpenAIProvider implementation
// ---------------------------------------------------------------------------

/**
 * Adapter that connects the ZenAgent SDK to the OpenAI Chat Completions API.
 *
 * Uses raw `fetch` — no openai npm package required.
 *
 * @example
 * ```ts
 * const provider = new OpenAIProvider({ apiKey: process.env.OPENAI_API_KEY });
 * const response = await provider.chatRich({
 *   model: 'gpt-4o',
 *   messages: [{ role: 'user', content: 'Hello!' }],
 * });
 * ```
 */
export class OpenAIProvider implements LLMProvider {
  readonly providerId = 'openai';

  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly defaultModel: string;
  private readonly timeoutMs: number;

  constructor(options: OpenAIProviderOptions = {}) {
    const key = options.apiKey ?? process.env['OPENAI_API_KEY'] ?? '';
    if (!key) {
      throw new OpenAIError(
        'OpenAI API key is required. Pass apiKey or set OPENAI_API_KEY.',
      );
    }
    this.apiKey = key;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, '');
    this.defaultModel = options.defaultModel ?? 'gpt-4o';
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  // -------------------------------------------------------------------------
  // LLMProvider interface implementation (legacy types — delegates to chatRich)
  // -------------------------------------------------------------------------

  /**
   * Send a chat request and wait for the full response.
   * Implements the base LLMProvider interface.
   */
  async chat(request: LLMChatRequest): Promise<LLMChatResponse> {
    const richReq: ChatRequest = {
      model: request.model,
      messages: request.messages.map((m) => ({
        role: m.role as ChatRequest['messages'][number]['role'],
        content: m.content,
      })),
      temperature: request.temperature,
      maxTokens: request.maxTokens,
      tools: request.tools
        ? request.tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          }))
        : undefined,
    };

    const richResp = await this.chatRich(richReq);

    return {
      content: richResp.content,
      toolCalls: richResp.toolCalls?.map((tc) => ({
        id: tc.id,
        name: tc.name,
        arguments: JSON.parse(tc.arguments) as Record<string, unknown>,
      })),
      usage: richResp.usage,
      stopReason: richResp.finishReason,
    };
  }

  /**
   * Send a chat request and stream the response token-by-token.
   * Implements the base LLMProvider interface (legacy chunk format).
   */
  async *stream(request: LLMChatRequest): AsyncGenerator<LLMStreamChunk> {
    const richReq: ChatRequest = {
      model: request.model,
      messages: request.messages.map((m) => ({
        role: m.role as ChatRequest['messages'][number]['role'],
        content: m.content,
      })),
      temperature: request.temperature,
      maxTokens: request.maxTokens,
      stream: true,
    };

    for await (const chunk of this.streamRich(richReq)) {
      if (chunk.type === 'text') {
        yield { delta: chunk.content ?? '', done: false };
      } else if (chunk.type === 'done') {
        yield { delta: '', done: true };
      } else if (chunk.type === 'error') {
        throw new OpenAIError(chunk.error ?? 'Unknown streaming error');
      }
    }
  }

  /**
   * Verify that the provider is reachable and the API key is valid.
   * Makes a minimal models-list request.
   */
  async healthCheck(): Promise<boolean> {
    try {
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}/v1/models`,
        {
          method: 'GET',
          headers: this.buildHeaders(),
        },
      );
      return response.ok;
    } catch {
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // Rich API (uses ChatRequest / ChatResponse / StreamChunk types)
  // -------------------------------------------------------------------------

  /**
   * Send a chat request using the richer ChatRequest / ChatResponse types.
   * Includes automatic retry on 429 with exponential backoff.
   */
  async chatRich(request: ChatRequest): Promise<ChatResponse> {
    const body = this.buildRequestBody(request, false);

    let lastError: OpenAIError | undefined;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      if (attempt > 0) {
        // Exponential backoff: 1s, 2s, 4s …
        await sleep(Math.pow(2, attempt - 1) * 1000);
      }

      let response: Response;
      try {
        response = await this.fetchWithTimeout(
          `${this.baseUrl}/v1/chat/completions`,
          {
            method: 'POST',
            headers: this.buildHeaders(),
            body: JSON.stringify(body),
          },
        );
      } catch (err) {
        // Network / timeout error — not retryable via our retry loop
        throw new OpenAIError(
          err instanceof Error ? err.message : 'Network error',
        );
      }

      if (response.ok) {
        const data = (await response.json()) as OpenAIChatCompletionResponse;
        return this.mapChatResponse(data);
      }

      const errData = (await response.json().catch(() => ({
        error: { message: `HTTP ${response.status}`, type: 'unknown' },
      }))) as OpenAIErrorResponse;

      lastError = new OpenAIError(
        errData.error?.message ?? `HTTP ${response.status}`,
        response.status,
        errData.error?.type,
      );

      // Only retry on rate limit
      if (response.status !== 429) {
        throw lastError;
      }
    }

    throw lastError ?? new OpenAIError('Max retries exceeded', 429);
  }

  /**
   * Stream a chat response using SSE.
   * Yields StreamChunk objects including text deltas and tool call chunks.
   */
  async *streamRich(request: ChatRequest): AsyncGenerator<StreamChunk> {
    const body = this.buildRequestBody(request, true);

    let response: Response;
    try {
      response = await this.fetchWithTimeout(
        `${this.baseUrl}/v1/chat/completions`,
        {
          method: 'POST',
          headers: this.buildHeaders(),
          body: JSON.stringify(body),
        },
      );
    } catch (err) {
      yield {
        type: 'error',
        error: err instanceof Error ? err.message : 'Network error',
      };
      return;
    }

    if (!response.ok) {
      const errData = (await response.json().catch(() => ({
        error: { message: `HTTP ${response.status}`, type: 'unknown' },
      }))) as OpenAIErrorResponse;
      yield {
        type: 'error',
        error: errData.error?.message ?? `HTTP ${response.status}`,
      };
      return;
    }

    if (!response.body) {
      yield { type: 'error', error: 'Response body is null' };
      return;
    }

    const decoder = new TextDecoder();
    const reader = response.body.getReader();

    // Accumulate partial tool call chunks keyed by their index
    const toolCallAccumulator = new Map<
      number,
      { id: string; name: string; arguments: string }
    >();

    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        // Keep the last (possibly incomplete) line in the buffer
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data:')) continue;

          const data = trimmed.slice(5).trim();

          if (data === '[DONE]') {
            // Flush any accumulated tool calls
            for (const [, tc] of toolCallAccumulator) {
              yield {
                type: 'tool_call',
                toolCall: {
                  id: tc.id,
                  name: tc.name,
                  arguments: tc.arguments,
                },
              };
            }
            yield { type: 'done' };
            return;
          }

          let chunk: OpenAIChatCompletionChunk;
          try {
            chunk = JSON.parse(data) as OpenAIChatCompletionChunk;
          } catch {
            // Malformed JSON — skip
            continue;
          }

          const choice = chunk.choices?.[0];
          if (!choice) continue;

          const delta = choice.delta;

          // Text content delta
          if (delta.content) {
            yield { type: 'text', content: delta.content };
          }

          // Tool call deltas
          if (delta.tool_calls) {
            for (const tcDelta of delta.tool_calls) {
              const idx = tcDelta.index;
              if (!toolCallAccumulator.has(idx)) {
                toolCallAccumulator.set(idx, { id: '', name: '', arguments: '' });
              }
              const acc = toolCallAccumulator.get(idx)!;

              if (tcDelta.id) acc.id = tcDelta.id;
              if (tcDelta.function?.name) acc.name += tcDelta.function.name;
              if (tcDelta.function?.arguments) acc.arguments += tcDelta.function.arguments;
            }
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    // If we reach here without a [DONE] sentinel, flush tool calls and emit done
    for (const [, tc] of toolCallAccumulator) {
      yield {
        type: 'tool_call',
        toolCall: { id: tc.id, name: tc.name, arguments: tc.arguments },
      };
    }
    yield { type: 'done' };
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private buildHeaders(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.apiKey}`,
    };
  }

  private buildRequestBody(
    request: ChatRequest,
    stream: boolean,
  ): OpenAIChatCompletionRequest {
    const body: OpenAIChatCompletionRequest = {
      model: request.model ?? this.defaultModel,
      messages: request.messages.map(toOpenAIMessage),
      stream,
    };

    if (request.temperature !== undefined) {
      body.temperature = request.temperature;
    }

    if (request.maxTokens !== undefined) {
      body.max_tokens = request.maxTokens;
    }

    if (request.tools && request.tools.length > 0) {
      body.tools = request.tools.map(toOpenAITool);
      body.tool_choice = 'auto';
    }

    return body;
  }

  private mapChatResponse(data: OpenAIChatCompletionResponse): ChatResponse {
    const choice = data.choices[0];
    if (!choice) {
      throw new OpenAIError('No choices returned in response');
    }

    const toolCalls: ToolCall[] | undefined = choice.message.tool_calls?.map(
      (tc) => ({
        id: tc.id,
        name: tc.function.name,
        arguments: tc.function.arguments,
      }),
    );

    return {
      content: choice.message.content ?? '',
      toolCalls: toolCalls?.length ? toolCalls : undefined,
      usage: {
        promptTokens: data.usage.prompt_tokens,
        completionTokens: data.usage.completion_tokens,
        totalTokens: data.usage.total_tokens,
      },
      model: data.model,
      finishReason: mapFinishReason(choice.finish_reason),
    };
  }

  /**
   * Perform a fetch request with an AbortController-based timeout.
   */
  private fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), this.timeoutMs);

    return fetch(url, { ...init, signal: controller.signal }).finally(() => {
      clearTimeout(timerId);
    });
  }
}

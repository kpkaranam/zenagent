/**
 * Google AI provider adapter.
 *
 * Implements LLMProvider against the Google Generative AI REST API
 * (https://generativelanguage.googleapis.com/v1beta/).
 *
 * Key mapping decisions:
 *  - System messages are extracted from the messages array and sent as the
 *    top-level `systemInstruction` field.
 *  - Tool definitions are sent as `functionDeclarations` inside the `tools`
 *    array.
 *  - Function call responses from the model are mapped to LLMToolCall entries.
 *  - Streaming uses Google's server-sent events via `streamGenerateContent?alt=sse`.
 *  - Retries on HTTP 429 (rate-limited) with exponential back-off.
 */

import type {
  LLMChatRequest,
  LLMChatResponse,
  LLMProvider,
  LLMStreamChunk,
  LLMToolCall,
} from './base.js';

import { LLMProviderError } from './base.js';

// ---------------------------------------------------------------------------
// Public options
// ---------------------------------------------------------------------------

export interface GoogleProviderOptions {
  /** Google AI API key. Defaults to process.env.GOOGLE_AI_API_KEY. */
  apiKey?: string;
  /** Optional custom base URL. Defaults to https://generativelanguage.googleapis.com */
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
// Internal Google API types (minimal surface needed)
// ---------------------------------------------------------------------------

interface GooglePart {
  text?: string;
  functionCall?: {
    name: string;
    args: Record<string, unknown>;
  };
  functionResponse?: {
    name: string;
    response: { content: string };
  };
}

interface GoogleContent {
  role: 'user' | 'model';
  parts: GooglePart[];
}

interface GoogleFunctionDeclaration {
  name: string;
  description: string;
  parameters?: Record<string, unknown>;
}

interface GoogleTool {
  functionDeclarations: GoogleFunctionDeclaration[];
}

interface GoogleGenerateContentRequest {
  contents: GoogleContent[];
  systemInstruction?: { parts: Array<{ text: string }> };
  tools?: GoogleTool[];
  generationConfig?: {
    temperature?: number;
    maxOutputTokens?: number;
  };
}

interface GoogleCandidate {
  content: GoogleContent;
  finishReason: 'STOP' | 'MAX_TOKENS' | 'SAFETY' | 'RECITATION' | 'OTHER' | 'FINISH_REASON_UNSPECIFIED';
  index: number;
}

interface GoogleUsageMetadata {
  promptTokenCount: number;
  candidatesTokenCount: number;
  totalTokenCount: number;
}

interface GoogleGenerateContentResponse {
  candidates: GoogleCandidate[];
  usageMetadata?: GoogleUsageMetadata;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com';
const DEFAULT_MODEL = 'gemini-2.0-flash';
const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_RETRIES = 3;

/** Models available through this provider. */
export const GOOGLE_MODELS = [
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-1.5-flash',
] as const;

// ---------------------------------------------------------------------------
// Error class
// ---------------------------------------------------------------------------

export class GoogleAPIError extends LLMProviderError {
  constructor(
    message: string,
    statusCode: number,
    public readonly errorStatus?: string,
  ) {
    super(message, 'google', statusCode, /* retryable = */ statusCode === 429);
    this.name = 'GoogleAPIError';
  }
}

// ---------------------------------------------------------------------------
// Provider implementation
// ---------------------------------------------------------------------------

/**
 * Adapter that connects the ZenAgent SDK to the Google Generative AI API.
 */
export class GoogleProvider implements LLMProvider {
  readonly providerId = 'google';

  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly defaultModel: string;
  private readonly timeoutMs: number;

  constructor(options: GoogleProviderOptions = {}) {
    const key = options.apiKey ?? process.env['GOOGLE_AI_API_KEY'] ?? '';
    if (!key) {
      throw new Error(
        'GoogleProvider: apiKey is required. Pass it via options.apiKey or the GOOGLE_AI_API_KEY environment variable.',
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
    const model = request.model ?? this.defaultModel;
    const body = this._buildRequestBody(request);
    const url = `${this.baseUrl}/v1beta/models/${model}:generateContent?key=${this.apiKey}`;

    const raw = await this._fetchWithRetry(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    const data = (await raw.json()) as GoogleGenerateContentResponse;
    return this._mapResponse(data, model);
  }

  // -------------------------------------------------------------------------
  // stream()
  // -------------------------------------------------------------------------

  /**
   * Send a streaming chat request. Yields LLMStreamChunks as the Google SSE
   * events arrive.
   */
  async *stream(request: LLMChatRequest): AsyncGenerator<LLMStreamChunk> {
    const model = request.model ?? this.defaultModel;
    const body = this._buildRequestBody(request);
    const url = `${this.baseUrl}/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${this.apiKey}`;

    const response = await this._fetchWithRetry(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.body) {
      throw new GoogleAPIError('No response body for streaming request', 0);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let promptTokens = 0;
    let completionTokens = 0;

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

          let chunk: GoogleGenerateContentResponse;
          try {
            chunk = JSON.parse(data) as GoogleGenerateContentResponse;
          } catch {
            continue;
          }

          // Accumulate token counts from each streaming chunk
          if (chunk.usageMetadata) {
            promptTokens = chunk.usageMetadata.promptTokenCount;
            completionTokens = chunk.usageMetadata.candidatesTokenCount;
          }

          const candidate = chunk.candidates?.[0];
          if (!candidate?.content?.parts) continue;

          for (const part of candidate.content.parts) {
            if (part.text) {
              yield { delta: part.text, done: false };
            } else if (part.functionCall) {
              // Cast to any to match Anthropic's extended stream chunk pattern
              // (LLMStreamChunk is the legacy interface; toolCall is an extension)
              yield {
                delta: '',
                done: false,
                toolCall: {
                  id: `${part.functionCall.name}-${Date.now()}`,
                  name: part.functionCall.name,
                  arguments: part.functionCall.args,
                },
              } as LLMStreamChunk;
            }
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    yield {
      delta: '',
      done: true,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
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

  /**
   * Map LLMChatRequest to Google GenerateContent request body.
   *
   * Google requires:
   *  - System messages extracted to the top-level `systemInstruction` field.
   *  - Tool results represented as `functionResponse` parts in user messages.
   *  - Messages mapped with role "user" or "model" (not "assistant").
   *  - Consecutive same-role messages are merged by appending parts.
   */
  private _buildRequestBody(request: LLMChatRequest): GoogleGenerateContentRequest {
    let systemInstruction: string | undefined;
    const contents: GoogleContent[] = [];

    for (const msg of request.messages) {
      if (msg.role === 'system') {
        systemInstruction = systemInstruction
          ? `${systemInstruction}\n${msg.content}`
          : msg.content;
        continue;
      }

      if (msg.role === 'tool') {
        // Tool results are function responses in a "user" turn
        const part: GooglePart = {
          functionResponse: {
            name: (msg as { role: string; content: string; toolCallId?: string }).toolCallId ?? 'unknown',
            response: { content: msg.content },
          },
        };
        const last = contents[contents.length - 1];
        if (last && last.role === 'user') {
          last.parts.push(part);
        } else {
          contents.push({ role: 'user', parts: [part] });
        }
        continue;
      }

      const googleRole = msg.role === 'assistant' ? 'model' : 'user';
      const part: GooglePart = { text: msg.content };

      // Merge consecutive same-role messages
      const last = contents[contents.length - 1];
      if (last && last.role === googleRole) {
        last.parts.push(part);
      } else {
        contents.push({ role: googleRole, parts: [part] });
      }
    }

    const body: GoogleGenerateContentRequest = { contents };

    if (systemInstruction) {
      body.systemInstruction = { parts: [{ text: systemInstruction }] };
    }

    const genConfig: GoogleGenerateContentRequest['generationConfig'] = {};
    if (request.temperature !== undefined) genConfig.temperature = request.temperature;
    if (request.maxTokens !== undefined) genConfig.maxOutputTokens = request.maxTokens;
    if (Object.keys(genConfig).length > 0) body.generationConfig = genConfig;

    if (request.tools && request.tools.length > 0) {
      body.tools = [
        {
          functionDeclarations: request.tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          })),
        },
      ];
    }

    return body;
  }

  /** Map Google response to LLMChatResponse. */
  private _mapResponse(
    data: GoogleGenerateContentResponse,
    _model: string,
  ): LLMChatResponse {
    const candidate = data.candidates?.[0];
    if (!candidate) {
      throw new GoogleAPIError('No candidates returned in response', 0);
    }

    let content = '';
    const toolCalls: LLMToolCall[] = [];

    for (const part of candidate.content.parts) {
      if (part.text) {
        content += part.text;
      } else if (part.functionCall) {
        toolCalls.push({
          id: `${part.functionCall.name}-${Date.now()}`,
          name: part.functionCall.name,
          arguments: part.functionCall.args,
        });
      }
    }

    const stopReason = this._mapFinishReason(candidate.finishReason);

    const usage = data.usageMetadata
      ? {
          promptTokens: data.usageMetadata.promptTokenCount,
          completionTokens: data.usageMetadata.candidatesTokenCount,
          totalTokens: data.usageMetadata.totalTokenCount,
        }
      : undefined;

    return {
      content,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      usage,
      stopReason,
    };
  }

  /** Map Google finishReason to our stopReason string. */
  private _mapFinishReason(reason: GoogleCandidate['finishReason']): string {
    switch (reason) {
      case 'STOP':
        return 'stop';
      case 'MAX_TOKENS':
        return 'length';
      case 'SAFETY':
        return 'content_filter';
      default:
        return 'stop';
    }
  }

  /**
   * Fetch with automatic retry on 429 (rate limit).
   * Uses exponential back-off with jitter.
   */
  private async _fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
    let attempt = 0;
    while (true) {
      const response = await fetch(url, init);

      if (response.ok) return response;

      attempt++;

      if (response.status !== 429 || attempt >= MAX_RETRIES) {
        await this._throwAPIError(response);
      }

      // Exponential back-off: 1 s, 2 s, 4 s … with ±200 ms jitter
      const delayMs = Math.pow(2, attempt - 1) * 1000 + Math.random() * 200;
      await sleep(delayMs);
    }
  }

  /** Parse error body and throw a GoogleAPIError. */
  private async _throwAPIError(response: Response): Promise<never> {
    let message = `HTTP ${response.status}`;
    let errorStatus: string | undefined;
    try {
      const body = (await response.json()) as {
        error?: { message?: string; status?: string };
      };
      if (body.error?.message) message = body.error.message;
      if (body.error?.status) errorStatus = body.error.status;
    } catch {
      // ignore JSON parse failures
    }
    throw new GoogleAPIError(message, response.status, errorStatus);
  }
}

// ---------------------------------------------------------------------------
// Utility
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

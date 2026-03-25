/**
 * Google AI provider adapter.
 *
 * TODO: implement in Sprint 1
 */

import type {
  LLMChatRequest,
  LLMChatResponse,
  LLMProvider,
  LLMStreamChunk,
} from './base.js';

export interface GoogleProviderOptions {
  /** Google AI API key. Defaults to process.env.GOOGLE_AI_API_KEY. */
  apiKey?: string;
  /** Optional custom base URL. */
  baseUrl?: string;
  /** Request timeout in milliseconds. */
  timeoutMs?: number;
}

/**
 * Adapter that connects the ZenAgent SDK to the Google Gemini API.
 *
 * TODO: implement in Sprint 1
 */
export class GoogleProvider implements LLMProvider {
  readonly providerId = 'google';

  constructor(_options: GoogleProviderOptions = {}) {
    // TODO: implement in Sprint 1 — store credentials, initialise Google AI client
  }

  async chat(_request: LLMChatRequest): Promise<LLMChatResponse> {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }

  async *stream(_request: LLMChatRequest): AsyncGenerator<LLMStreamChunk> {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
    // eslint-disable-next-line no-unreachable
    yield { delta: '', done: true };
  }

  async healthCheck(): Promise<boolean> {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }
}

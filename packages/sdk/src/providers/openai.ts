/**
 * OpenAI provider adapter.
 *
 * TODO: implement in Sprint 1
 */

import type {
  LLMChatRequest,
  LLMChatResponse,
  LLMProvider,
  LLMStreamChunk,
} from './base.js';

export interface OpenAIProviderOptions {
  /** OpenAI API key. Defaults to process.env.OPENAI_API_KEY. */
  apiKey?: string;
  /** Optional custom base URL (e.g. for Azure OpenAI or a local proxy). */
  baseUrl?: string;
  /** Request timeout in milliseconds. */
  timeoutMs?: number;
}

/**
 * Adapter that connects the ZenAgent SDK to the OpenAI Chat Completions API.
 *
 * TODO: implement in Sprint 1
 */
export class OpenAIProvider implements LLMProvider {
  readonly providerId = 'openai';

  constructor(_options: OpenAIProviderOptions = {}) {
    // TODO: implement in Sprint 1 — store credentials, initialise openai client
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

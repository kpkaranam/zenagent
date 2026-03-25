/**
 * Anthropic provider adapter.
 *
 * TODO: implement in Sprint 1
 */

import type {
  LLMChatRequest,
  LLMChatResponse,
  LLMProvider,
  LLMStreamChunk,
} from './base.js';

export interface AnthropicProviderOptions {
  /** Anthropic API key. Defaults to process.env.ANTHROPIC_API_KEY. */
  apiKey?: string;
  /** Optional custom base URL. */
  baseUrl?: string;
  /** Request timeout in milliseconds. */
  timeoutMs?: number;
}

/**
 * Adapter that connects the ZenAgent SDK to the Anthropic Messages API.
 *
 * TODO: implement in Sprint 1
 */
export class AnthropicProvider implements LLMProvider {
  readonly providerId = 'anthropic';

  constructor(_options: AnthropicProviderOptions = {}) {
    // TODO: implement in Sprint 1 — store credentials, initialise Anthropic client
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

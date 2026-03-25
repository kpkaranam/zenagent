/**
 * LLM Gateway — manages multiple provider adapters and handles automatic
 * fallback when the primary provider fails.
 *
 * TODO: implement in Sprint 1
 */

import type {
  LLMChatRequest,
  LLMChatResponse,
  LLMProvider,
  LLMStreamChunk,
} from './base.js';

export interface LLMGatewayOptions {
  /**
   * Ordered list of providers. The first provider is the primary; the rest are
   * tried in order if the primary fails.
   */
  providers: LLMProvider[];
  /** Maximum number of retries per provider before falling back. Defaults to 1. */
  maxRetries?: number;
  /** Delay in milliseconds between retries. Defaults to 500. */
  retryDelayMs?: number;
}

/**
 * Routes LLM requests to the appropriate provider and handles fallback.
 *
 * TODO: implement in Sprint 1
 */
export class LLMGateway implements LLMProvider {
  readonly providerId = 'gateway';

  constructor(_options: LLMGatewayOptions) {
    // TODO: implement in Sprint 1 — store providers, configure retry logic
  }

  /**
   * Register an additional provider at runtime.
   *
   * TODO: implement in Sprint 1
   */
  registerProvider(_provider: LLMProvider): void {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }

  /**
   * Return the currently active (healthy) provider.
   *
   * TODO: implement in Sprint 1
   */
  getActiveProvider(): LLMProvider {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }

  async chat(_request: LLMChatRequest): Promise<LLMChatResponse> {
    // TODO: implement in Sprint 1 — try primary, fall back on error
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

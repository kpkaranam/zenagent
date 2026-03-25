import { Injectable, Logger } from '@nestjs/common';

/**
 * Supported LLM provider identifiers.
 */
export type LlmProvider = 'openai' | 'anthropic' | 'google';

/**
 * Options for a single LLM completion request.
 */
export interface LlmCompletionOptions {
  provider: LlmProvider;
  model: string;
  messages: Array<{ role: string; content: string }>;
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
  /** Ordered fallback chain — tried in order on provider failure. */
  fallbackChain?: Array<{ provider: LlmProvider; model: string }>;
}

/**
 * Result of a non-streaming LLM completion.
 */
export interface LlmCompletionResult {
  provider: LlmProvider;
  model: string;
  content: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
  };
  latencyMs: number;
}

/**
 * LLM Gateway service.
 * Routes completion requests across LLM providers, handling retries and fallback chains.
 *
 * TODO: Inject workspace LLM key store to resolve provider credentials.
 * TODO: Implement OpenAI, Anthropic, and Google provider adapters.
 * TODO: Integrate with streaming.ts for SSE token delivery.
 */
@Injectable()
export class LlmGatewayService {
  private readonly logger = new Logger(LlmGatewayService.name);

  /**
   * Execute a completion request.
   * On failure, walks the fallbackChain automatically.
   */
  async complete(_opts: LlmCompletionOptions): Promise<LlmCompletionResult> {
    // TODO: implement — delegate to appropriate provider adapter
    this.logger.debug(`Stub completion for provider ${_opts.provider}/${_opts.model}`);
    return {
      provider: _opts.provider,
      model: _opts.model,
      content: 'Stub LLM response',
      usage: { inputTokens: 0, outputTokens: 0 },
      latencyMs: 0,
    };
  }

  /**
   * Execute a streaming completion request.
   * Returns an async generator that yields token strings.
   */
  async *stream(
    _opts: LlmCompletionOptions,
  ): AsyncGenerator<string, LlmCompletionResult, unknown> {
    // TODO: implement — stream tokens from provider, handle SSE
    yield 'Stub token';
    return {
      provider: _opts.provider,
      model: _opts.model,
      content: 'Stub token',
      usage: { inputTokens: 0, outputTokens: 0 },
      latencyMs: 0,
    };
  }

  /**
   * Check the health / reachability of a specific provider.
   */
  async checkProviderHealth(
    _provider: LlmProvider,
    _workspaceId: string,
  ): Promise<{ provider: LlmProvider; healthy: boolean; latencyMs: number }> {
    // TODO: implement — send minimal probe request
    return { provider: _provider, healthy: false, latencyMs: 0 };
  }
}

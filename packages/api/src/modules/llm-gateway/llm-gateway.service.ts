/**
 * LLM Gateway NestJS service.
 *
 * Wraps the SDK's LLMGateway class and integrates it with NestJS dependency
 * injection and the workspace-scoped LLM key store.
 *
 * Responsibilities:
 *  - Construct an LLMGateway instance on module initialisation.
 *  - Load provider keys from the DB (via LlmKeysService) and register adapters.
 *  - Expose workspace-scoped chat() and stream() methods that resolve the
 *    correct API keys for the requesting workspace.
 *  - Fall back to platform-level environment variables when a workspace has no
 *    configured keys for a provider.
 *  - Expose getHealth() for provider health introspection.
 */

import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  LLMGateway,
  OpenAIProvider,
  AnthropicProvider,
  GoogleProvider,
  type ProviderHealth,
  type ProviderUsage,
  type LLMChatRequest,
  type LLMChatResponse,
  type LLMStreamChunk,
  type LLMProvider,
} from '@zenagent/sdk';
import { LlmKeysService } from './llm-keys.service.js';

// ---------------------------------------------------------------------------
// Re-export legacy types for backwards compatibility with existing callers.
// ---------------------------------------------------------------------------

export type LlmProvider = 'openai' | 'anthropic' | 'google';

export interface LlmCompletionOptions {
  provider: LlmProvider;
  model: string;
  messages: Array<{ role: string; content: string }>;
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
  fallbackChain?: Array<{ provider: LlmProvider; model: string }>;
}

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

// ---------------------------------------------------------------------------
// Platform-default key resolution
// ---------------------------------------------------------------------------

/**
 * Attempt to resolve a platform-level API key for a given provider using
 * environment variables.
 */
function resolvePlatformKey(provider: LlmProvider): string | null {
  switch (provider) {
    case 'openai':
      return process.env['OPENAI_API_KEY'] ?? null;
    case 'anthropic':
      return process.env['ANTHROPIC_API_KEY'] ?? null;
    case 'google':
      return process.env['GOOGLE_AI_API_KEY'] ?? null;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Gateway cache
// ---------------------------------------------------------------------------

/**
 * Cache entry holding a per-workspace LLMGateway instance and the set of
 * provider IDs it was initialised with (to detect stale entries).
 */
interface GatewayEntry {
  gateway: LLMGateway;
  providerIds: string[];
}

// ---------------------------------------------------------------------------
// Service implementation
// ---------------------------------------------------------------------------

/**
 * LLM Gateway service.
 *
 * Provides workspace-scoped LLM routing with automatic fallback, circuit
 * breaking, and health monitoring backed by the SDK's LLMGateway.
 */
@Injectable()
export class LlmGatewayService implements OnModuleInit {
  private readonly logger = new Logger(LlmGatewayService.name);

  /** Platform-wide gateway used when no workspace-specific keys are found. */
  private platformGateway: LLMGateway | null = null;

  /** Per-workspace gateway cache. Keyed by workspaceId. */
  private readonly workspaceGateways = new Map<string, GatewayEntry>();

  constructor(private readonly llmKeysService: LlmKeysService) {}

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  /**
   * Called by NestJS after the module is initialised.
   * Builds the platform-level gateway from environment variables.
   */
  async onModuleInit(): Promise<void> {
    this.platformGateway = this.buildPlatformGateway();
    const registeredCount = this.platformGateway
      ? this.platformGateway.getProviderHealth().size
      : 0;
    this.logger.log(
      `LlmGatewayService initialised — ${registeredCount} platform provider(s) loaded.`,
    );
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  /**
   * Send a chat request in the context of a workspace.
   *
   * Loads workspace-specific provider keys from the DB. If none are configured
   * for the requested provider(s), falls back to the platform gateway which
   * uses environment-variable keys.
   *
   * @param workspaceId - The calling workspace's ID.
   * @param request     - The LLM chat request.
   * @returns           The LLM chat response.
   */
  async chat(
    workspaceId: string,
    request: LLMChatRequest,
  ): Promise<LLMChatResponse> {
    const gateway = await this.resolveGateway(workspaceId);
    return gateway.chat(request);
  }

  /**
   * Stream a chat request in the context of a workspace.
   *
   * Falls back to the platform gateway when no workspace keys are configured.
   *
   * @param workspaceId - The calling workspace's ID.
   * @param request     - The LLM chat request.
   * @yields            Stream chunks as they arrive from the provider.
   */
  async *stream(
    workspaceId: string,
    request: LLMChatRequest,
  ): AsyncGenerator<LLMStreamChunk> {
    const gateway = await this.resolveGateway(workspaceId);
    yield* gateway.stream(request);
  }

  /**
   * Return provider health for the platform gateway.
   *
   * @returns A map of providerId → ProviderHealth.
   */
  getHealth(): Map<string, ProviderHealth> {
    if (!this.platformGateway) {
      return new Map();
    }
    return this.platformGateway.getProviderHealth();
  }

  /**
   * Return cumulative usage statistics for the platform gateway.
   */
  getUsageStats(): Map<string, ProviderUsage> {
    if (!this.platformGateway) {
      return new Map();
    }
    return this.platformGateway.getUsageStats();
  }

  // -------------------------------------------------------------------------
  // Legacy complete() / stream() surface (backwards compatibility)
  // -------------------------------------------------------------------------

  /**
   * Execute a completion request using the legacy LlmCompletionOptions shape.
   * Delegates to the platform gateway.
   *
   * @deprecated Prefer the workspace-scoped chat() method.
   */
  async complete(opts: LlmCompletionOptions): Promise<LlmCompletionResult> {
    this.logger.debug(
      `complete() called for provider=${opts.provider} model=${opts.model}`,
    );

    const gateway = this.platformGateway;
    if (!gateway || gateway.getActiveProvider() === null) {
      return {
        provider: opts.provider,
        model: opts.model,
        content: '',
        usage: { inputTokens: 0, outputTokens: 0 },
        latencyMs: 0,
      };
    }

    const request: LLMChatRequest = {
      model: opts.model,
      messages: opts.messages as LLMChatRequest['messages'],
      temperature: opts.temperature,
      maxTokens: opts.maxTokens,
    };

    const start = Date.now();
    const response = await gateway.chat(request);
    const latencyMs = Date.now() - start;

    return {
      provider: opts.provider,
      model: opts.model,
      content: response.content,
      usage: {
        inputTokens: response.usage?.promptTokens ?? 0,
        outputTokens: response.usage?.completionTokens ?? 0,
      },
      latencyMs,
    };
  }

  /**
   * Check the health of a specific provider by ID in the platform gateway.
   */
  async checkProviderHealth(
    provider: LlmProvider,
    _workspaceId: string,
  ): Promise<{ provider: LlmProvider; healthy: boolean; latencyMs: number }> {
    if (!this.platformGateway) {
      return { provider, healthy: false, latencyMs: 0 };
    }

    const start = Date.now();
    const health = this.platformGateway.getProviderHealth().get(provider);
    const latencyMs = Date.now() - start;

    return {
      provider,
      healthy: health?.status === 'healthy' || health?.status === 'degraded',
      latencyMs: health?.latencyMs ?? latencyMs,
    };
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /**
   * Resolve the best gateway for a given workspace.
   *
   * Returns a workspace-specific gateway if the workspace has DB-configured
   * keys; otherwise returns the platform gateway.
   *
   * @param workspaceId - The workspace to resolve keys for.
   */
  private async resolveGateway(workspaceId: string): Promise<LLMGateway> {
    // Attempt to load workspace keys from the DB.
    let workspaceGateway: LLMGateway | null = null;
    try {
      workspaceGateway = await this.buildWorkspaceGateway(workspaceId);
    } catch (err) {
      this.logger.warn(
        `Failed to load workspace keys for workspaceId=${workspaceId}, falling back to platform gateway: ${String(err)}`,
      );
    }

    if (workspaceGateway && workspaceGateway.getActiveProvider() !== null) {
      return workspaceGateway;
    }

    if (this.platformGateway && this.platformGateway.getActiveProvider() !== null) {
      this.logger.debug(
        `No workspace keys for workspaceId=${workspaceId} — using platform gateway.`,
      );
      return this.platformGateway;
    }

    // Return an empty gateway — callers will receive AllProvidersFailedError.
    return new LLMGateway();
  }

  /**
   * Build (or return a cached) workspace-specific LLMGateway loaded from DB keys.
   *
   * @param workspaceId - The workspace whose keys to load.
   */
  private async buildWorkspaceGateway(
    workspaceId: string,
  ): Promise<LLMGateway | null> {
    const keys = await this.llmKeysService.listKeys(workspaceId);
    if (!keys || keys.length === 0) {
      return null;
    }

    // Check if we already have a cached gateway with the same set of providers.
    const providerIds = keys.map((k) => k.provider).sort();
    const cached = this.workspaceGateways.get(workspaceId);
    if (
      cached &&
      JSON.stringify(cached.providerIds) === JSON.stringify(providerIds)
    ) {
      return cached.gateway;
    }

    const gateway = new LLMGateway({ circuitBreakerThreshold: 3 });
    let priority = 100;

    const providers: LlmProvider[] = ['openai', 'anthropic', 'google'];
    for (const providerName of providers) {
      const keyRecord = keys.find((k) => k.provider === providerName && k.isDefault);
      if (!keyRecord) continue;

      // We can only decrypt keys that the service holds; here we rely on
      // LlmKeysService.getKey() to return the decrypted value.
      const plainKey = await this.llmKeysService.getKey(workspaceId, providerName as 'openai' | 'anthropic' | 'google');
      if (!plainKey) continue;

      try {
        const provider = this.buildProvider(providerName as LlmProvider, plainKey);
        if (provider) {
          gateway.registerProvider(provider, { priority });
          priority -= 10;
        }
      } catch (err) {
        this.logger.warn(
          `Failed to build provider adapter for ${providerName} (workspace=${workspaceId}): ${String(err)}`,
        );
      }
    }

    this.workspaceGateways.set(workspaceId, { gateway, providerIds });
    return gateway;
  }

  /**
   * Build the platform-level LLMGateway using environment variable API keys.
   */
  private buildPlatformGateway(): LLMGateway {
    const gateway = new LLMGateway({ circuitBreakerThreshold: 3 });
    const providers: LlmProvider[] = ['openai', 'anthropic', 'google'];
    let priority = 100;

    for (const providerName of providers) {
      const key = resolvePlatformKey(providerName);
      if (!key) continue;

      try {
        const provider = this.buildProvider(providerName, key);
        if (provider) {
          gateway.registerProvider(provider, { priority });
          priority -= 10;
          this.logger.debug(`Registered platform provider: ${providerName}`);
        }
      } catch (err) {
        this.logger.warn(
          `Failed to build platform provider adapter for ${providerName}: ${String(err)}`,
        );
      }
    }

    return gateway;
  }

  /**
   * Instantiate the correct provider adapter class for the given provider name.
   *
   * @param providerName - One of 'openai' | 'anthropic' | 'google'.
   * @param apiKey       - The plain-text API key.
   */
  private buildProvider(
    providerName: LlmProvider,
    apiKey: string,
  ): LLMProvider | null {
    switch (providerName) {
      case 'openai':
        return new OpenAIProvider({ apiKey });
      case 'anthropic':
        return new AnthropicProvider({ apiKey });
      case 'google':
        return new GoogleProvider({ apiKey });
      default:
        return null;
    }
  }
}

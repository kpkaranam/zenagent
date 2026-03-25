/**
 * LLM Gateway — manages multiple provider adapters with automatic fallback,
 * circuit breaking, health monitoring, and usage tracking.
 */

import type {
  LLMChatRequest,
  LLMChatResponse,
  LLMProvider,
  LLMStreamChunk,
} from './base.js';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** Health status for a single registered provider. */
export interface ProviderHealth {
  status: 'healthy' | 'degraded' | 'unhealthy';
  consecutiveFailures: number;
  lastFailure?: Date;
  lastSuccess?: Date;
  /** Most recent request latency in milliseconds. */
  latencyMs?: number;
}

/** Cumulative token usage tracked per provider. */
export interface ProviderUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  requestCount: number;
}

/** Options for registering a provider with the gateway. */
export interface ProviderRegistrationOptions {
  /**
   * Higher priority providers are tried first.
   * Defaults to the order in which providers are registered (first = highest).
   */
  priority?: number;
  /**
   * Reserved for future weighted-random routing.
   * Currently unused.
   */
  weight?: number;
}

/** Configuration options for LLMGateway. */
export interface LLMGatewayConfig {
  /**
   * Interval in milliseconds between automatic health checks.
   * Set to 0 to disable background health checks.
   * Defaults to 0 (disabled — use healthCheckAll() manually).
   */
  healthCheckInterval?: number;
  /**
   * Number of consecutive failures before a provider is marked 'unhealthy'.
   * Defaults to 3.
   */
  circuitBreakerThreshold?: number;
  /**
   * Seconds to wait after a provider becomes 'unhealthy' before allowing a
   * single test request (transitions to 'degraded').
   * Defaults to 30.
   */
  cooldownSeconds?: number;
  /**
   * Maximum retries per provider before moving to the next one in the
   * fallback chain.
   * Defaults to 1.
   */
  maxRetries?: number;
}

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

interface RegisteredProvider {
  provider: LLMProvider;
  priority: number;
  weight: number;
}

interface ProviderFailureDetail {
  providerId: string;
  error: Error;
}

// ---------------------------------------------------------------------------
// Error classes
// ---------------------------------------------------------------------------

/**
 * Thrown when every registered provider has been tried and all have failed.
 */
export class AllProvidersFailedError extends Error {
  constructor(public readonly failures: ProviderFailureDetail[]) {
    const summary = failures
      .map((f) => `${f.providerId}: ${f.error.message}`)
      .join('; ');
    super(`All providers failed — ${summary}`);
    this.name = 'AllProvidersFailedError';
  }
}

// ---------------------------------------------------------------------------
// LLMGateway implementation
// ---------------------------------------------------------------------------

/**
 * Multi-provider gateway that routes LLM requests to the highest-priority
 * healthy provider and falls back automatically on failure.
 *
 * Features:
 *  - Priority-based provider selection
 *  - Per-provider circuit breaker (healthy → unhealthy → degraded → healthy)
 *  - Automatic fallback chain on failure
 *  - Cumulative usage / token statistics
 *  - Optional periodic health check (disabled by default)
 *
 * @example
 * ```ts
 * const gateway = new LLMGateway({ circuitBreakerThreshold: 3 });
 * gateway.registerProvider(new OpenAIProvider({ apiKey: '...' }), { priority: 10 });
 * gateway.registerProvider(new AnthropicProvider({ apiKey: '...' }), { priority: 5 });
 *
 * const response = await gateway.chat({
 *   model: 'gpt-4o',
 *   messages: [{ role: 'user', content: 'Hello!' }],
 * });
 * ```
 */
export class LLMGateway implements LLMProvider {
  readonly providerId = 'gateway';

  private readonly circuitBreakerThreshold: number;
  private readonly cooldownSeconds: number;
  private readonly maxRetries: number;

  private readonly registrations: RegisteredProvider[] = [];
  private readonly healthMap = new Map<string, ProviderHealth>();
  private readonly usageMap = new Map<string, ProviderUsage>();

  private healthCheckTimer: ReturnType<typeof setInterval> | null = null;

  /**
   * @param config - Optional gateway-wide configuration.
   */
  constructor(config: LLMGatewayConfig = {}) {
    this.circuitBreakerThreshold = config.circuitBreakerThreshold ?? 3;
    this.cooldownSeconds = config.cooldownSeconds ?? 30;
    this.maxRetries = config.maxRetries ?? 1;

    if (config.healthCheckInterval && config.healthCheckInterval > 0) {
      this.healthCheckTimer = setInterval(
        () => void this.healthCheckAll(),
        config.healthCheckInterval,
      );
      // Allow the Node.js process to exit even if the timer is active.
      if (this.healthCheckTimer.unref) {
        this.healthCheckTimer.unref();
      }
    }
  }

  // -------------------------------------------------------------------------
  // Provider registration
  // -------------------------------------------------------------------------

  /**
   * Register an LLM provider with the gateway.
   *
   * Providers are tried in descending priority order.
   * Registering the same providerId twice updates its options.
   *
   * @param provider - The provider adapter to register.
   * @param options  - Optional priority and weight settings.
   */
  registerProvider(
    provider: LLMProvider,
    options: ProviderRegistrationOptions = {},
  ): void {
    // Remove any existing registration for this provider ID.
    const existingIdx = this.registrations.findIndex(
      (r) => r.provider.providerId === provider.providerId,
    );
    if (existingIdx !== -1) {
      this.registrations.splice(existingIdx, 1);
    }

    const priority =
      options.priority ??
      (this.registrations.length > 0
        ? Math.min(...this.registrations.map((r) => r.priority)) - 1
        : 0);

    this.registrations.push({
      provider,
      priority,
      weight: options.weight ?? 1,
    });

    // Initialise health state if not already tracked.
    if (!this.healthMap.has(provider.providerId)) {
      this.healthMap.set(provider.providerId, {
        status: 'healthy',
        consecutiveFailures: 0,
      });
    }

    // Initialise usage tracking.
    if (!this.usageMap.has(provider.providerId)) {
      this.usageMap.set(provider.providerId, {
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        requestCount: 0,
      });
    }
  }

  /**
   * Remove a registered provider by its providerId.
   * No-op if the provider is not registered.
   *
   * @param name - The `providerId` of the provider to remove.
   */
  removeProvider(name: string): void {
    const idx = this.registrations.findIndex(
      (r) => r.provider.providerId === name,
    );
    if (idx !== -1) {
      this.registrations.splice(idx, 1);
    }
  }

  // -------------------------------------------------------------------------
  // Chat (non-streaming)
  // -------------------------------------------------------------------------

  /**
   * Send a chat request. Tries providers in priority order, falling back on
   * failure. Throws AllProvidersFailedError if no provider succeeds.
   *
   * Implements the LLMProvider interface (uses the legacy LLMChatRequest type).
   */
  async chat(request: LLMChatRequest): Promise<LLMChatResponse> {
    const failures: ProviderFailureDetail[] = [];
    const candidates = this.getSortedCandidates();

    if (candidates.length === 0) {
      throw new AllProvidersFailedError([]);
    }

    for (const reg of candidates) {
      const health = this.healthMap.get(reg.provider.providerId)!;

      if (!this.isProviderAllowed(health)) {
        continue;
      }

      let lastErr: Error | undefined;
      for (let attempt = 0; attempt < this.maxRetries; attempt++) {
        const start = Date.now();
        try {
          const response = await reg.provider.chat(request);
          const latencyMs = Date.now() - start;
          this.onSuccess(reg.provider.providerId, latencyMs, response.usage);
          return response;
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error(String(err));
        }
      }

      // All retries for this provider exhausted.
      this.onFailure(reg.provider.providerId);
      console.warn(
        `[LLMGateway] Provider "${reg.provider.providerId}" failed after ${this.maxRetries} attempt(s): ${lastErr!.message}. Trying next provider.`,
      );
      failures.push({ providerId: reg.provider.providerId, error: lastErr! });
    }

    throw new AllProvidersFailedError(failures);
  }

  // -------------------------------------------------------------------------
  // Stream (streaming)
  // -------------------------------------------------------------------------

  /**
   * Stream a chat request. Tries providers in priority order, falling back on
   * failure. Throws AllProvidersFailedError if no provider succeeds.
   *
   * Implements the LLMProvider interface.
   */
  async *stream(request: LLMChatRequest): AsyncGenerator<LLMStreamChunk> {
    const failures: ProviderFailureDetail[] = [];
    const candidates = this.getSortedCandidates();

    if (candidates.length === 0) {
      throw new AllProvidersFailedError([]);
    }

    for (const reg of candidates) {
      const health = this.healthMap.get(reg.provider.providerId)!;

      if (!this.isProviderAllowed(health)) {
        continue;
      }

      const start = Date.now();
      try {
        let lastUsage: LLMStreamChunk['usage'] | undefined;
        for await (const chunk of reg.provider.stream(request)) {
          if (chunk.usage) {
            lastUsage = chunk.usage;
          }
          yield chunk;
        }
        const latencyMs = Date.now() - start;
        this.onSuccess(reg.provider.providerId, latencyMs, lastUsage);
        return; // Stream completed successfully — stop iterating providers.
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        this.onFailure(reg.provider.providerId);
        console.warn(
          `[LLMGateway] Stream provider "${reg.provider.providerId}" failed: ${error.message}. Trying next provider.`,
        );
        failures.push({ providerId: reg.provider.providerId, error });
      }
    }

    throw new AllProvidersFailedError(failures);
  }

  // -------------------------------------------------------------------------
  // Health check
  // -------------------------------------------------------------------------

  /**
   * Run health checks on all registered providers and update their health
   * status based on the results.
   */
  async healthCheckAll(): Promise<void> {
    const checks = this.registrations.map(async (reg) => {
      const start = Date.now();
      try {
        const healthy = await reg.provider.healthCheck();
        const latencyMs = Date.now() - start;
        const current = this.healthMap.get(reg.provider.providerId)!;
        if (healthy) {
          this.healthMap.set(reg.provider.providerId, {
            ...current,
            status: 'healthy',
            consecutiveFailures: 0,
            lastSuccess: new Date(),
            latencyMs,
          });
        } else {
          this.onFailure(reg.provider.providerId);
        }
      } catch {
        this.onFailure(reg.provider.providerId);
      }
    });

    await Promise.allSettled(checks);
  }

  /**
   * Implements the LLMProvider interface health check.
   * Returns true if at least one registered provider is healthy or degraded.
   */
  async healthCheck(): Promise<boolean> {
    await this.healthCheckAll();
    return this.registrations.some((reg) => {
      const health = this.healthMap.get(reg.provider.providerId);
      return health && health.status !== 'unhealthy';
    });
  }

  // -------------------------------------------------------------------------
  // Provider introspection
  // -------------------------------------------------------------------------

  /**
   * Return the highest-priority provider that is currently healthy or degraded,
   * or null if none are available.
   */
  getActiveProvider(): LLMProvider | null {
    const candidates = this.getSortedCandidates();
    for (const reg of candidates) {
      const health = this.healthMap.get(reg.provider.providerId);
      if (health && this.isProviderAllowed(health)) {
        return reg.provider;
      }
    }
    return null;
  }

  /**
   * Return a snapshot of health state for all registered providers.
   */
  getProviderHealth(): Map<string, ProviderHealth> {
    return new Map(this.healthMap);
  }

  /**
   * Return cumulative token usage statistics per provider.
   */
  getUsageStats(): Map<string, ProviderUsage> {
    return new Map(this.usageMap);
  }

  /**
   * Stop the background health check interval if one is running.
   * Call this when you no longer need the gateway to prevent resource leaks.
   */
  destroy(): void {
    if (this.healthCheckTimer !== null) {
      clearInterval(this.healthCheckTimer);
      this.healthCheckTimer = null;
    }
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /**
   * Return registered providers sorted by priority descending (highest first).
   */
  private getSortedCandidates(): RegisteredProvider[] {
    return [...this.registrations].sort((a, b) => b.priority - a.priority);
  }

  /**
   * Determine whether a provider with the given health state should be tried.
   *
   * - 'healthy'   → always allowed
   * - 'degraded'  → allowed (one test request during cooldown recovery)
   * - 'unhealthy' → blocked unless cooldown has elapsed (transitions to 'degraded')
   */
  private isProviderAllowed(health: ProviderHealth): boolean {
    if (health.status === 'healthy' || health.status === 'degraded') {
      return true;
    }

    // status === 'unhealthy' — check cooldown
    if (health.lastFailure) {
      const elapsedMs = Date.now() - health.lastFailure.getTime();
      if (elapsedMs >= this.cooldownSeconds * 1000) {
        // Transition to degraded — allow one test request.
        health.status = 'degraded';
        return true;
      }
    }

    return false;
  }

  /**
   * Record a successful request for a provider.
   */
  private onSuccess(
    providerId: string,
    latencyMs: number,
    usage?: { promptTokens: number; completionTokens: number; totalTokens: number },
  ): void {
    const current = this.healthMap.get(providerId)!;
    this.healthMap.set(providerId, {
      status: 'healthy',
      consecutiveFailures: 0,
      lastSuccess: new Date(),
      lastFailure: current.lastFailure,
      latencyMs,
    });

    if (usage) {
      const existing = this.usageMap.get(providerId) ?? {
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        requestCount: 0,
      };
      this.usageMap.set(providerId, {
        promptTokens: existing.promptTokens + (usage.promptTokens ?? 0),
        completionTokens: existing.completionTokens + (usage.completionTokens ?? 0),
        totalTokens: existing.totalTokens + (usage.totalTokens ?? 0),
        requestCount: existing.requestCount + 1,
      });
    }
  }

  /**
   * Record a failed request for a provider. Updates circuit breaker state.
   */
  private onFailure(providerId: string): void {
    const current = this.healthMap.get(providerId) ?? {
      status: 'healthy' as const,
      consecutiveFailures: 0,
    };

    const consecutiveFailures = current.consecutiveFailures + 1;
    const status =
      consecutiveFailures >= this.circuitBreakerThreshold
        ? 'unhealthy'
        : current.status === 'degraded'
          ? 'unhealthy' // Failed while in degraded state — remain unhealthy
          : current.status;

    this.healthMap.set(providerId, {
      status,
      consecutiveFailures,
      lastFailure: new Date(),
      lastSuccess: current.lastSuccess,
      latencyMs: current.latencyMs,
    });
  }
}

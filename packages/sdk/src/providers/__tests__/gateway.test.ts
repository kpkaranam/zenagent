/**
 * Unit tests for the LLMGateway class.
 *
 * All provider interactions are handled via lightweight mock implementations of
 * the LLMProvider interface — no real HTTP calls are made.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LLMGateway, AllProvidersFailedError } from '../gateway.js';
import type { LLMProvider, LLMChatRequest, LLMChatResponse, LLMStreamChunk } from '../base.js';

// ---------------------------------------------------------------------------
// Mock provider helpers
// ---------------------------------------------------------------------------

/** Minimal successful chat response. */
const makeResponse = (content = 'ok', provider = 'mock'): LLMChatResponse => ({
  content,
  usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
  stopReason: 'stop',
});

/** Build a mock LLMProvider. */
function makeProvider(
  id: string,
  opts: {
    chatImpl?: () => Promise<LLMChatResponse>;
    streamImpl?: () => AsyncGenerator<LLMStreamChunk>;
    healthImpl?: () => Promise<boolean>;
  } = {},
): LLMProvider {
  return {
    providerId: id,
    chat: opts.chatImpl ?? (() => Promise.resolve(makeResponse('ok', id))),
    stream:
      opts.streamImpl ??
      (async function* () {
        yield { delta: 'hello', done: false };
        yield { delta: '', done: true, usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 } };
      }),
    healthCheck: opts.healthImpl ?? (() => Promise.resolve(true)),
  };
}

/** Build a provider whose chat() always throws. */
function makeFailingProvider(id: string, message = 'provider error'): LLMProvider {
  return makeProvider(id, {
    chatImpl: () => Promise.reject(new Error(message)),
    streamImpl: async function* () {
      throw new Error(message);
      // eslint-disable-next-line no-unreachable
      yield { delta: '', done: true };
    },
    healthImpl: () => Promise.resolve(false),
  });
}

/** Minimal chat request fixture. */
const chatRequest: LLMChatRequest = {
  model: 'gpt-4o',
  messages: [{ role: 'user', content: 'Hello' }],
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('LLMGateway', () => {
  describe('Provider registration', () => {
    it('registers a provider and makes it available as the active provider', () => {
      const gateway = new LLMGateway();
      const provider = makeProvider('openai');
      gateway.registerProvider(provider, { priority: 10 });

      expect(gateway.getActiveProvider()).toBe(provider);
    });

    it('removes a provider by name', () => {
      const gateway = new LLMGateway();
      gateway.registerProvider(makeProvider('openai'), { priority: 10 });
      gateway.removeProvider('openai');

      expect(gateway.getActiveProvider()).toBeNull();
    });

    it('re-registers an existing provider ID, replacing the old registration', () => {
      const gateway = new LLMGateway();
      const p1 = makeProvider('openai');
      const p2 = makeProvider('openai');
      gateway.registerProvider(p1, { priority: 10 });
      gateway.registerProvider(p2, { priority: 10 });

      // Should not double-count
      expect(gateway.getProviderHealth().size).toBe(1);
    });

    it('returns null from getActiveProvider when no providers are registered', () => {
      const gateway = new LLMGateway();
      expect(gateway.getActiveProvider()).toBeNull();
    });
  });

  describe('Provider selection — priority routing', () => {
    it('routes to the highest-priority healthy provider', async () => {
      const gateway = new LLMGateway();
      const low = makeProvider('anthropic');
      const high = makeProvider('openai');

      gateway.registerProvider(low, { priority: 1 });
      gateway.registerProvider(high, { priority: 10 });

      const chatSpy = vi.spyOn(high, 'chat');
      const anthropicSpy = vi.spyOn(low, 'chat');

      await gateway.chat(chatRequest);

      expect(chatSpy).toHaveBeenCalledOnce();
      expect(anthropicSpy).not.toHaveBeenCalled();
    });
  });

  describe('Fallback chain', () => {
    it('falls back to the next provider when the primary fails', async () => {
      const gateway = new LLMGateway({ circuitBreakerThreshold: 5 });
      const primary = makeFailingProvider('openai');
      const fallback = makeProvider('anthropic');

      gateway.registerProvider(primary, { priority: 10 });
      gateway.registerProvider(fallback, { priority: 5 });

      const fallbackSpy = vi.spyOn(fallback, 'chat');

      const response = await gateway.chat(chatRequest);

      expect(fallbackSpy).toHaveBeenCalledOnce();
      expect(response.content).toBe('ok');
    });

    it('throws AllProvidersFailedError when all providers fail', async () => {
      const gateway = new LLMGateway({ circuitBreakerThreshold: 5 });
      gateway.registerProvider(makeFailingProvider('openai', 'err-a'), { priority: 10 });
      gateway.registerProvider(makeFailingProvider('anthropic', 'err-b'), { priority: 5 });

      await expect(gateway.chat(chatRequest)).rejects.toBeInstanceOf(
        AllProvidersFailedError,
      );
    });

    it('AllProvidersFailedError includes failure details for every provider', async () => {
      const gateway = new LLMGateway({ circuitBreakerThreshold: 5 });
      gateway.registerProvider(makeFailingProvider('openai', 'err-openai'), { priority: 10 });
      gateway.registerProvider(makeFailingProvider('anthropic', 'err-anthropic'), { priority: 5 });

      let thrown: AllProvidersFailedError | undefined;
      try {
        await gateway.chat(chatRequest);
      } catch (err) {
        thrown = err as AllProvidersFailedError;
      }

      expect(thrown).toBeDefined();
      expect(thrown!.failures).toHaveLength(2);
      expect(thrown!.failures.map((f) => f.providerId)).toContain('openai');
      expect(thrown!.failures.map((f) => f.providerId)).toContain('anthropic');
    });

    it('throws AllProvidersFailedError when no providers are registered', async () => {
      const gateway = new LLMGateway();
      await expect(gateway.chat(chatRequest)).rejects.toBeInstanceOf(
        AllProvidersFailedError,
      );
    });
  });

  describe('Circuit breaker', () => {
    it('marks a provider unhealthy after N consecutive failures', async () => {
      const threshold = 3;
      const gateway = new LLMGateway({
        circuitBreakerThreshold: threshold,
        maxRetries: 1,
      });
      const failProvider = makeFailingProvider('openai');
      const fallbackProvider = makeProvider('anthropic');
      gateway.registerProvider(failProvider, { priority: 10 });
      gateway.registerProvider(fallbackProvider, { priority: 5 });

      // Each call fails on 'openai' and falls back to 'anthropic'.
      for (let i = 0; i < threshold; i++) {
        await gateway.chat(chatRequest);
      }

      const health = gateway.getProviderHealth().get('openai')!;
      expect(health.status).toBe('unhealthy');
      expect(health.consecutiveFailures).toBe(threshold);
    });

    it('skips unhealthy providers in routing', async () => {
      const gateway = new LLMGateway({ circuitBreakerThreshold: 1, maxRetries: 1 });
      const failing = makeFailingProvider('openai');
      const healthy = makeProvider('anthropic');
      gateway.registerProvider(failing, { priority: 10 });
      gateway.registerProvider(healthy, { priority: 5 });

      // First call trips the circuit breaker.
      await gateway.chat(chatRequest);

      // Second call — 'openai' is now unhealthy; it should be skipped entirely.
      const failSpy = vi.spyOn(failing, 'chat');
      const healthySpy = vi.spyOn(healthy, 'chat');

      await gateway.chat(chatRequest);

      expect(failSpy).not.toHaveBeenCalled();
      expect(healthySpy).toHaveBeenCalled();
    });

    it('transitions unhealthy provider to degraded after cooldown', async () => {
      vi.useFakeTimers();

      const cooldownSeconds = 30;
      const gateway = new LLMGateway({
        circuitBreakerThreshold: 1,
        cooldownSeconds,
        maxRetries: 1,
      });

      // Register a provider that starts unhealthy.
      const failing = makeFailingProvider('openai');
      const fallback = makeProvider('anthropic');
      gateway.registerProvider(failing, { priority: 10 });
      gateway.registerProvider(fallback, { priority: 5 });

      // Trip the circuit breaker.
      await gateway.chat(chatRequest);
      expect(gateway.getProviderHealth().get('openai')!.status).toBe('unhealthy');

      // Advance time past the cooldown.
      vi.advanceTimersByTime(cooldownSeconds * 1000 + 1);

      // Next routing decision should transition it to degraded.
      expect(gateway['isProviderAllowed'](gateway.getProviderHealth().get('openai')!)).toBe(true);
      expect(gateway.getProviderHealth().get('openai')!.status).toBe('degraded');

      vi.useRealTimers();
    });

    it('transitions degraded provider back to healthy on success', async () => {
      vi.useFakeTimers();

      const gateway = new LLMGateway({
        circuitBreakerThreshold: 1,
        cooldownSeconds: 30,
        maxRetries: 1,
      });

      // A provider that fails once then succeeds.
      let callCount = 0;
      const recovering = makeProvider('openai', {
        chatImpl: () => {
          callCount++;
          if (callCount === 1) return Promise.reject(new Error('first fail'));
          return Promise.resolve(makeResponse('recovered'));
        },
      });
      gateway.registerProvider(recovering, { priority: 10 });

      // First call trips the circuit breaker.
      const fallback = makeProvider('anthropic');
      gateway.registerProvider(fallback, { priority: 5 });
      await gateway.chat(chatRequest);
      expect(gateway.getProviderHealth().get('openai')!.status).toBe('unhealthy');

      // Advance past cooldown to allow test request.
      vi.advanceTimersByTime(31_000);

      // Next call should route through 'openai' (degraded→test) and succeed.
      const response = await gateway.chat(chatRequest);
      expect(response.content).toBe('recovered');
      expect(gateway.getProviderHealth().get('openai')!.status).toBe('healthy');

      vi.useRealTimers();
    });
  });

  describe('Health checks', () => {
    it('healthCheckAll updates provider health status', async () => {
      const gateway = new LLMGateway();
      const unhealthy = makeProvider('openai', {
        healthImpl: () => Promise.resolve(false),
      });
      gateway.registerProvider(unhealthy, { priority: 10 });

      await gateway.healthCheckAll();

      const health = gateway.getProviderHealth().get('openai')!;
      expect(health.consecutiveFailures).toBeGreaterThan(0);
    });

    it('healthCheckAll marks a provider healthy after a successful check', async () => {
      const gateway = new LLMGateway({ circuitBreakerThreshold: 3 });
      const provider = makeProvider('openai', {
        healthImpl: () => Promise.resolve(true),
      });
      gateway.registerProvider(provider, { priority: 10 });

      // Manually degrade the provider.
      const health = gateway.getProviderHealth().get('openai')!;
      health.consecutiveFailures = 2;
      health.status = 'degraded';

      await gateway.healthCheckAll();

      const updated = gateway.getProviderHealth().get('openai')!;
      expect(updated.status).toBe('healthy');
      expect(updated.consecutiveFailures).toBe(0);
    });
  });

  describe('Streaming fallback', () => {
    it('streams successfully from the primary provider', async () => {
      const gateway = new LLMGateway();
      gateway.registerProvider(makeProvider('openai'), { priority: 10 });

      const chunks: LLMStreamChunk[] = [];
      for await (const chunk of gateway.stream(chatRequest)) {
        chunks.push(chunk);
      }

      expect(chunks.length).toBeGreaterThan(0);
      expect(chunks[chunks.length - 1].done).toBe(true);
    });

    it('falls back to the next provider when stream fails on the primary', async () => {
      const gateway = new LLMGateway({ circuitBreakerThreshold: 5 });
      gateway.registerProvider(makeFailingProvider('openai'), { priority: 10 });

      const fallback = makeProvider('anthropic');
      const streamSpy = vi.spyOn(fallback, 'stream');
      gateway.registerProvider(fallback, { priority: 5 });

      const chunks: LLMStreamChunk[] = [];
      for await (const chunk of gateway.stream(chatRequest)) {
        chunks.push(chunk);
      }

      expect(streamSpy).toHaveBeenCalled();
      expect(chunks.length).toBeGreaterThan(0);
    });

    it('throws AllProvidersFailedError when all streams fail', async () => {
      const gateway = new LLMGateway({ circuitBreakerThreshold: 5 });
      gateway.registerProvider(makeFailingProvider('openai'), { priority: 10 });
      gateway.registerProvider(makeFailingProvider('anthropic'), { priority: 5 });

      const drain = async () => {
        for await (const _ of gateway.stream(chatRequest)) {
          // consume
        }
      };

      await expect(drain()).rejects.toBeInstanceOf(AllProvidersFailedError);
    });
  });

  describe('Usage statistics', () => {
    it('tracks token usage after a successful chat request', async () => {
      const gateway = new LLMGateway();
      gateway.registerProvider(makeProvider('openai'), { priority: 10 });

      await gateway.chat(chatRequest);

      const stats = gateway.getUsageStats().get('openai')!;
      expect(stats.promptTokens).toBe(10);
      expect(stats.completionTokens).toBe(5);
      expect(stats.totalTokens).toBe(15);
      expect(stats.requestCount).toBe(1);
    });

    it('accumulates usage across multiple requests', async () => {
      const gateway = new LLMGateway();
      gateway.registerProvider(makeProvider('openai'), { priority: 10 });

      await gateway.chat(chatRequest);
      await gateway.chat(chatRequest);

      const stats = gateway.getUsageStats().get('openai')!;
      expect(stats.requestCount).toBe(2);
      expect(stats.totalTokens).toBe(30);
    });

    it('tracks usage per provider independently', async () => {
      const gateway = new LLMGateway({ circuitBreakerThreshold: 5 });
      gateway.registerProvider(makeFailingProvider('openai'), { priority: 10 });
      gateway.registerProvider(makeProvider('anthropic'), { priority: 5 });

      await gateway.chat(chatRequest);

      const openaiStats = gateway.getUsageStats().get('openai')!;
      const anthropicStats = gateway.getUsageStats().get('anthropic')!;

      // openai failed — no successful tokens tracked
      expect(openaiStats.requestCount).toBe(0);
      // anthropic succeeded
      expect(anthropicStats.requestCount).toBe(1);
      expect(anthropicStats.totalTokens).toBe(15);
    });
  });
});

/**
 * Tests for AgentConfig validation helpers (TASK-017).
 */

import { describe, it, expect } from 'vitest';
import {
  defineAgent,
  validateAgentConfig,
  DEFAULT_TEMPERATURE,
  DEFAULT_MAX_TOKENS,
  DEFAULT_MEMORY_STRATEGY,
  agentConfigSchema,
} from '../config.js';
import { Agent } from '../agent.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const validConfig = {
  name: 'support-bot',
  systemPrompt: 'You are a helpful support agent.',
  llm: { provider: 'openai' as const, model: 'gpt-4o' },
};

// ---------------------------------------------------------------------------
// Default exports
// ---------------------------------------------------------------------------

describe('defaults', () => {
  it('exports DEFAULT_TEMPERATURE = 0.7', () => {
    expect(DEFAULT_TEMPERATURE).toBe(0.7);
  });

  it('exports DEFAULT_MAX_TOKENS = 4096', () => {
    expect(DEFAULT_MAX_TOKENS).toBe(4096);
  });

  it('exports DEFAULT_MEMORY_STRATEGY = sliding-window', () => {
    expect(DEFAULT_MEMORY_STRATEGY).toBe('sliding-window');
  });
});

// ---------------------------------------------------------------------------
// validateAgentConfig
// ---------------------------------------------------------------------------

describe('validateAgentConfig', () => {
  it('returns success:true for a valid minimal config', () => {
    const result = validateAgentConfig(validConfig);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.config.name).toBe('support-bot');
    }
  });

  it('returns success:false when name is missing', () => {
    const result = validateAgentConfig({ systemPrompt: 'hello', llm: { provider: 'openai', model: 'gpt-4o' } });
    expect(result.success).toBe(false);
  });

  it('returns success:false when name exceeds 100 chars', () => {
    const result = validateAgentConfig({ ...validConfig, name: 'a'.repeat(101) });
    expect(result.success).toBe(false);
    if (!result.success) {
      const nameError = result.errors.issues.find((i) => i.path[0] === 'name');
      expect(nameError).toBeDefined();
    }
  });

  it('returns success:false when systemPrompt is missing', () => {
    const result = validateAgentConfig({ name: 'bot', llm: { provider: 'openai', model: 'gpt-4o' } });
    expect(result.success).toBe(false);
  });

  it('returns success:false when systemPrompt exceeds 10000 chars', () => {
    const result = validateAgentConfig({ ...validConfig, systemPrompt: 'x'.repeat(10001) });
    expect(result.success).toBe(false);
  });

  it('returns success:false when llm.provider is invalid', () => {
    const result = validateAgentConfig({ ...validConfig, llm: { provider: 'grok', model: 'grok-1' } });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.issues.length).toBeGreaterThan(0);
    }
  });

  it('returns success:false when llm.temperature is below 0', () => {
    const result = validateAgentConfig({ ...validConfig, llm: { provider: 'openai', model: 'gpt-4o', temperature: -0.1 } });
    expect(result.success).toBe(false);
  });

  it('returns success:false when llm.temperature exceeds 2', () => {
    const result = validateAgentConfig({ ...validConfig, llm: { provider: 'openai', model: 'gpt-4o', temperature: 2.1 } });
    expect(result.success).toBe(false);
  });

  it('validates temperature = 0 as valid', () => {
    const result = validateAgentConfig({ ...validConfig, llm: { provider: 'openai', model: 'gpt-4o', temperature: 0 } });
    expect(result.success).toBe(true);
  });

  it('validates temperature = 2 as valid', () => {
    const result = validateAgentConfig({ ...validConfig, llm: { provider: 'openai', model: 'gpt-4o', temperature: 2 } });
    expect(result.success).toBe(true);
  });

  it('returns success:false when description exceeds 500 chars', () => {
    const result = validateAgentConfig({ ...validConfig, description: 'd'.repeat(501) });
    expect(result.success).toBe(false);
  });

  it('returns success:true with all optional fields populated', () => {
    const result = validateAgentConfig({
      ...validConfig,
      description: 'A helpful bot',
      llm: {
        provider: 'anthropic',
        model: 'claude-3-5-sonnet-20241022',
        temperature: 0.5,
        maxTokens: 2048,
        fallback: [{ provider: 'openai', model: 'gpt-4o' }],
      },
      tools: [{ name: 'search', description: 'Search the web', parameters: {} }],
      memory: { strategy: 'sliding-window', maxMessages: 30 },
      channels: { web: { enabled: true } },
    });
    expect(result.success).toBe(true);
  });

  it('validates fallback chain recursively', () => {
    // A fallback with an invalid provider should fail
    const result = validateAgentConfig({
      ...validConfig,
      llm: {
        provider: 'openai',
        model: 'gpt-4o',
        fallback: [{ provider: 'not-a-provider', model: 'x' }],
      },
    });
    expect(result.success).toBe(false);
  });

  it('returns success:false for invalid memory strategy', () => {
    const result = validateAgentConfig({ ...validConfig, memory: { strategy: 'fifo' } });
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// defineAgent
// ---------------------------------------------------------------------------

describe('defineAgent', () => {
  it('returns an Agent instance for a valid config', () => {
    const agent = defineAgent(validConfig);
    expect(agent).toBeInstanceOf(Agent);
  });

  it('returns a config with the provided values', () => {
    const agent = defineAgent(validConfig);
    expect(agent.config.name).toBe('support-bot');
    expect(agent.config.llm.provider).toBe('openai');
  });

  it('throws ZodError for invalid config', () => {
    expect(() => defineAgent({ name: '', systemPrompt: 'hi', llm: { provider: 'openai', model: 'x' } })).toThrow();
  });

  it('throws for missing required fields', () => {
    expect(() => defineAgent({})).toThrow();
  });

  it('returns a frozen config object', () => {
    const agent = defineAgent(validConfig);
    expect(Object.isFrozen(agent.config)).toBe(true);
  });

  it('accepts all three valid providers', () => {
    for (const provider of ['openai', 'anthropic', 'google'] as const) {
      const agent = defineAgent({ ...validConfig, llm: { provider, model: 'some-model' } });
      expect(agent.config.llm.provider).toBe(provider);
    }
  });
});

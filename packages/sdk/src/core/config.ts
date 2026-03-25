/**
 * Agent configuration helpers with Zod validation.
 *
 * Provides a comprehensive Zod schema for AgentConfig, a `defineAgent` factory
 * that validates and freezes the config, and a `validateAgentConfig` helper for
 * safe validation without throwing.
 */

import { z } from 'zod';
import type { AgentConfig } from '@zenagent/shared';
import { Agent } from './agent.js';

// ---------------------------------------------------------------------------
// Re-export shared type so callers don't need two imports
// ---------------------------------------------------------------------------

export type { AgentConfig } from '@zenagent/shared';

// ---------------------------------------------------------------------------
// Sensible defaults
// ---------------------------------------------------------------------------

export const DEFAULT_TEMPERATURE = 0.7;
export const DEFAULT_MAX_TOKENS = 4096;
export const DEFAULT_MEMORY_STRATEGY = 'sliding-window' as const;

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

const llmProviderSchema = z.enum(['openai', 'anthropic', 'google'], {
  errorMap: () => ({
    message: "llm.provider must be one of: 'openai', 'anthropic', 'google'",
  }),
});

/**
 * Recursive LLM config schema.
 * The `fallback` array is typed lazily to allow recursion.
 */
const llmConfigSchema: z.ZodType<AgentConfig['llm']> = z.lazy(() =>
  z.object({
    provider: llmProviderSchema,
    model: z.string().min(1, 'llm.model must be a non-empty string'),
    temperature: z
      .number()
      .min(0, 'llm.temperature must be >= 0')
      .max(2, 'llm.temperature must be <= 2')
      .default(DEFAULT_TEMPERATURE)
      .optional(),
    maxTokens: z
      .number()
      .int('llm.maxTokens must be an integer')
      .positive('llm.maxTokens must be positive')
      .optional(),
    fallback: z.array(llmConfigSchema).optional(),
  }),
);

const toolDefinitionSchema = z.object({
  name: z.string().min(1, 'tool.name must be a non-empty string'),
  description: z.string().min(1, 'tool.description must be a non-empty string'),
  parameters: z.record(z.unknown()),
  handler: z.string().optional(),
});

const memoryConfigSchema = z.object({
  strategy: z.enum(['sliding-window', 'summary', 'full'], {
    errorMap: () => ({
      message: "memory.strategy must be one of: 'sliding-window', 'summary', 'full'",
    }),
  }),
  maxMessages: z
    .number()
    .int('memory.maxMessages must be an integer')
    .positive('memory.maxMessages must be positive')
    .optional(),
});

const webWidgetThemeSchema = z.object({
  primaryColor: z.string(),
  backgroundColor: z.string(),
  textColor: z.string(),
  position: z.enum(['bottom-right', 'bottom-left']),
});

const webChannelConfigSchema = z.object({
  enabled: z.boolean(),
  theme: webWidgetThemeSchema.optional(),
  greeting: z.string().optional(),
});

const slackChannelConfigSchema = z.object({
  enabled: z.boolean(),
  botToken: z.string().optional(),
  signingSecret: z.string().optional(),
  channels: z.array(z.string()).optional(),
});

const channelConfigSchema = z.object({
  web: webChannelConfigSchema.optional(),
  slack: slackChannelConfigSchema.optional(),
});

/**
 * Full AgentConfig Zod schema.
 */
export const agentConfigSchema = z.object({
  name: z
    .string()
    .min(1, 'name is required and must be at least 1 character')
    .max(100, 'name must be 100 characters or fewer'),
  description: z
    .string()
    .max(500, 'description must be 500 characters or fewer')
    .optional(),
  systemPrompt: z
    .string()
    .min(1, 'systemPrompt is required and must be at least 1 character')
    .max(10000, 'systemPrompt must be 10000 characters or fewer'),
  llm: llmConfigSchema,
  tools: z.array(toolDefinitionSchema).optional(),
  memory: memoryConfigSchema.optional(),
  channels: channelConfigSchema.optional(),
});

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Validation result returned by `validateAgentConfig`.
 */
export type ValidationResult =
  | { success: true; config: AgentConfig }
  | { success: false; errors: z.ZodError };

/**
 * Validate an AgentConfig without throwing.
 * Returns a discriminated union so callers can handle errors gracefully.
 */
export function validateAgentConfig(config: unknown): ValidationResult {
  const result = agentConfigSchema.safeParse(config);
  if (result.success) {
    return { success: true, config: result.data as AgentConfig };
  }
  return { success: false, errors: result.error };
}

/**
 * Define an agent from a plain configuration object.
 *
 * Validates the config with Zod (throws `ZodError` on failure), applies
 * defaults, freezes the config to prevent mutation, and returns an `Agent`.
 *
 * @example
 * ```ts
 * import { defineAgent } from '@zenagent/sdk';
 *
 * export default defineAgent({
 *   name: 'support-bot',
 *   systemPrompt: 'You are a helpful support agent.',
 *   llm: { provider: 'openai', model: 'gpt-4o' },
 * });
 * ```
 */
export function defineAgent(config: unknown): Agent {
  const parsed = agentConfigSchema.parse(config);
  const frozen = Object.freeze(parsed) as AgentConfig;
  return new Agent(frozen);
}

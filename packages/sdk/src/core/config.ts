/**
 * Agent configuration helpers.
 *
 * Re-exports AgentConfig from @zenagent/shared and provides a typed
 * `defineAgent` helper so users get autocomplete when writing agent definitions.
 *
 * TODO: implement in Sprint 1
 */

export type { AgentConfig } from '@zenagent/shared';

import type { AgentConfig } from '@zenagent/shared';
import { Agent } from './agent.js';

/**
 * Define an agent from a plain configuration object.
 *
 * The function validates the config and returns an Agent instance.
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
 *
 * TODO: add Zod validation in Sprint 1
 */
export function defineAgent(config: AgentConfig): Agent {
  // TODO: implement in Sprint 1 — validate config with Zod before constructing
  return new Agent(config);
}

/**
 * Agent class for defining and running agents locally or on the ZenAgent platform.
 *
 * TODO: implement in Sprint 1
 */

import type { AgentConfig } from '@zenagent/shared';

/**
 * The Agent class wraps an AgentConfig and provides methods to run the agent
 * locally during development or as a serializable unit for platform deployment.
 */
export class Agent {
  readonly config: AgentConfig;

  constructor(config: AgentConfig) {
    this.config = config;
  }

  /**
   * Run the agent with a user message and return the assistant reply.
   *
   * TODO: implement in Sprint 1
   */
  async run(_message: string): Promise<string> {
    throw new Error('Not implemented');
  }

  /**
   * Stream the agent response token-by-token.
   *
   * TODO: implement in Sprint 1
   */
  async *stream(_message: string): AsyncGenerator<string> {
    throw new Error('Not implemented');
    // eslint-disable-next-line no-unreachable
    yield '';
  }

  /**
   * Serialize the agent configuration to a plain object suitable for
   * `POST /v1/agents/:id/deploy`.
   *
   * TODO: implement in Sprint 1
   */
  toJSON(): AgentConfig {
    return this.config;
  }
}

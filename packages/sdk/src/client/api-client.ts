/**
 * Typed HTTP client for communicating with the ZenAgent platform API.
 *
 * Used by the CLI during `zen deploy`, `zen logs`, etc. and by the SDK when
 * making API calls on behalf of the user.
 *
 * TODO: implement in Sprint 1
 */

import type { Agent, AgentConfig, AgentVersion } from '@zenagent/shared';

// ---------------------------------------------------------------------------
// Client options
// ---------------------------------------------------------------------------

export interface ZenAgentClientOptions {
  /** ZenAgent platform API base URL. Defaults to https://api.zenagent.io/v1. */
  baseUrl?: string;
  /** API key used to authenticate all requests. */
  apiKey: string;
  /** Request timeout in milliseconds. Defaults to 30 000. */
  timeoutMs?: number;
}

// ---------------------------------------------------------------------------
// Paginated list type
// ---------------------------------------------------------------------------

export interface PaginatedList<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

// ---------------------------------------------------------------------------
// ZenAgentClient class
// ---------------------------------------------------------------------------

/**
 * Authenticated HTTP client for the ZenAgent platform API.
 *
 * @example
 * ```ts
 * import { ZenAgentClient } from '@zenagent/sdk';
 *
 * const client = new ZenAgentClient({ apiKey: process.env.ZENAGENT_API_KEY! });
 * const agents = await client.agents.list();
 * ```
 *
 * TODO: implement all methods in Sprint 1
 */
export class ZenAgentClient {
  constructor(_options: ZenAgentClientOptions) {
    // TODO: implement in Sprint 1 — store options, initialise HTTP client
  }

  // -------------------------------------------------------------------------
  // Agent endpoints
  // -------------------------------------------------------------------------

  readonly agents = {
    /**
     * List all agents in the authenticated workspace.
     * TODO: implement in Sprint 1
     */
    list: async (): Promise<PaginatedList<Agent>> => {
      throw new Error('Not implemented');
    },

    /**
     * Retrieve a single agent by ID.
     * TODO: implement in Sprint 1
     */
    get: async (_agentId: string): Promise<Agent> => {
      throw new Error('Not implemented');
    },

    /**
     * Create a new agent.
     * TODO: implement in Sprint 1
     */
    create: async (_config: Partial<AgentConfig>): Promise<Agent> => {
      throw new Error('Not implemented');
    },

    /**
     * Update an existing agent's configuration.
     * TODO: implement in Sprint 1
     */
    update: async (_agentId: string, _config: Partial<AgentConfig>): Promise<Agent> => {
      throw new Error('Not implemented');
    },

    /**
     * Delete an agent.
     * TODO: implement in Sprint 1
     */
    delete: async (_agentId: string): Promise<void> => {
      throw new Error('Not implemented');
    },
  };

  // -------------------------------------------------------------------------
  // Deployment endpoints
  // -------------------------------------------------------------------------

  readonly deployments = {
    /**
     * Deploy a new agent version.
     * TODO: implement in Sprint 1
     */
    deploy: async (_agentId: string, _config: AgentConfig): Promise<AgentVersion> => {
      throw new Error('Not implemented');
    },

    /**
     * List versions for an agent.
     * TODO: implement in Sprint 1
     */
    listVersions: async (_agentId: string): Promise<PaginatedList<AgentVersion>> => {
      throw new Error('Not implemented');
    },

    /**
     * Roll back an agent to a specific version number.
     * TODO: implement in Sprint 1
     */
    rollback: async (_agentId: string, _version: number): Promise<AgentVersion> => {
      throw new Error('Not implemented');
    },
  };

  // -------------------------------------------------------------------------
  // Logs endpoint
  // -------------------------------------------------------------------------

  readonly logs = {
    /**
     * Stream live logs from a deployed agent.
     * TODO: implement in Sprint 1
     */
    stream: async function* (_agentId: string): AsyncGenerator<string> {
      throw new Error('Not implemented');
      // eslint-disable-next-line no-unreachable
      yield '';
    },
  };
}

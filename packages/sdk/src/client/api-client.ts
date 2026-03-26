/**
 * Typed HTTP client for communicating with the ZenAgent platform API.
 *
 * Used by the CLI during `zen deploy`, `zen logs`, etc. and by the SDK when
 * making API calls on behalf of the user.
 */

import type { Agent, AgentConfig, AgentVersion } from '@zenagent/shared';
import type { TemplateCategory } from '@zenagent/shared';

// ---------------------------------------------------------------------------
// Client options
// ---------------------------------------------------------------------------

export interface ZenAgentClientOptions {
  /** ZenAgent platform API base URL. Defaults to https://api.zenagent.dev/v1. */
  baseUrl?: string;
  /** API key used to authenticate all requests. */
  apiKey: string;
  /** Request timeout in milliseconds. Defaults to 30 000. */
  timeoutMs?: number;
}

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export interface DeployResult {
  agentId: string;
  version: number;
  status: string;
  chatUrl: string;
  dashboardUrl: string;
}

export interface RollbackResult {
  agentId: string;
  fromVersion: number;
  toVersion: number;
  status: string;
  chatUrl: string;
}

export interface LogEntry {
  timestamp: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  conversationId?: string;
  metadata?: Record<string, unknown>;
}

export interface TemplateSubmission {
  name: string;
  description: string;
  category: TemplateCategory;
  tags: string[];
  config: AgentConfig;
  sampleConversations?: Array<Array<{ role: 'user' | 'assistant'; content: string }>>;
}

export interface TemplateResult {
  id: string;
  name: string;
  category: TemplateCategory;
  status: 'pending_review' | 'published' | 'draft' | 'rejected';
  trackUrl: string;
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
// API error
// ---------------------------------------------------------------------------

export class ZenAgentApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly body: unknown,
  ) {
    super(message);
    this.name = 'ZenAgentApiError';
  }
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
 * const client = new ZenAgentClient({ apiKey: process.env.ZEN_API_KEY! });
 * const agents = await client.agents.list();
 * ```
 */
export class ZenAgentClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;

  constructor(options: ZenAgentClientOptions) {
    this.baseUrl = (options.baseUrl ?? 'https://api.zenagent.dev/v1').replace(/\/$/, '');
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? 30_000;
  }

  // -------------------------------------------------------------------------
  // Core request helper
  // -------------------------------------------------------------------------

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    let responseBody: unknown;
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      responseBody = await response.json();
    } else {
      responseBody = await response.text();
    }

    if (!response.ok) {
      const message =
        typeof responseBody === 'object' &&
        responseBody !== null &&
        'message' in responseBody
          ? String((responseBody as Record<string, unknown>)['message'])
          : `HTTP ${response.status}`;
      throw new ZenAgentApiError(message, response.status, responseBody);
    }

    return responseBody as T;
  }

  // -------------------------------------------------------------------------
  // Agent endpoints
  // -------------------------------------------------------------------------

  readonly agents = {
    /**
     * List all agents in the authenticated workspace.
     */
    list: (): Promise<PaginatedList<Agent>> => {
      return this.request<PaginatedList<Agent>>('GET', '/agents');
    },

    /**
     * Retrieve a single agent by ID.
     */
    get: (agentId: string): Promise<Agent> => {
      return this.request<Agent>('GET', `/agents/${encodeURIComponent(agentId)}`);
    },

    /**
     * Create a new agent.
     */
    create: (config: Partial<AgentConfig>): Promise<Agent> => {
      return this.request<Agent>('POST', '/agents', config);
    },

    /**
     * Update an existing agent's configuration.
     */
    update: (agentId: string, config: Partial<AgentConfig>): Promise<Agent> => {
      return this.request<Agent>('PATCH', `/agents/${encodeURIComponent(agentId)}`, config);
    },

    /**
     * Delete an agent.
     */
    delete: (agentId: string): Promise<void> => {
      return this.request<void>('DELETE', `/agents/${encodeURIComponent(agentId)}`);
    },
  };

  // -------------------------------------------------------------------------
  // Deployment endpoints
  // -------------------------------------------------------------------------

  readonly deployments = {
    /**
     * Deploy a new agent version.
     */
    deploy: (
      agentId: string,
      config: AgentConfig,
      options?: { message?: string },
    ): Promise<AgentVersion> => {
      return this.request<AgentVersion>(
        'POST',
        `/agents/${encodeURIComponent(agentId)}/deploy`,
        { config, commitMessage: options?.message },
      );
    },

    /**
     * List versions for an agent.
     */
    listVersions: (agentId: string): Promise<PaginatedList<AgentVersion>> => {
      return this.request<PaginatedList<AgentVersion>>(
        'GET',
        `/agents/${encodeURIComponent(agentId)}/versions`,
      );
    },

    /**
     * Roll back an agent to a specific version number.
     */
    rollback: (agentId: string, version: number): Promise<AgentVersion> => {
      return this.request<AgentVersion>(
        'POST',
        `/agents/${encodeURIComponent(agentId)}/rollback`,
        { version },
      );
    },
  };

  // -------------------------------------------------------------------------
  // Logs endpoint
  // -------------------------------------------------------------------------

  readonly logs = {
    /**
     * Retrieve log entries from a deployed agent.
     */
    list: (
      agentId: string,
      options?: { lines?: number; level?: string },
    ): Promise<LogEntry[]> => {
      const params = new URLSearchParams();
      if (options?.lines !== undefined) params.set('lines', String(options.lines));
      if (options?.level) params.set('level', options.level);
      const query = params.toString() ? `?${params.toString()}` : '';
      return this.request<LogEntry[]>(
        'GET',
        `/agents/${encodeURIComponent(agentId)}/logs${query}`,
      );
    },

    /**
     * Stream live logs from a deployed agent.
     */
    stream: async function* (_agentId: string): AsyncGenerator<string> {
      throw new Error('Streaming not implemented — use polling with logs.list');
      // eslint-disable-next-line no-unreachable
      yield '';
    },
  };

  // -------------------------------------------------------------------------
  // Marketplace endpoints
  // -------------------------------------------------------------------------

  readonly marketplace = {
    /**
     * Submit an agent template for marketplace review.
     */
    submitTemplate: (data: TemplateSubmission): Promise<TemplateResult> => {
      return this.request<TemplateResult>('POST', '/marketplace/templates', data);
    },
  };

  // -------------------------------------------------------------------------
  // Convenience methods (used by CLI commands)
  // -------------------------------------------------------------------------

  async deployAgent(
    agentId: string,
    config: AgentConfig,
    options?: { message?: string },
  ): Promise<DeployResult> {
    const version = await this.deployments.deploy(agentId, config, options);
    return {
      agentId,
      version: version.version,
      status: version.status,
      chatUrl: `https://api.zenagent.dev/agents/${agentId}/chat`,
      dashboardUrl: `https://app.zenagent.dev/agents/${agentId}`,
    };
  }

  async rollbackAgent(agentId: string, version: number): Promise<RollbackResult> {
    // Fetch current active version number before rolling back
    const versions = await this.deployments.listVersions(agentId);
    const activeVersion = versions.data.find((v) => v.status === 'active');
    const fromVersion = activeVersion?.version ?? version + 1;

    const result = await this.deployments.rollback(agentId, version);
    return {
      agentId,
      fromVersion,
      toVersion: result.version,
      status: result.status,
      chatUrl: `https://api.zenagent.dev/agents/${agentId}/chat`,
    };
  }

  async getLogs(
    agentId: string,
    options?: { lines?: number; level?: string },
  ): Promise<LogEntry[]> {
    return this.logs.list(agentId, options);
  }

  async submitTemplate(data: TemplateSubmission): Promise<TemplateResult> {
    return this.marketplace.submitTemplate(data);
  }
}

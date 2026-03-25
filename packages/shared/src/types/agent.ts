/**
 * Agent-related shared TypeScript types and interfaces.
 * These types are shared across the API, SDK, and web packages.
 */

import type { ChannelConfig } from './channel.js';

// ---------------------------------------------------------------------------
// LLM configuration
// ---------------------------------------------------------------------------

/** Supported LLM providers. */
export type LLMProvider = 'openai' | 'anthropic' | 'google';

/** Configuration for a single LLM provider/model pairing. */
export interface LLMConfig {
  /** The LLM provider to use. */
  provider: LLMProvider;
  /** The model identifier (e.g. "gpt-4o", "claude-3-5-sonnet-20241022"). */
  model: string;
  /** Sampling temperature between 0 and 2. Defaults to provider default. */
  temperature?: number;
  /** Maximum number of tokens to generate in a single response. */
  maxTokens?: number;
  /** Ordered list of fallback configurations to try if the primary fails. */
  fallback?: LLMConfig[];
}

// ---------------------------------------------------------------------------
// Tool definitions
// ---------------------------------------------------------------------------

/** Definition of a tool that an agent can call during execution. */
export interface ToolDefinition {
  /** Unique name used to invoke the tool. */
  name: string;
  /** Human-readable description of what the tool does (surfaced to the LLM). */
  description: string;
  /** JSON Schema describing the parameters the tool accepts. */
  parameters: Record<string, unknown>;
  /**
   * Optional reference to the handler implementation.
   * For built-in tools this is a registry key; for custom tools it is a URL or function name.
   */
  handler?: string;
}

// ---------------------------------------------------------------------------
// Memory configuration
// ---------------------------------------------------------------------------

/** Configuration for the agent's conversation memory strategy. */
export interface MemoryConfig {
  /**
   * Memory management strategy:
   * - `sliding-window`: Keep the N most recent messages.
   * - `summary`: Summarise older messages into a condensed block.
   * - `full`: Retain the entire conversation history (use with care).
   */
  strategy: 'sliding-window' | 'summary' | 'full';
  /** Maximum number of messages to retain (used by `sliding-window`). */
  maxMessages?: number;
}

// ---------------------------------------------------------------------------
// Agent configuration snapshot
// ---------------------------------------------------------------------------

/**
 * Full configuration for an agent. This snapshot is stored in each
 * `AgentVersion` record so deployments are fully reproducible.
 */
export interface AgentConfig {
  /** Display name for the agent. */
  name: string;
  /** Optional human-readable description shown in the marketplace and dashboard. */
  description?: string;
  /** The system prompt injected at the start of every conversation. */
  systemPrompt: string;
  /** LLM provider and model configuration (with optional fallback chain). */
  llm: LLMConfig;
  /** Optional list of tools available to the agent. */
  tools?: ToolDefinition[];
  /** Optional memory management configuration. */
  memory?: MemoryConfig;
  /** Optional channel-specific configuration (web widget, Slack, etc.). */
  channels?: ChannelConfig;
}

// ---------------------------------------------------------------------------
// Agent status and versioning
// ---------------------------------------------------------------------------

/** Lifecycle status of an agent entity. */
export type AgentStatus = 'draft' | 'active' | 'inactive' | 'archived';

/** Deployment status of a specific agent version. */
export type AgentVersionStatus = 'active' | 'inactive' | 'rolling_back';

/**
 * An immutable snapshot of an agent's configuration at a point in time.
 * Each deployment creates a new version; rollback re-activates a prior version.
 */
export interface AgentVersion {
  /** UUID primary key. */
  id: string;
  /** UUID of the parent agent. */
  agentId: string;
  /** Monotonically increasing version number scoped to the agent. */
  version: number;
  /** Full configuration snapshot captured at deployment time. */
  config: AgentConfig;
  /** Current deployment status of this version. */
  status: AgentVersionStatus;
  /** UUID of the user who deployed this version, if applicable. */
  deployedBy?: string;
  /** Optional human-readable commit message describing changes in this version. */
  commitMessage?: string;
  /** ISO-8601 timestamp of when this version was created. */
  createdAt: string;
}

/**
 * Full agent record as returned by the API (includes metadata beyond config).
 */
export interface Agent {
  /** UUID primary key. */
  id: string;
  /** UUID of the owning workspace. */
  workspaceId: string;
  /** Display name. */
  name: string;
  /** URL-safe unique identifier within the workspace. */
  slug: string;
  /** Optional description. */
  description?: string;
  /** Current lifecycle status. */
  status: AgentStatus;
  /** UUID of the currently active version, if any. */
  activeVersionId?: string;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
  /** ISO-8601 last-updated timestamp. */
  updatedAt: string;
}

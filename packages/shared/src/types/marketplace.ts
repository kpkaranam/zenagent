/**
 * Marketplace shared TypeScript types and interfaces.
 * The marketplace allows users to publish, discover, and install pre-built agent templates.
 */

import type { AgentConfig } from './agent.js';
import type { ToolDefinition } from './agent.js';

// ---------------------------------------------------------------------------
// Template categories and status
// ---------------------------------------------------------------------------

/** Categorisation of a marketplace template by use-case domain. */
export type TemplateCategory =
  | 'customer-support'
  | 'sales'
  | 'hr'
  | 'operations'
  | 'marketing'
  | 'engineering'
  | 'custom';

/** Publishing lifecycle status of a marketplace template. */
export type TemplateStatus = 'draft' | 'pending_review' | 'published' | 'rejected';

// ---------------------------------------------------------------------------
// Marketplace template
// ---------------------------------------------------------------------------

/** A sample conversation turn included with a template for preview. */
export interface SampleConversationTurn {
  /** Whether this turn is from the user or the assistant. */
  role: 'user' | 'assistant';
  /** Content of the turn. */
  content: string;
}

/** LLM requirements declared by a template. */
export interface TemplateLLMRequirements {
  /** Minimum context window (in tokens) needed for the template to function well. */
  minContextWindow?: number;
  /** Whether tool/function calling support is required. */
  toolCallSupport?: boolean;
  /** Recommended provider for optimal results. */
  recommendedProvider?: string;
}

/** A published or draft marketplace template. */
export interface MarketplaceTemplate {
  /** UUID primary key. */
  id: string;
  /** UUID of the author (workspace member who submitted the template). */
  authorId: string;
  /** Display name of the template. */
  name: string;
  /** URL-safe unique identifier. */
  slug: string;
  /** Short description shown in listing cards. */
  description: string;
  /** Long-form description in Markdown, shown on the template detail page. */
  longDescription?: string;
  /** Use-case domain category. */
  category: TemplateCategory;
  /** Searchable tags. */
  tags: string[];
  /** The base AgentConfig that will be cloned when the template is installed. */
  config: AgentConfig;
  /** Tool definitions bundled with this template. */
  toolDefinitions: ToolDefinition[];
  /** Preview conversations to illustrate the agent's behaviour. */
  sampleConversations: SampleConversationTurn[][];
  /** Names of external integrations the template requires (e.g. "zendesk", "stripe"). */
  requiredIntegrations: string[];
  /** LLM capability requirements. */
  llmRequirements: TemplateLLMRequirements;
  /** URL of the template's icon image. */
  iconUrl?: string;
  /** Total number of times this template has been installed. */
  installCount: number;
  /**
   * Average star rating (1–5), computed as `ratingSum / ratingCount`.
   * May be null if the template has not yet been rated.
   */
  rating?: number;
  /** Publishing status. */
  status: TemplateStatus;
  /** Reviewer notes (may be populated on rejection). */
  reviewNotes?: string;
  /** ISO-8601 timestamp when the template was approved and published. */
  publishedAt?: string;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
  /** ISO-8601 last-updated timestamp. */
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Template install
// ---------------------------------------------------------------------------

/** A record of a template installation into a workspace. */
export interface TemplateInstall {
  /** UUID primary key. */
  id: string;
  /** UUID of the installed template. */
  templateId: string;
  /** UUID of the workspace the template was installed into. */
  workspaceId: string;
  /** UUID of the agent created from the template. */
  agentId: string;
  /** UUID of the user who performed the installation. */
  installedBy: string;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Template rating
// ---------------------------------------------------------------------------

/** A star rating and optional written review left by a user for a template. */
export interface TemplateRating {
  /** UUID primary key. */
  id: string;
  /** UUID of the rated template. */
  templateId: string;
  /** UUID of the rating author. */
  userId: string;
  /** Integer star rating from 1 (worst) to 5 (best). */
  rating: number;
  /** Optional written review. */
  review?: string;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
}

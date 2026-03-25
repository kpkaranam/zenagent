/**
 * Shared constants used across the ZenAgent platform.
 * Importing from this module rather than duplicating literals prevents drift
 * between packages and makes global updates straightforward.
 */

// ---------------------------------------------------------------------------
// LLM providers
// ---------------------------------------------------------------------------

/** Tuple of all supported LLM provider identifiers. */
export const LLM_PROVIDERS = ['openai', 'anthropic', 'google'] as const;

// ---------------------------------------------------------------------------
// Channel types
// ---------------------------------------------------------------------------

/** Tuple of all supported agent channel types. */
export const CHANNEL_TYPES = ['web', 'slack', 'webhook'] as const;

// ---------------------------------------------------------------------------
// Roles and statuses
// ---------------------------------------------------------------------------

/** Tuple of all workspace member role identifiers. */
export const MEMBER_ROLES = ['owner', 'editor', 'viewer'] as const;

/** Tuple of all agent lifecycle status identifiers. */
export const AGENT_STATUSES = ['draft', 'active', 'inactive', 'archived'] as const;

/** Tuple of all agent version deployment status identifiers. */
export const AGENT_VERSION_STATUSES = ['active', 'inactive', 'rolling_back'] as const;

/** Tuple of all conversation lifecycle status identifiers. */
export const CONVERSATION_STATUSES = ['active', 'completed', 'failed', 'abandoned'] as const;

/** Tuple of all document ingestion status identifiers. */
export const DOCUMENT_STATUSES = ['pending', 'processing', 'indexed', 'failed'] as const;

/** Tuple of all webhook event processing status identifiers. */
export const WEBHOOK_EVENT_STATUSES = [
  'pending',
  'processing',
  'delivered',
  'failed',
  'dead_letter',
] as const;

/** Tuple of all marketplace template publishing status identifiers. */
export const TEMPLATE_STATUSES = ['draft', 'pending_review', 'published', 'rejected'] as const;

/** Tuple of all template category identifiers. */
export const TEMPLATE_CATEGORIES = [
  'customer-support',
  'sales',
  'hr',
  'operations',
  'marketing',
  'engineering',
  'custom',
] as const;

/** Tuple of all workspace subscription plan identifiers. */
export const WORKSPACE_PLANS = ['free', 'pro', 'team', 'enterprise'] as const;

/** Tuple of all API key scope identifiers. */
export const API_KEY_SCOPES = ['readonly', 'deploy', 'admin'] as const;

// ---------------------------------------------------------------------------
// File and knowledge base size limits
// ---------------------------------------------------------------------------

/** Maximum size of a single uploaded document file in bytes (50 MB). */
export const MAX_FILE_SIZE = 50 * 1024 * 1024;

/** Maximum total storage for all documents in a single knowledge base in bytes (500 MB). */
export const MAX_KB_SIZE = 500 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Knowledge base chunking defaults
// ---------------------------------------------------------------------------

/** Default target character length for document chunks. */
export const DEFAULT_CHUNK_SIZE = 1000;

/** Default character overlap between adjacent chunks. */
export const DEFAULT_CHUNK_OVERLAP = 200;

/** Default number of top-k chunks to retrieve in a RAG query. */
export const DEFAULT_RETRIEVAL_TOP_K = 5;

/** Default embedding model used for new knowledge bases. */
export const DEFAULT_EMBEDDING_MODEL = 'text-embedding-3-small';

/** Default embedding vector dimensionality for the default model. */
export const DEFAULT_EMBEDDING_DIMENSIONS = 1536;

// ---------------------------------------------------------------------------
// Pagination defaults
// ---------------------------------------------------------------------------

/** Default page size for list endpoints. */
export const DEFAULT_PAGE_SIZE = 20;

/** Maximum page size allowed on list endpoints. */
export const MAX_PAGE_SIZE = 100;

// ---------------------------------------------------------------------------
// Rate limiting defaults
// ---------------------------------------------------------------------------

/** Default maximum webhook requests allowed per minute per endpoint. */
export const DEFAULT_WEBHOOK_RATE_LIMIT = 100;

// ---------------------------------------------------------------------------
// Agent versioning
// ---------------------------------------------------------------------------

/** Maximum number of versions retained per agent before the oldest is pruned. */
export const MAX_AGENT_VERSIONS = 50;

// ---------------------------------------------------------------------------
// Security
// ---------------------------------------------------------------------------

/** Prefix applied to all live API keys for visual identification. */
export const API_KEY_PREFIX = 'za_live_';

/** Prefix applied to all test/development API keys. */
export const API_KEY_TEST_PREFIX = 'za_test_';

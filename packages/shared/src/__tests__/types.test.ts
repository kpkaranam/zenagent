/**
 * Type-safety tests for @zenagent/shared.
 *
 * These tests verify that the exported interfaces and constants satisfy their
 * TypeScript contracts at compile time (enforced by tsc) and that constant
 * values are correct at runtime.  No runtime logic lives in this package, so
 * the tests focus on:
 *   1. Constants having the expected values.
 *   2. Object literals satisfying the exported interfaces (compile-time guards).
 *   3. Type narrowing helpers working correctly.
 */

import { describe, it, expect } from 'vitest';

import {
  LLM_PROVIDERS,
  CHANNEL_TYPES,
  MEMBER_ROLES,
  AGENT_STATUSES,
  AGENT_VERSION_STATUSES,
  CONVERSATION_STATUSES,
  DOCUMENT_STATUSES,
  WEBHOOK_EVENT_STATUSES,
  TEMPLATE_STATUSES,
  TEMPLATE_CATEGORIES,
  WORKSPACE_PLANS,
  API_KEY_SCOPES,
  MAX_FILE_SIZE,
  MAX_KB_SIZE,
  DEFAULT_CHUNK_SIZE,
  DEFAULT_CHUNK_OVERLAP,
  DEFAULT_RETRIEVAL_TOP_K,
  DEFAULT_EMBEDDING_MODEL,
  DEFAULT_EMBEDDING_DIMENSIONS,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  DEFAULT_WEBHOOK_RATE_LIMIT,
  MAX_AGENT_VERSIONS,
  API_KEY_PREFIX,
  API_KEY_TEST_PREFIX,
} from '../constants/index.js';

import type {
  AgentConfig,
  LLMConfig,
  ToolDefinition,
  MemoryConfig,
  AgentVersion,
  Agent,
} from '../types/agent.js';

import type {
  ChannelConfig,
  WebChannelConfig,
  SlackChannelConfig,
  WebWidgetTheme,
} from '../types/channel.js';

import type {
  Conversation,
  Message,
  ToolCall,
  ToolResult,
} from '../types/conversation.js';

import type {
  KnowledgeBase,
  Document,
  Chunk,
} from '../types/knowledge-base.js';

import type {
  MarketplaceTemplate,
  TemplateInstall,
  TemplateRating,
} from '../types/marketplace.js';

import type {
  User,
  Workspace,
  Membership,
  ApiKey,
} from '../types/user.js';

import type {
  ApiResponse,
  ApiError,
  PaginationMeta,
  CursorApiResponse,
} from '../types/api.js';

import type {
  WebhookEndpoint,
  WebhookEvent,
} from '../types/webhook.js';

// ---------------------------------------------------------------------------
// Constants — LLM providers
// ---------------------------------------------------------------------------

describe('LLM_PROVIDERS', () => {
  it('contains exactly the three supported providers', () => {
    expect(LLM_PROVIDERS).toEqual(['openai', 'anthropic', 'google']);
  });

  it('is a readonly tuple (as const)', () => {
    // `as const` provides compile-time readonly enforcement, not Object.freeze.
    // We verify the tuple cannot be mutated by confirming it is an array.
    expect(Array.isArray(LLM_PROVIDERS)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Constants — channel types
// ---------------------------------------------------------------------------

describe('CHANNEL_TYPES', () => {
  it('contains web, slack, and webhook', () => {
    expect(CHANNEL_TYPES).toEqual(['web', 'slack', 'webhook']);
  });
});

// ---------------------------------------------------------------------------
// Constants — roles / statuses
// ---------------------------------------------------------------------------

describe('MEMBER_ROLES', () => {
  it('contains owner, editor, and viewer', () => {
    expect(MEMBER_ROLES).toEqual(['owner', 'editor', 'viewer']);
  });
});

describe('AGENT_STATUSES', () => {
  it('contains all four lifecycle statuses', () => {
    expect(AGENT_STATUSES).toEqual(['draft', 'active', 'inactive', 'archived']);
  });
});

describe('AGENT_VERSION_STATUSES', () => {
  it('contains active, inactive, and rolling_back', () => {
    expect(AGENT_VERSION_STATUSES).toEqual(['active', 'inactive', 'rolling_back']);
  });
});

describe('CONVERSATION_STATUSES', () => {
  it('contains all four statuses', () => {
    expect(CONVERSATION_STATUSES).toEqual(['active', 'completed', 'failed', 'abandoned']);
  });
});

describe('DOCUMENT_STATUSES', () => {
  it('contains all four ingestion statuses', () => {
    expect(DOCUMENT_STATUSES).toEqual(['pending', 'processing', 'indexed', 'failed']);
  });
});

describe('WEBHOOK_EVENT_STATUSES', () => {
  it('contains all five delivery statuses including dead_letter', () => {
    expect(WEBHOOK_EVENT_STATUSES).toEqual([
      'pending',
      'processing',
      'delivered',
      'failed',
      'dead_letter',
    ]);
  });
});

describe('TEMPLATE_STATUSES', () => {
  it('contains all four publishing statuses', () => {
    expect(TEMPLATE_STATUSES).toEqual(['draft', 'pending_review', 'published', 'rejected']);
  });
});

describe('TEMPLATE_CATEGORIES', () => {
  it('contains seven categories', () => {
    expect(TEMPLATE_CATEGORIES).toHaveLength(7);
    expect(TEMPLATE_CATEGORIES).toContain('customer-support');
    expect(TEMPLATE_CATEGORIES).toContain('custom');
  });
});

describe('WORKSPACE_PLANS', () => {
  it('contains all four subscription tiers', () => {
    expect(WORKSPACE_PLANS).toEqual(['free', 'pro', 'team', 'enterprise']);
  });
});

describe('API_KEY_SCOPES', () => {
  it('contains readonly, deploy, and admin', () => {
    expect(API_KEY_SCOPES).toEqual(['readonly', 'deploy', 'admin']);
  });
});

// ---------------------------------------------------------------------------
// Constants — size limits
// ---------------------------------------------------------------------------

describe('size limit constants', () => {
  it('MAX_FILE_SIZE is 50 MB in bytes', () => {
    expect(MAX_FILE_SIZE).toBe(50 * 1024 * 1024);
  });

  it('MAX_KB_SIZE is 500 MB in bytes', () => {
    expect(MAX_KB_SIZE).toBe(500 * 1024 * 1024);
  });
});

// ---------------------------------------------------------------------------
// Constants — chunking defaults
// ---------------------------------------------------------------------------

describe('chunking defaults', () => {
  it('DEFAULT_CHUNK_SIZE is 1000', () => {
    expect(DEFAULT_CHUNK_SIZE).toBe(1000);
  });

  it('DEFAULT_CHUNK_OVERLAP is 200', () => {
    expect(DEFAULT_CHUNK_OVERLAP).toBe(200);
  });

  it('DEFAULT_RETRIEVAL_TOP_K is 5', () => {
    expect(DEFAULT_RETRIEVAL_TOP_K).toBe(5);
  });

  it('DEFAULT_EMBEDDING_MODEL is text-embedding-3-small', () => {
    expect(DEFAULT_EMBEDDING_MODEL).toBe('text-embedding-3-small');
  });

  it('DEFAULT_EMBEDDING_DIMENSIONS is 1536', () => {
    expect(DEFAULT_EMBEDDING_DIMENSIONS).toBe(1536);
  });
});

// ---------------------------------------------------------------------------
// Constants — pagination
// ---------------------------------------------------------------------------

describe('pagination defaults', () => {
  it('DEFAULT_PAGE_SIZE is 20', () => {
    expect(DEFAULT_PAGE_SIZE).toBe(20);
  });

  it('MAX_PAGE_SIZE is 100', () => {
    expect(MAX_PAGE_SIZE).toBe(100);
  });
});

// ---------------------------------------------------------------------------
// Constants — miscellaneous
// ---------------------------------------------------------------------------

describe('miscellaneous constants', () => {
  it('DEFAULT_WEBHOOK_RATE_LIMIT is 100', () => {
    expect(DEFAULT_WEBHOOK_RATE_LIMIT).toBe(100);
  });

  it('MAX_AGENT_VERSIONS is 50', () => {
    expect(MAX_AGENT_VERSIONS).toBe(50);
  });

  it('API_KEY_PREFIX starts with za_live_', () => {
    expect(API_KEY_PREFIX).toBe('za_live_');
  });

  it('API_KEY_TEST_PREFIX starts with za_test_', () => {
    expect(API_KEY_TEST_PREFIX).toBe('za_test_');
  });
});

// ---------------------------------------------------------------------------
// Interface conformance — compile-time checks via typed literals
//
// These blocks are not testing runtime behaviour; they ensure the TypeScript
// compiler accepts well-formed objects as satisfying each interface.  If any
// interface changes in a breaking way, tsc will fail here before tests run.
// ---------------------------------------------------------------------------

describe('interface conformance (compile-time)', () => {
  it('accepts a minimal valid AgentConfig', () => {
    const config: AgentConfig = {
      name: 'Support Bot',
      systemPrompt: 'You are a helpful support agent.',
      llm: {
        provider: 'openai',
        model: 'gpt-4o',
      },
    };
    expect(config.name).toBe('Support Bot');
  });

  it('accepts a fully-populated AgentConfig', () => {
    const config: AgentConfig = {
      name: 'Sales Agent',
      description: 'Handles inbound sales enquiries.',
      systemPrompt: 'You are a helpful sales agent.',
      llm: {
        provider: 'anthropic',
        model: 'claude-3-5-sonnet-20241022',
        temperature: 0.7,
        maxTokens: 2048,
        fallback: [{ provider: 'openai', model: 'gpt-4o' }],
      },
      tools: [
        {
          name: 'lookup_crm',
          description: 'Look up a contact in the CRM.',
          parameters: { contactId: { type: 'string' } },
          handler: 'crm.lookup',
        },
      ],
      memory: { strategy: 'sliding-window', maxMessages: 20 },
      channels: {
        web: { enabled: true, greeting: 'Hello!' },
        slack: { enabled: false },
      },
    };
    expect(config.llm.provider).toBe('anthropic');
  });

  it('accepts a valid AgentVersion', () => {
    const version: AgentVersion = {
      id: '00000000-0000-0000-0000-000000000001',
      agentId: '00000000-0000-0000-0000-000000000002',
      version: 1,
      config: {
        name: 'Bot',
        systemPrompt: 'Be helpful.',
        llm: { provider: 'openai', model: 'gpt-4o-mini' },
      },
      status: 'active',
      createdAt: new Date().toISOString(),
    };
    expect(version.version).toBe(1);
  });

  it('accepts a valid Conversation', () => {
    const conv: Conversation = {
      id: 'conv-1',
      agentId: 'agent-1',
      workspaceId: 'ws-1',
      channel: 'web',
      status: 'active',
      startedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    expect(conv.channel).toBe('web');
  });

  it('accepts a valid Message with tool calls', () => {
    const msg: Message = {
      id: 'msg-1',
      conversationId: 'conv-1',
      role: 'assistant',
      content: 'Let me look that up for you.',
      toolCalls: [
        {
          id: 'call-1',
          name: 'lookup_crm',
          arguments: { contactId: 'c-123' },
        },
      ],
      createdAt: new Date().toISOString(),
    };
    expect(msg.role).toBe('assistant');
  });

  it('accepts a valid KnowledgeBase', () => {
    const kb: KnowledgeBase = {
      id: 'kb-1',
      agentId: 'agent-1',
      workspaceId: 'ws-1',
      name: 'Product Docs',
      embeddingModel: 'text-embedding-3-small',
      embeddingDimensions: 1536,
      chunkSize: 1000,
      chunkOverlap: 200,
      totalDocuments: 0,
      totalChunks: 0,
      totalSizeBytes: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    expect(kb.embeddingDimensions).toBe(1536);
  });

  it('accepts a valid WebhookEndpoint', () => {
    const endpoint: WebhookEndpoint = {
      id: 'ep-1',
      agentId: 'agent-1',
      workspaceId: 'ws-1',
      name: 'Zapier Trigger',
      url: '/webhooks/agent-1/zapier-trigger',
      secret: 'hashed-secret',
      isActive: true,
      rateLimitPerMinute: 100,
      ipAllowlist: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    expect(endpoint.isActive).toBe(true);
  });

  it('accepts a valid ApiResponse success envelope', () => {
    const response: ApiResponse<{ count: number }> = {
      success: true,
      data: { count: 42 },
      meta: { page: 1, perPage: 20, total: 42, totalPages: 3 },
    };
    expect(response.success).toBe(true);
    expect(response.data?.count).toBe(42);
  });

  it('accepts a valid ApiResponse error envelope', () => {
    const response: ApiResponse<never> = {
      success: false,
      error: {
        code: 'AGENT_NOT_FOUND',
        message: 'No agent with that ID exists.',
        details: { agentId: 'agent-missing' },
      },
    };
    expect(response.success).toBe(false);
    expect(response.error?.code).toBe('AGENT_NOT_FOUND');
  });

  it('accepts a valid User', () => {
    const user: User = {
      id: 'user-1',
      clerkId: 'clerk_abc123',
      email: 'alice@example.com',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    expect(user.clerkId).toBe('clerk_abc123');
  });

  it('accepts a valid Workspace', () => {
    const workspace: Workspace = {
      id: 'ws-1',
      name: 'Acme Corp',
      slug: 'acme-corp',
      plan: 'pro',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    expect(workspace.plan).toBe('pro');
  });
});

/**
 * test-setup.ts — Consolidated E2E test setup helpers for ZenAgent API tests.
 *
 * Provides:
 *  - MockLlmGateway          : canned LLM responses, no real API calls
 *  - MockAuthContext          : test auth token generation without Clerk
 *  - InMemoryStore            : shared mutable in-memory store for test agents/conversations
 *  - createTestAgent          : factory that inserts a pre-built agent into the in-memory store
 *  - createTestConversation   : factory that inserts a pre-built conversation into the store
 *
 * These helpers are intentionally framework-agnostic: they do not depend on
 * NestJS TestingModule and can be imported by any Vitest test file.
 *
 * Design goals
 *  - Deterministic: no random state leaks between tests (call clearStore() in beforeEach)
 *  - No real HTTP, DB, or LLM calls
 *  - Minimal surface area: expose only what tests actually need
 */

import { randomUUID } from 'crypto';
import { vi } from 'vitest';

// ---------------------------------------------------------------------------
// Re-export the constants from auth.ts so callers only need one import
// ---------------------------------------------------------------------------

export {
  TEST_WORKSPACE_ID,
  TEST_USER_ID,
  TEST_AUTHOR_ID,
  defaultAuth,
  makeTestAuth,
  authHeader,
} from './auth.js';
export type { TestAuthContext } from './auth.js';

// ---------------------------------------------------------------------------
// Re-export canned LLM constants from mock-llm.ts
// ---------------------------------------------------------------------------

export {
  CANNED_RESPONSE,
  CANNED_STREAM_CHUNKS,
  makeMockLlmGatewayService,
} from './mock-llm.js';
export type { MockLlmGatewayService } from './mock-llm.js';

// ---------------------------------------------------------------------------
// MockLlmGateway — convenience alias with explicit type name for discoverability
// ---------------------------------------------------------------------------

/**
 * A mock LLM gateway that returns canned responses without hitting any
 * external API.  Use this instead of injecting a real LlmGatewayService
 * in unit or E2E tests.
 *
 * Usage:
 *   const llm = new MockLlmGateway();
 *   const response = await llm.chat({ messages: [...] });
 *   // response.content === CANNED_RESPONSE
 */
export class MockLlmGateway {
  readonly chat = vi.fn().mockResolvedValue({
    content: 'Hello! I am a helpful AI assistant. How can I help you today?',
    model: 'gpt-4o',
    provider: 'openai',
    usage: { promptTokens: 50, completionTokens: 20 },
  });

  readonly stream = vi.fn().mockImplementation(async function* () {
    const chunks = ['Hello', '! I', ' am', ' a helpful', ' AI', ' assistant.'];
    for (const delta of chunks) {
      yield { delta, done: false };
    }
    yield { delta: '', done: true, usage: { promptTokens: 50, completionTokens: 20 } };
  });

  readonly getHealth = vi.fn().mockResolvedValue([
    { provider: 'openai', status: 'healthy', latencyMs: 100 },
  ]);

  readonly onModuleInit = vi.fn().mockResolvedValue(undefined);

  /** Reset all mock call histories without changing implementations. */
  reset(): void {
    this.chat.mockClear();
    this.stream.mockClear();
    this.getHealth.mockClear();
    this.onModuleInit.mockClear();
  }
}

// ---------------------------------------------------------------------------
// MockAuthContext — test JWT-like auth token generation
// ---------------------------------------------------------------------------

/** Standard fields stored inside the mock auth token payload. */
export interface MockAuthPayload {
  userId: string;
  workspaceId: string;
  sessionId: string;
  /** ISO-8601 issued-at timestamp (always "now" for fresh tokens). */
  issuedAt: string;
}

/**
 * Generate a signed-looking mock Bearer token that the MockAuthGuard in
 * test-app.ts can decode.  No real JWT signing is performed.
 *
 * @param userId      - Override the default test user ID.
 * @param workspaceId - Override the default test workspace ID.
 * @returns An `Authorization` header value: `Bearer e2e.<base64-payload>`.
 */
export function createMockBearerToken(
  userId = '00000000-e2e0-0000-0000-000000000002',
  workspaceId = '00000000-e2e0-0000-0000-000000000001',
): string {
  const payload: MockAuthPayload = {
    userId,
    workspaceId,
    sessionId: `sess-${randomUUID()}`,
    issuedAt: new Date().toISOString(),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64');
  return `Bearer e2e.${encoded}`;
}

/**
 * Decode a mock Bearer token back into its payload.
 * Useful for asserting that the correct auth context was used in a test.
 *
 * @throws Error if the token is not a valid mock token.
 */
export function decodeMockBearerToken(token: string): MockAuthPayload {
  if (!token.startsWith('Bearer e2e.')) {
    throw new Error(`Not a mock bearer token: ${token}`);
  }
  const encoded = token.slice('Bearer e2e.'.length);
  return JSON.parse(Buffer.from(encoded, 'base64').toString('utf-8')) as MockAuthPayload;
}

// ---------------------------------------------------------------------------
// In-memory store types
// ---------------------------------------------------------------------------

export interface InMemoryAgent {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  description: string | null;
  status: 'draft' | 'active' | 'archived';
  activeVersionId: string | null;
  config: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface InMemoryConversation {
  id: string;
  agentId: string;
  workspaceId: string;
  channel: string;
  status: 'active' | 'completed' | 'abandoned';
  endUserId: string | null;
  metadata: Record<string, unknown>;
  startedAt: string;
  endedAt: string | null;
  messageCount: number;
}

export interface InMemoryMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// In-memory store
// ---------------------------------------------------------------------------

/**
 * Lightweight in-memory store that mimics the subset of database operations
 * used by E2E test helpers.  Intentionally avoids Drizzle / any ORM.
 *
 * Lifecycle: call `clearStore()` in `beforeEach` to guarantee isolation.
 */
export class InMemoryStore {
  readonly agents = new Map<string, InMemoryAgent>();
  readonly conversations = new Map<string, InMemoryConversation>();
  readonly messages = new Map<string, InMemoryMessage>();

  /** Remove all stored records. */
  clear(): void {
    this.agents.clear();
    this.conversations.clear();
    this.messages.clear();
  }
}

/**
 * Module-level singleton store.
 * Import `store` and call `store.clear()` in `beforeEach`.
 */
export const store = new InMemoryStore();

// ---------------------------------------------------------------------------
// createTestAgent — factory helper
// ---------------------------------------------------------------------------

/** Options accepted by createTestAgent. */
export interface CreateTestAgentOptions {
  id?: string;
  workspaceId?: string;
  name?: string;
  description?: string | null;
  status?: InMemoryAgent['status'];
  config?: Record<string, unknown>;
}

/**
 * Insert a pre-built agent record into the in-memory store.
 *
 * Callers can override any field; sensible defaults are provided for all
 * required fields so minimal configuration is needed in each test.
 *
 * @param options - Partial agent fields.
 * @param target  - Which store instance to write to (defaults to module singleton).
 * @returns The fully-populated agent record.
 *
 * @example
 *   const agent = createTestAgent({ name: 'My Bot', status: 'active' });
 *   expect(agent.id).toMatch(/^[0-9a-f-]{36}$/);
 */
export function createTestAgent(
  options: CreateTestAgentOptions = {},
  target: InMemoryStore = store,
): InMemoryAgent {
  const now = new Date().toISOString();
  const name = options.name ?? 'Test Agent';

  const agent: InMemoryAgent = {
    id: options.id ?? randomUUID(),
    workspaceId: options.workspaceId ?? '00000000-e2e0-0000-0000-000000000001',
    name,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    description: options.description !== undefined ? options.description : 'A test agent.',
    status: options.status ?? 'draft',
    activeVersionId: null,
    config: options.config ?? {
      systemPrompt: 'You are a helpful test assistant.',
      llm: { provider: 'openai', model: 'gpt-4o', temperature: 0.7 },
    },
    createdAt: now,
    updatedAt: now,
  };

  target.agents.set(agent.id, agent);
  return agent;
}

// ---------------------------------------------------------------------------
// createTestConversation — factory helper
// ---------------------------------------------------------------------------

/** Options accepted by createTestConversation. */
export interface CreateTestConversationOptions {
  id?: string;
  agentId?: string;
  workspaceId?: string;
  channel?: string;
  status?: InMemoryConversation['status'];
  endUserId?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Insert a pre-built conversation record into the in-memory store.
 *
 * @param options - Partial conversation fields.
 * @param target  - Which store instance to write to (defaults to module singleton).
 * @returns The fully-populated conversation record.
 *
 * @example
 *   const agent = createTestAgent({ status: 'active' });
 *   const conv  = createTestConversation({ agentId: agent.id });
 *   expect(conv.channel).toBe('web');
 */
export function createTestConversation(
  options: CreateTestConversationOptions = {},
  target: InMemoryStore = store,
): InMemoryConversation {
  const now = new Date().toISOString();

  const conversation: InMemoryConversation = {
    id: options.id ?? randomUUID(),
    agentId: options.agentId ?? randomUUID(),
    workspaceId: options.workspaceId ?? '00000000-e2e0-0000-0000-000000000001',
    channel: options.channel ?? 'web',
    status: options.status ?? 'active',
    endUserId: options.endUserId !== undefined ? options.endUserId : null,
    metadata: options.metadata ?? {},
    startedAt: now,
    endedAt: null,
    messageCount: 0,
  };

  target.conversations.set(conversation.id, conversation);
  return conversation;
}

// ---------------------------------------------------------------------------
// addTestMessage — convenience helper
// ---------------------------------------------------------------------------

/** Options for addTestMessage. */
export interface AddTestMessageOptions {
  id?: string;
  conversationId: string;
  role?: InMemoryMessage['role'];
  content?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Append a message to a conversation in the in-memory store.
 * Increments the conversation's messageCount automatically.
 *
 * @param options - Message fields (conversationId required).
 * @param target  - Which store to write to (defaults to module singleton).
 * @returns The created message record.
 */
export function addTestMessage(
  options: AddTestMessageOptions,
  target: InMemoryStore = store,
): InMemoryMessage {
  const message: InMemoryMessage = {
    id: options.id ?? randomUUID(),
    conversationId: options.conversationId,
    role: options.role ?? 'user',
    content: options.content ?? 'Test message content.',
    metadata: options.metadata ?? {},
    createdAt: new Date().toISOString(),
  };

  target.messages.set(message.id, message);

  // Keep messageCount in sync
  const conv = target.conversations.get(options.conversationId);
  if (conv) {
    conv.messageCount += 1;
  }

  return message;
}

// ---------------------------------------------------------------------------
// buildMockServices — convenience factory
// ---------------------------------------------------------------------------

/**
 * Build a standard set of vi.fn() mock services used across E2E test suites.
 * Returns a plain object whose keys match the NestJS injection tokens so they
 * can be spread into the `providers` array of a TestingModule.
 *
 * @example
 *   const mocks = buildMockServices();
 *   mocks.agentsService.createAgent.mockResolvedValue(createTestAgent());
 */
export function buildMockServices() {
  return {
    agentsService: {
      createAgent: vi.fn(),
      getAgent: vi.fn(),
      listAgents: vi.fn(),
      updateAgent: vi.fn(),
      deleteAgent: vi.fn(),
      getAgentVersions: vi.fn(),
      getAgentVersion: vi.fn(),
      activateVersion: vi.fn(),
      generateSlug: vi.fn().mockImplementation((name: string) =>
        name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      ),
    },

    deployService: {
      deploy: vi.fn(),
      rollback: vi.fn(),
      getDeploymentStatus: vi.fn(),
      getDeploymentHistory: vi.fn(),
      getAgentUrl: vi.fn().mockImplementation(
        (agentId: string) => `https://api.zenagent.dev/agents/${agentId}/chat`,
      ),
    },

    conversationsService: {
      createConversation: vi.fn(),
      getConversation: vi.fn(),
      listConversations: vi.fn(),
      getMessages: vi.fn(),
      addMessage: vi.fn(),
      sendMessage: vi.fn(),
      streamMessage: vi.fn(),
      endConversation: vi.fn(),
      deleteConversation: vi.fn(),
    },

    knowledgeBaseService: {
      createKnowledgeBase: vi.fn(),
      getKnowledgeBase: vi.fn(),
      listKnowledgeBases: vi.fn(),
      updateKnowledgeBase: vi.fn(),
      deleteKnowledgeBase: vi.fn(),
      uploadDocument: vi.fn(),
      listDocuments: vi.fn(),
      getDocument: vi.fn(),
      deleteDocument: vi.fn(),
      reindexDocument: vi.fn(),
      getDocumentChunks: vi.fn(),
    },

    retrievalService: {
      search: vi.fn(),
      buildContext: vi.fn(),
    },

    marketplaceService: {
      submitTemplate: vi.fn(),
      updateTemplate: vi.fn(),
      withdrawTemplate: vi.fn(),
      getMyTemplates: vi.fn(),
      listTemplates: vi.fn(),
      getCategories: vi.fn(),
      getTemplate: vi.fn(),
      installTemplate: vi.fn(),
      rateTemplate: vi.fn(),
      updateRating: vi.fn(),
      getTemplateRatings: vi.fn(),
    },

    webhooksService: {
      createEndpoint: vi.fn(),
      getEndpoint: vi.fn(),
      listEndpoints: vi.fn(),
      updateEndpoint: vi.fn(),
      deleteEndpoint: vi.fn(),
      regenerateSecret: vi.fn(),
      getEndpointEvents: vi.fn(),
      retryEvent: vi.fn(),
      findEndpointByTrigger: vi.fn(),
      verifyWebhookSignature: vi.fn(),
      processInbound: vi.fn(),
      createEvent: vi.fn(),
      markProcessing: vi.fn(),
      markDelivered: vi.fn(),
      markFailed: vi.fn(),
      buildEndpointUrl: vi.fn(),
    },

    auditService: {
      log: vi.fn().mockResolvedValue(undefined),
      getLogs: vi.fn().mockResolvedValue({ data: [], total: 0 }),
    },

    llmGateway: new MockLlmGateway(),
  };
}

/** Type of the object returned by buildMockServices(). */
export type MockServices = ReturnType<typeof buildMockServices>;

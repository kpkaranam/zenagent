/**
 * Unit tests for ConversationsService.
 *
 * All DB interactions and LLM gateway calls are mocked.
 * Tests cover: conversation CRUD, message management, workspace isolation,
 * agent execution, and streaming.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NotFoundException, BadRequestException } from '@nestjs/common';

// ---------------------------------------------------------------------------
// Mocks — must be declared before any imports that pull in the real modules
// ---------------------------------------------------------------------------

// Mock @zenagent/db
vi.mock('@zenagent/db', () => ({
  createDb: vi.fn(() => ({
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  })),
  conversations: {
    id: 'id',
    agentId: 'agent_id',
    workspaceId: 'workspace_id',
    channel: 'channel',
    channelConversationId: 'channel_conversation_id',
    endUserId: 'end_user_id',
    status: 'status',
    metadata: 'metadata',
    startedAt: 'started_at',
    endedAt: 'ended_at',
    createdAt: 'created_at',
  },
  messages: {
    id: 'id',
    conversationId: 'conversation_id',
    role: 'role',
    content: 'content',
    toolCalls: 'tool_calls',
    toolResults: 'tool_results',
    metadata: 'metadata',
    createdAt: 'created_at',
  },
}));

// Mock drizzle-orm operators
vi.mock('drizzle-orm', () => ({
  eq: vi.fn((_col, val) => ({ op: 'eq', val })),
  and: vi.fn((...args) => ({ op: 'and', args })),
  lt: vi.fn((_col, val) => ({ op: 'lt', val })),
  desc: vi.fn((col) => ({ op: 'desc', col })),
  sql: Object.assign(
    vi.fn((strings: TemplateStringsArray, ...vals: unknown[]) => ({
      op: 'sql',
      raw: strings.join('?'),
      vals,
    })),
    { mapWith: vi.fn() },
  ),
}));

// ---------------------------------------------------------------------------
// Imports after mocks
// ---------------------------------------------------------------------------

import { createDb } from '@zenagent/db';
import { ConversationsService } from '../conversations.service.js';
import type { LlmGatewayService } from '../../llm-gateway/llm-gateway.service.js';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

/** Build a minimal mock LlmGatewayService. */
function makeLlmGatewaySvc(
  overrides: Partial<{
    chat: ReturnType<typeof vi.fn>;
    stream: ReturnType<typeof vi.fn>;
  }> = {},
): LlmGatewayService {
  return {
    chat: overrides.chat ?? vi.fn().mockResolvedValue({ content: 'Hello!', usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 } }),
    stream: overrides.stream ?? vi.fn(),
  } as unknown as LlmGatewayService;
}

const fakeConversation = {
  id: 'conv-1',
  agentId: 'agent-1',
  workspaceId: 'ws-1',
  channel: 'web',
  channelConversationId: null,
  endUserId: null,
  status: 'active',
  metadata: {},
  startedAt: new Date('2026-01-01T00:00:00Z'),
  endedAt: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  messageCount: 0,
};

const fakeMessage = {
  id: 'msg-1',
  conversationId: 'conv-1',
  role: 'user',
  content: 'Hello',
  toolCalls: null,
  toolResults: null,
  metadata: {},
  createdAt: new Date('2026-01-01T00:01:00Z'),
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ConversationsService', () => {
  let service: ConversationsService;
  let llmSvc: LlmGatewayService;
  let db: ReturnType<typeof createDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env['DATABASE_URL'] = 'postgres://test:test@localhost:5432/test';
    llmSvc = makeLlmGatewaySvc();
    service = new ConversationsService(llmSvc);

    const createDbMock = vi.mocked(createDb);
    db = createDbMock.mock.results[createDbMock.mock.results.length - 1]
      ?.value as ReturnType<typeof createDb>;
  });

  // ─── createConversation ──────────────────────────────────────────────────

  describe('createConversation', () => {
    it('inserts a new conversation and returns the row', async () => {
      const chain = {
        values: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([fakeConversation]),
      };
      vi.mocked(db.insert).mockReturnValue(chain as never);

      const result = await service.createConversation('agent-1', 'ws-1', {
        channel: 'web',
        endUserId: 'user-ext-1',
        metadata: { utm_source: 'email' },
      });

      expect(db.insert).toHaveBeenCalled();
      expect(chain.values).toHaveBeenCalledWith(
        expect.objectContaining({ agentId: 'agent-1', workspaceId: 'ws-1', channel: 'web' }),
      );
      expect(result).toEqual(fakeConversation);
    });

    it('throws BadRequestException when channel is missing', async () => {
      await expect(
        service.createConversation('agent-1', 'ws-1', { channel: '' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ─── getConversation ─────────────────────────────────────────────────────

  describe('getConversation', () => {
    it('returns conversation with message count when found', async () => {
      const chain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([fakeConversation]),
      };
      vi.mocked(db.select).mockReturnValue(chain as never);

      const result = await service.getConversation('conv-1', 'ws-1');

      expect(result).toEqual(fakeConversation);
    });

    it('throws NotFoundException when conversation is not found', async () => {
      const chain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.select).mockReturnValue(chain as never);

      await expect(service.getConversation('nonexistent', 'ws-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('enforces workspace isolation (not found for wrong workspace)', async () => {
      const chain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.select).mockReturnValue(chain as never);

      await expect(service.getConversation('conv-1', 'ws-other')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ─── listConversations ───────────────────────────────────────────────────

  describe('listConversations', () => {
    function mockListQuery(rows: typeof fakeConversation[], total = rows.length) {
      const countChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([{ total }]),
      };
      const dataChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        offset: vi.fn().mockResolvedValue(rows),
      };
      vi.mocked(db.select)
        .mockReturnValueOnce(countChain as never)
        .mockReturnValueOnce(dataChain as never);
    }

    it('returns paginated conversations for workspace', async () => {
      mockListQuery([fakeConversation], 1);

      const result = await service.listConversations('ws-1');

      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.perPage).toBe(20);
    });

    it('filters by agentId', async () => {
      mockListQuery([fakeConversation], 1);

      const result = await service.listConversations('ws-1', { agentId: 'agent-1' });

      expect(result.data).toHaveLength(1);
    });

    it('filters by channel', async () => {
      mockListQuery([fakeConversation], 1);

      const result = await service.listConversations('ws-1', { channel: 'web' });

      expect(result.data).toHaveLength(1);
    });

    it('filters by status', async () => {
      mockListQuery([fakeConversation], 1);

      const result = await service.listConversations('ws-1', { status: 'active' });

      expect(result.data).toHaveLength(1);
    });

    it('applies date range filters', async () => {
      mockListQuery([fakeConversation], 1);

      const result = await service.listConversations('ws-1', {
        startDate: '2026-01-01T00:00:00Z',
        endDate: '2026-12-31T23:59:59Z',
      });

      expect(result.data).toHaveLength(1);
    });

    it('calculates correct offset for page 2', async () => {
      const dataChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        offset: vi.fn().mockResolvedValue([]),
      };
      const countChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([{ total: 25 }]),
      };
      vi.mocked(db.select)
        .mockReturnValueOnce(countChain as never)
        .mockReturnValueOnce(dataChain as never);

      await service.listConversations('ws-1', { page: 2, perPage: 10 });

      // offset = (2 - 1) * 10 = 10
      expect(dataChain.offset).toHaveBeenCalledWith(10);
    });

    it('returns empty data and total=0 when no conversations exist', async () => {
      const countChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockResolvedValue([{ total: 0 }]),
      };
      const dataChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        offset: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.select)
        .mockReturnValueOnce(countChain as never)
        .mockReturnValueOnce(dataChain as never);

      const result = await service.listConversations('ws-1');

      expect(result.data).toHaveLength(0);
      expect(result.total).toBe(0);
    });
  });

  // ─── addMessage ──────────────────────────────────────────────────────────

  describe('addMessage', () => {
    it('inserts a message and returns the row', async () => {
      const chain = {
        values: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([fakeMessage]),
      };
      vi.mocked(db.insert).mockReturnValue(chain as never);

      const result = await service.addMessage('conv-1', {
        role: 'user',
        content: 'Hello',
      });

      expect(db.insert).toHaveBeenCalled();
      expect(chain.values).toHaveBeenCalledWith(
        expect.objectContaining({ conversationId: 'conv-1', role: 'user', content: 'Hello' }),
      );
      expect(result).toEqual(fakeMessage);
    });

    it('persists toolCalls and toolResults when provided', async () => {
      const msgWithTools = {
        ...fakeMessage,
        role: 'assistant',
        toolCalls: [{ id: 'tc-1', name: 'search', arguments: { q: 'test' } }],
        toolResults: [{ toolCallId: 'tc-1', content: 'result' }],
      };
      const chain = {
        values: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([msgWithTools]),
      };
      vi.mocked(db.insert).mockReturnValue(chain as never);

      const result = await service.addMessage('conv-1', {
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 'tc-1', name: 'search', arguments: { q: 'test' } }],
        toolResults: [{ toolCallId: 'tc-1', content: 'result' }],
      });

      expect(chain.values).toHaveBeenCalledWith(
        expect.objectContaining({
          toolCalls: expect.arrayContaining([expect.objectContaining({ id: 'tc-1' })]),
        }),
      );
      expect(result.toolCalls).toBeDefined();
    });
  });

  // ─── getMessages ─────────────────────────────────────────────────────────

  describe('getMessages', () => {
    function mockOwnershipCheck() {
      const chain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([fakeConversation]),
      };
      vi.mocked(db.select).mockReturnValueOnce(chain as never);
    }

    it('returns messages in ascending order', async () => {
      mockOwnershipCheck();
      const olderMsg = { ...fakeMessage, id: 'msg-0', createdAt: new Date('2026-01-01T00:00:00Z') };
      const newerMsg = { ...fakeMessage, id: 'msg-1', createdAt: new Date('2026-01-01T00:01:00Z') };
      const msgChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([newerMsg, olderMsg]), // desc from DB
      };
      vi.mocked(db.select).mockReturnValueOnce(msgChain as never);

      const result = await service.getMessages('conv-1', 'ws-1');

      // Should be reversed to asc order
      expect(result[0].id).toBe('msg-0');
      expect(result[1].id).toBe('msg-1');
    });

    it('applies cursor pagination with before parameter', async () => {
      mockOwnershipCheck();
      const msgChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([fakeMessage]),
      };
      vi.mocked(db.select).mockReturnValueOnce(msgChain as never);

      await service.getMessages('conv-1', 'ws-1', {
        before: '2026-01-01T01:00:00Z',
        limit: 25,
      });

      expect(msgChain.limit).toHaveBeenCalledWith(25);
    });

    it('throws NotFoundException when conversation not in workspace', async () => {
      const chain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.select).mockReturnValue(chain as never);

      await expect(service.getMessages('conv-1', 'ws-other')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ─── endConversation ─────────────────────────────────────────────────────

  describe('endConversation', () => {
    it('sets endedAt and updates status', async () => {
      const ownerChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([fakeConversation]),
      };
      vi.mocked(db.select).mockReturnValueOnce(ownerChain as never);

      const updatedConv = { ...fakeConversation, status: 'completed', endedAt: new Date() };
      const updateChain = {
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([updatedConv]),
      };
      vi.mocked(db.update).mockReturnValue(updateChain as never);

      const result = await service.endConversation('conv-1', 'ws-1', 'completed');

      expect(updateChain.set).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'completed', endedAt: expect.any(Date) }),
      );
      expect(result.status).toBe('completed');
      expect(result.endedAt).toBeDefined();
    });

    it('throws NotFoundException when conversation not found', async () => {
      const chain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.select).mockReturnValue(chain as never);

      await expect(
        service.endConversation('nonexistent', 'ws-1', 'completed'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── deleteConversation ──────────────────────────────────────────────────

  describe('deleteConversation', () => {
    it('hard-deletes conversation and messages via cascade', async () => {
      const ownerChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([fakeConversation]),
      };
      vi.mocked(db.select).mockReturnValueOnce(ownerChain as never);

      const deleteChain = {
        where: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.delete).mockReturnValue(deleteChain as never);

      await service.deleteConversation('conv-1', 'ws-1');

      expect(db.delete).toHaveBeenCalled();
      expect(deleteChain.where).toHaveBeenCalled();
    });

    it('throws NotFoundException for conversation in another workspace', async () => {
      const chain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.select).mockReturnValue(chain as never);

      await expect(
        service.deleteConversation('conv-1', 'ws-other'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── sendMessage ─────────────────────────────────────────────────────────

  describe('sendMessage', () => {
    function mockSendMessageDeps(
      llmResponse = { content: 'Hello!', usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 } },
    ) {
      // 1) getConversation check
      const ownerChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([fakeConversation]),
      };
      // 2) history fetch
      const historyChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockResolvedValue([fakeMessage]),
      };
      vi.mocked(db.select)
        .mockReturnValueOnce(ownerChain as never)
        .mockReturnValueOnce(historyChain as never);

      // insert user message
      const insertUserChain = {
        values: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([fakeMessage]),
      };
      // insert assistant message
      const assistantMsg = {
        ...fakeMessage,
        id: 'msg-assistant',
        role: 'assistant',
        content: llmResponse.content,
      };
      const insertAssistantChain = {
        values: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([assistantMsg]),
      };
      vi.mocked(db.insert)
        .mockReturnValueOnce(insertUserChain as never)
        .mockReturnValueOnce(insertAssistantChain as never);

      vi.mocked(llmSvc.chat).mockResolvedValue(llmResponse as never);

      return assistantMsg;
    }

    it('saves user message, calls LLM, saves assistant message', async () => {
      const expectedAssistant = mockSendMessageDeps();

      const result = await service.sendMessage('conv-1', 'ws-1', 'Hello there');

      expect(llmSvc.chat).toHaveBeenCalledWith(
        'ws-1',
        expect.objectContaining({ messages: expect.any(Array) }),
      );
      expect(db.insert).toHaveBeenCalledTimes(2);
      expect(result.id).toBe(expectedAssistant.id);
      expect(result.role).toBe('assistant');
    });

    it('returns fallback message when LLM throws', async () => {
      // getConversation
      const ownerChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([fakeConversation]),
      };
      const historyChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.select)
        .mockReturnValueOnce(ownerChain as never)
        .mockReturnValueOnce(historyChain as never);

      const insertUserChain = {
        values: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([fakeMessage]),
      };
      const fallbackMsg = {
        ...fakeMessage,
        role: 'assistant',
        content: 'I was unable to process your message at this time.',
      };
      const insertAssistantChain = {
        values: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([fallbackMsg]),
      };
      vi.mocked(db.insert)
        .mockReturnValueOnce(insertUserChain as never)
        .mockReturnValueOnce(insertAssistantChain as never);

      vi.mocked(llmSvc.chat).mockRejectedValue(new Error('Provider unavailable'));

      const result = await service.sendMessage('conv-1', 'ws-1', 'Hello');

      expect(result.role).toBe('assistant');
    });
  });

  // ─── streamMessage ───────────────────────────────────────────────────────

  describe('streamMessage', () => {
    it('yields chunks from LLM gateway and persists final message', async () => {
      // getConversation
      const ownerChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([fakeConversation]),
      };
      const historyChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.select)
        .mockReturnValueOnce(ownerChain as never)
        .mockReturnValueOnce(historyChain as never);

      const insertUserChain = {
        values: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([fakeMessage]),
      };
      const insertAssistantChain = {
        values: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([{ ...fakeMessage, role: 'assistant', content: 'Hi there' }]),
      };
      vi.mocked(db.insert)
        .mockReturnValueOnce(insertUserChain as never)
        .mockReturnValueOnce(insertAssistantChain as never);

      // Mock streaming generator
      async function* fakeStream() {
        yield { delta: 'Hi', done: false };
        yield { delta: ' there', done: false };
        yield { delta: '', done: true, usage: { promptTokens: 5, completionTokens: 3, totalTokens: 8 } };
      }
      vi.mocked(llmSvc.stream).mockReturnValue(fakeStream() as never);

      const chunks: unknown[] = [];
      for await (const chunk of service.streamMessage('conv-1', 'ws-1', 'Hello')) {
        chunks.push(chunk);
      }

      // Should have yielded 3 chunks (including done)
      expect(chunks).toHaveLength(3);
      expect(chunks[0]).toEqual({ delta: 'Hi', done: false });
      // Assistant message should have been persisted
      expect(db.insert).toHaveBeenCalledTimes(2);
    });

    it('yields error chunk and persists message on stream failure', async () => {
      const ownerChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([fakeConversation]),
      };
      const historyChain = {
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockResolvedValue([]),
      };
      vi.mocked(db.select)
        .mockReturnValueOnce(ownerChain as never)
        .mockReturnValueOnce(historyChain as never);

      const insertUserChain = {
        values: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([fakeMessage]),
      };
      const insertAssistantChain = {
        values: vi.fn().mockReturnThis(),
        returning: vi.fn().mockResolvedValue([{ ...fakeMessage, role: 'assistant' }]),
      };
      vi.mocked(db.insert)
        .mockReturnValueOnce(insertUserChain as never)
        .mockReturnValueOnce(insertAssistantChain as never);

      // Throw during stream
      async function* failingStream() {
        throw new Error('Stream error');
        yield { delta: '', done: true }; // unreachable
      }
      vi.mocked(llmSvc.stream).mockReturnValue(failingStream() as never);

      const chunks: unknown[] = [];
      for await (const chunk of service.streamMessage('conv-1', 'ws-1', 'Hello')) {
        chunks.push(chunk);
      }

      expect(chunks).toHaveLength(1);
      expect((chunks[0] as { done: boolean }).done).toBe(true);
      // Still persists the fallback message
      expect(db.insert).toHaveBeenCalledTimes(2);
    });
  });
});

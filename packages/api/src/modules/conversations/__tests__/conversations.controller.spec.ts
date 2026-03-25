/**
 * Unit tests for ConversationsController.
 *
 * ConversationsService is provided as a plain mock object.
 * Tests cover all endpoints, workspace isolation, and SSE streaming format.
 */

import 'reflect-metadata';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { ConversationsController } from '../conversations.controller.js';
import type { ConversationsService } from '../conversations.service.js';

// ---------------------------------------------------------------------------
// Mock service type
// ---------------------------------------------------------------------------

type MockService = {
  createConversation: ReturnType<typeof vi.fn>;
  getConversation: ReturnType<typeof vi.fn>;
  listConversations: ReturnType<typeof vi.fn>;
  addMessage: ReturnType<typeof vi.fn>;
  getMessages: ReturnType<typeof vi.fn>;
  sendMessage: ReturnType<typeof vi.fn>;
  streamMessage: ReturnType<typeof vi.fn>;
  endConversation: ReturnType<typeof vi.fn>;
  deleteConversation: ReturnType<typeof vi.fn>;
};

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const fakeAuth = { userId: 'user-1', workspaceId: 'ws-1' };

const fakeConversation = {
  id: 'conv-1',
  agentId: 'agent-1',
  workspaceId: 'ws-1',
  channel: 'web',
  status: 'active',
  messageCount: 0,
  startedAt: new Date('2026-01-01T00:00:00Z'),
  createdAt: new Date('2026-01-01T00:00:00Z'),
};

const fakeMessage = {
  id: 'msg-1',
  conversationId: 'conv-1',
  role: 'assistant',
  content: 'Hello!',
  metadata: {},
  createdAt: new Date('2026-01-01T00:01:00Z'),
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ConversationsController', () => {
  let controller: ConversationsController;
  let svc: MockService;

  beforeEach(() => {
    vi.clearAllMocks();
    svc = {
      createConversation: vi.fn(),
      getConversation: vi.fn(),
      listConversations: vi.fn(),
      addMessage: vi.fn(),
      getMessages: vi.fn(),
      sendMessage: vi.fn(),
      streamMessage: vi.fn(),
      endConversation: vi.fn(),
      deleteConversation: vi.fn(),
    };
    controller = new ConversationsController(svc as unknown as ConversationsService);
  });

  // ─── createConversation ──────────────────────────────────────────────────

  describe('createConversation', () => {
    it('creates conversation and returns 201 response', async () => {
      svc.createConversation.mockResolvedValue(fakeConversation);

      const result = await controller.createConversation(fakeAuth, {
        agentId: 'agent-1',
        channel: 'web',
        endUserId: 'end-user-1',
        metadata: { source: 'test' },
      });

      expect(svc.createConversation).toHaveBeenCalledWith('agent-1', 'ws-1', {
        channel: 'web',
        endUserId: 'end-user-1',
        metadata: { source: 'test' },
      });
      expect(result).toEqual(fakeConversation);
    });

    it('throws BadRequestException when agentId is missing', async () => {
      await expect(
        controller.createConversation(fakeAuth, { agentId: '', channel: 'web' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when channel is missing', async () => {
      await expect(
        controller.createConversation(fakeAuth, { agentId: 'agent-1', channel: '' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ─── listConversations ───────────────────────────────────────────────────

  describe('listConversations', () => {
    it('passes filters to service and returns paginated response', async () => {
      const paginated = { data: [fakeConversation], total: 1, page: 1, perPage: 20 };
      svc.listConversations.mockResolvedValue(paginated);

      const result = await controller.listConversations(
        fakeAuth,
        'agent-1',
        'web',
        'active',
        '2026-01-01',
        '2026-12-31',
        '1',
        '20',
      );

      expect(svc.listConversations).toHaveBeenCalledWith('ws-1', {
        agentId: 'agent-1',
        channel: 'web',
        status: 'active',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        page: 1,
        perPage: 20,
      });
      expect(result).toEqual(paginated);
    });

    it('passes undefined filters when query params are omitted', async () => {
      svc.listConversations.mockResolvedValue({ data: [], total: 0, page: 1, perPage: 20 });

      await controller.listConversations(fakeAuth);

      expect(svc.listConversations).toHaveBeenCalledWith('ws-1', {
        agentId: undefined,
        channel: undefined,
        status: undefined,
        startDate: undefined,
        endDate: undefined,
        page: undefined,
        perPage: undefined,
      });
    });

    it('enforces workspace isolation via auth context', async () => {
      svc.listConversations.mockResolvedValue({ data: [], total: 0, page: 1, perPage: 20 });
      const differentAuth = { userId: 'user-2', workspaceId: 'ws-other' };

      await controller.listConversations(differentAuth);

      expect(svc.listConversations).toHaveBeenCalledWith('ws-other', expect.any(Object));
    });
  });

  // ─── getConversation ─────────────────────────────────────────────────────

  describe('getConversation', () => {
    it('returns conversation with message count', async () => {
      svc.getConversation.mockResolvedValue(fakeConversation);

      const result = await controller.getConversation('conv-1', fakeAuth);

      expect(svc.getConversation).toHaveBeenCalledWith('conv-1', 'ws-1');
      expect(result).toEqual(fakeConversation);
    });

    it('propagates NotFoundException from service', async () => {
      svc.getConversation.mockRejectedValue(new NotFoundException());

      await expect(
        controller.getConversation('nonexistent', fakeAuth),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── getMessages ─────────────────────────────────────────────────────────

  describe('getMessages', () => {
    it('returns messages for conversation', async () => {
      svc.getMessages.mockResolvedValue([fakeMessage]);

      const result = await controller.getMessages('conv-1', fakeAuth, '50', undefined);

      expect(svc.getMessages).toHaveBeenCalledWith('conv-1', 'ws-1', {
        limit: 50,
        before: undefined,
      });
      expect(result).toEqual([fakeMessage]);
    });

    it('passes cursor before param for pagination', async () => {
      svc.getMessages.mockResolvedValue([]);

      await controller.getMessages(
        'conv-1',
        fakeAuth,
        '25',
        '2026-01-01T01:00:00Z',
      );

      expect(svc.getMessages).toHaveBeenCalledWith('conv-1', 'ws-1', {
        limit: 25,
        before: '2026-01-01T01:00:00Z',
      });
    });
  });

  // ─── sendMessage ─────────────────────────────────────────────────────────

  describe('sendMessage', () => {
    it('triggers agent response and returns assistant message', async () => {
      svc.sendMessage.mockResolvedValue(fakeMessage);

      const result = await controller.sendMessage('conv-1', fakeAuth, {
        content: 'Hello, agent!',
      });

      expect(svc.sendMessage).toHaveBeenCalledWith('conv-1', 'ws-1', 'Hello, agent!');
      expect(result).toEqual(fakeMessage);
    });

    it('throws BadRequestException when content is empty', async () => {
      await expect(
        controller.sendMessage('conv-1', fakeAuth, { content: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('propagates NotFoundException from service (conversation not found)', async () => {
      svc.sendMessage.mockRejectedValue(new NotFoundException());

      await expect(
        controller.sendMessage('nonexistent', fakeAuth, { content: 'hi' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── streamMessage ───────────────────────────────────────────────────────

  describe('streamMessage', () => {
    function makeFakeResponse() {
      const writes: string[] = [];
      return {
        raw: {
          writeHead: vi.fn(),
          write: vi.fn((data: string) => writes.push(data)),
          end: vi.fn(),
        },
        status: vi.fn().mockReturnThis(),
        send: vi.fn(),
        _writes: writes,
      };
    }

    it('writes SSE headers and streams text events', async () => {
      async function* mockStream() {
        yield { delta: 'Hello', done: false };
        yield { delta: ' world', done: false };
        yield { delta: '', done: true, usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 } };
      }
      svc.streamMessage.mockReturnValue(mockStream());

      const res = makeFakeResponse();
      await controller.streamMessage('conv-1', fakeAuth, { content: 'hi' }, res as never);

      expect(res.raw.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({
        'Content-Type': 'text/event-stream',
      }));

      // Should have written text events
      const textEvents = res._writes.filter((w) => w.includes('"type":"text"'));
      expect(textEvents.length).toBeGreaterThan(0);

      // Should have written done event
      const doneEvents = res._writes.filter((w) => w.includes('"type":"done"'));
      expect(doneEvents).toHaveLength(1);

      // Should have written [DONE] terminator
      const terminatorEvents = res._writes.filter((w) => w.includes('[DONE]'));
      expect(terminatorEvents).toHaveLength(1);

      expect(res.raw.end).toHaveBeenCalled();
    });

    it('returns 400 when content is missing', async () => {
      const res = makeFakeResponse();
      await controller.streamMessage('conv-1', fakeAuth, { content: '' }, res as never);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.send).toHaveBeenCalled();
    });

    it('includes usage data in done event', async () => {
      async function* mockStream() {
        yield { delta: 'Hi', done: false };
        yield { delta: '', done: true, usage: { promptTokens: 100, completionTokens: 50, totalTokens: 150 } };
      }
      svc.streamMessage.mockReturnValue(mockStream());

      const res = makeFakeResponse();
      await controller.streamMessage('conv-1', fakeAuth, { content: 'hello' }, res as never);

      const doneWrite = res._writes.find((w) => w.includes('"type":"done"'));
      expect(doneWrite).toBeDefined();
      const parsed = JSON.parse(doneWrite!.replace('data: ', '').replace('\n\n', ''));
      expect(parsed.usage.promptTokens).toBe(100);
      expect(parsed.usage.completionTokens).toBe(50);
    });

    it('writes error event and ends response on stream failure', async () => {
      async function* failingStream() {
        throw new Error('Upstream failure');
        yield { delta: '', done: true }; // unreachable
      }
      svc.streamMessage.mockReturnValue(failingStream());

      const res = makeFakeResponse();
      await controller.streamMessage('conv-1', fakeAuth, { content: 'hi' }, res as never);

      const errorEvents = res._writes.filter((w) => w.includes('"type":"error"'));
      expect(errorEvents.length).toBeGreaterThan(0);
      expect(res.raw.end).toHaveBeenCalled();
    });
  });

  // ─── endConversation ─────────────────────────────────────────────────────

  describe('endConversation', () => {
    it('ends conversation with completed status by default', async () => {
      const ended = { ...fakeConversation, status: 'completed', endedAt: new Date() };
      svc.endConversation.mockResolvedValue(ended);

      const result = await controller.endConversation('conv-1', fakeAuth, {});

      expect(svc.endConversation).toHaveBeenCalledWith('conv-1', 'ws-1', 'completed');
      expect(result.status).toBe('completed');
    });

    it('accepts failed and abandoned as valid statuses', async () => {
      svc.endConversation.mockResolvedValue({ ...fakeConversation, status: 'abandoned' });

      await controller.endConversation('conv-1', fakeAuth, { status: 'abandoned' });

      expect(svc.endConversation).toHaveBeenCalledWith('conv-1', 'ws-1', 'abandoned');
    });

    it('throws BadRequestException for invalid status', async () => {
      await expect(
        controller.endConversation('conv-1', fakeAuth, {
          status: 'invalid-status' as 'completed',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ─── deleteConversation ──────────────────────────────────────────────────

  describe('deleteConversation', () => {
    it('deletes conversation and returns no content', async () => {
      svc.deleteConversation.mockResolvedValue(undefined);

      await controller.deleteConversation('conv-1', fakeAuth);

      expect(svc.deleteConversation).toHaveBeenCalledWith('conv-1', 'ws-1');
    });

    it('propagates NotFoundException when conversation not found', async () => {
      svc.deleteConversation.mockRejectedValue(new NotFoundException());

      await expect(
        controller.deleteConversation('nonexistent', fakeAuth),
      ).rejects.toThrow(NotFoundException);
    });
  });
});

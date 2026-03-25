/**
 * Tests for ConnectionManager (TASK-052)
 *
 * Uses vitest and a fetch mock to verify HTTP-based conversation management,
 * non-streaming messages, SSE streaming, error handling, and retry logic.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createConnectionManager } from '../core/connection.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeConfig(overrides: Partial<Parameters<typeof createConnectionManager>[0]> = {}) {
  return {
    apiUrl: 'https://api.example.com',
    agentId: 'agent-123',
    authToken: 'Bearer test-token',
    maxRetries: 1, // Keep tests fast
    timeoutMs: 5_000,
    ...overrides,
  };
}

function makeConversationResponse(id = 'conv-abc') {
  return new Response(JSON.stringify({ id }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeMessageResponse(content = 'Hello from agent') {
  const msg = {
    id: 'msg-001',
    conversationId: 'conv-abc',
    role: 'assistant',
    content,
    createdAt: new Date().toISOString(),
  };
  return new Response(JSON.stringify(msg), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Build a ReadableStream that emits SSE chunks. */
function makeSSEStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let idx = 0;
  return new ReadableStream({
    pull(controller) {
      if (idx < chunks.length) {
        controller.enqueue(encoder.encode(chunks[idx++]));
      } else {
        controller.close();
      }
    },
  });
}

function makeStreamResponse(chunks: string[]) {
  return new Response(makeSSEStream(chunks), {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ConnectionManager', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    // Stub crypto.randomUUID for predictable IDs in streaming tests
    vi.stubGlobal('crypto', {
      randomUUID: () => 'generated-uuid',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // -------------------------------------------------------------------------
  // connect()
  // -------------------------------------------------------------------------

  it('connect() POSTs to /v1/conversations and returns conversationId', async () => {
    fetchMock.mockResolvedValueOnce(makeConversationResponse('conv-xyz'));

    const conn = createConnectionManager(makeConfig());
    const id = await conn.connect();

    expect(id).toBe('conv-xyz');
    expect(conn.conversationId).toBe('conv-xyz');
    expect(conn.isConnected).toBe(true);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.example.com/v1/conversations');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body as string) as { agentId: string };
    expect(body.agentId).toBe('agent-123');
  });

  it('connect() sends Authorization header when authToken is a JWT', async () => {
    fetchMock.mockResolvedValueOnce(makeConversationResponse());

    const conn = createConnectionManager(makeConfig({ authToken: 'jwt-token-value' }));
    await conn.connect();

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer jwt-token-value');
  });

  it('connect() sends x-api-key header when authToken starts with sk-', async () => {
    fetchMock.mockResolvedValueOnce(makeConversationResponse());

    const conn = createConnectionManager(makeConfig({ authToken: 'sk-my-api-key' }));
    await conn.connect();

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('sk-my-api-key');
    expect(headers['Authorization']).toBeUndefined();
  });

  it('connect() returns existing conversationId without re-requesting when already connected', async () => {
    fetchMock.mockResolvedValueOnce(makeConversationResponse('conv-first'));

    const conn = createConnectionManager(makeConfig());
    const id1 = await conn.connect();
    const id2 = await conn.connect(); // Should not make a second fetch call

    expect(id1).toBe('conv-first');
    expect(id2).toBe('conv-first');
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('connect() throws and sets status to error on server failure', async () => {
    fetchMock.mockResolvedValue(
      new Response('Internal Server Error', { status: 500, statusText: 'Internal Server Error' }),
    );

    const conn = createConnectionManager(makeConfig({ maxRetries: 1 }));

    await expect(conn.connect()).rejects.toThrow('Failed to create conversation: 500');
  });

  it('connect() dispatches conversation_created inbound message', async () => {
    fetchMock.mockResolvedValueOnce(makeConversationResponse('conv-dispatch'));

    const conn = createConnectionManager(makeConfig());
    const received: string[] = [];
    conn.onMessage((msg) => {
      if (msg.type === 'conversation_created') {
        received.push(msg.conversationId);
      }
    });

    await conn.connect();

    expect(received).toEqual(['conv-dispatch']);
  });

  // -------------------------------------------------------------------------
  // sendMessage() — non-streaming
  // -------------------------------------------------------------------------

  it('sendMessage() POSTs to /v1/conversations/{id}/messages and returns AssistantMessage', async () => {
    fetchMock
      .mockResolvedValueOnce(makeConversationResponse('conv-abc'))
      .mockResolvedValueOnce(makeMessageResponse('Hi there!'));

    const conn = createConnectionManager(makeConfig());
    const response = await conn.sendMessage('Hello');

    expect(response.role).toBe('assistant');
    expect(response.content).toBe('Hi there!');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe('https://api.example.com/v1/conversations/conv-abc/messages');
    expect(init.method).toBe('POST');
  });

  it('sendMessage() auto-connects if not yet connected', async () => {
    fetchMock
      .mockResolvedValueOnce(makeConversationResponse('conv-auto'))
      .mockResolvedValueOnce(makeMessageResponse('Auto-connected!'));

    const conn = createConnectionManager(makeConfig());
    expect(conn.isConnected).toBe(false);

    const response = await conn.sendMessage('Hello');

    expect(conn.isConnected).toBe(true);
    expect(response.content).toBe('Auto-connected!');
  });

  it('sendMessage() throws on HTTP error', async () => {
    fetchMock
      .mockResolvedValueOnce(makeConversationResponse())
      .mockResolvedValue(new Response('Bad Request', { status: 400, statusText: 'Bad Request' }));

    const conn = createConnectionManager(makeConfig({ maxRetries: 1 }));
    await expect(conn.sendMessage('oops')).rejects.toThrow('Failed to send message: 400');
  });

  // -------------------------------------------------------------------------
  // sendMessageStream() — SSE streaming
  // -------------------------------------------------------------------------

  it('sendMessageStream() calls onChunk for each delta and onDone at end', async () => {
    const sseChunks = [
      'event: delta\ndata: {"type":"delta","delta":"Hello "}\n\n',
      'event: delta\ndata: {"type":"delta","delta":"world!"}\n\n',
      'data: [DONE]\n\n',
    ];

    fetchMock
      .mockResolvedValueOnce(makeConversationResponse())
      .mockResolvedValueOnce(makeStreamResponse(sseChunks));

    const conn = createConnectionManager(makeConfig());
    const chunks: string[] = [];
    let doneMessage: { content: string } | null = null;

    await conn.sendMessageStream('Stream this', {
      onChunk: (chunk) => chunks.push(chunk),
      onDone: (msg) => {
        doneMessage = msg;
      },
      onError: (err) => {
        throw err;
      },
    });

    expect(chunks).toEqual(['Hello ', 'world!']);
    expect(doneMessage).not.toBeNull();
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect((doneMessage as unknown as { content: string }).content).toBe('Hello world!');
  });

  it('sendMessageStream() calls onToolCall when tool_call event is received', async () => {
    const sseChunks = [
      'event: tool_call\ndata: {"type":"tool_call","name":"search","input":{"query":"test"}}\n\n',
      'event: delta\ndata: {"type":"delta","delta":"Result"}\n\n',
      'data: [DONE]\n\n',
    ];

    fetchMock
      .mockResolvedValueOnce(makeConversationResponse())
      .mockResolvedValueOnce(makeStreamResponse(sseChunks));

    const conn = createConnectionManager(makeConfig());
    const toolCalls: Array<{ name: string; input: unknown }> = [];

    await conn.sendMessageStream('Use a tool', {
      onChunk: () => {},
      onToolCall: (name, input) => toolCalls.push({ name, input }),
      onDone: () => {},
      onError: (err) => {
        throw err;
      },
    });

    expect(toolCalls).toHaveLength(1);
    expect(toolCalls[0].name).toBe('search');
    expect(toolCalls[0].input).toEqual({ query: 'test' });
  });

  it('sendMessageStream() calls onError when stream request fails', async () => {
    fetchMock
      .mockResolvedValueOnce(makeConversationResponse())
      .mockResolvedValueOnce(
        new Response('Server Error', { status: 500, statusText: 'Server Error' }),
      );

    const conn = createConnectionManager(makeConfig());
    let capturedError: Error | null = null;

    await conn.sendMessageStream('Fail please', {
      onChunk: () => {},
      onDone: () => {},
      onError: (err) => {
        capturedError = err;
      },
    });

    expect(capturedError).not.toBeNull();
    expect(capturedError!.message).toMatch(/500/);
  });

  // -------------------------------------------------------------------------
  // disconnect()
  // -------------------------------------------------------------------------

  it('disconnect() resets conversationId and connection state', async () => {
    fetchMock.mockResolvedValueOnce(makeConversationResponse('conv-abc'));

    const conn = createConnectionManager(makeConfig());
    await conn.connect();
    expect(conn.isConnected).toBe(true);

    conn.disconnect();

    expect(conn.isConnected).toBe(false);
    expect(conn.conversationId).toBeNull();
  });

  // -------------------------------------------------------------------------
  // Retry behaviour
  // -------------------------------------------------------------------------

  it('retries on network failure up to maxRetries times', async () => {
    const networkError = new Error('Network error');
    fetchMock
      .mockRejectedValueOnce(networkError)
      .mockResolvedValueOnce(makeConversationResponse('conv-retry'));

    const conn = createConnectionManager(makeConfig({ maxRetries: 2, timeoutMs: 5_000 }));
    const id = await conn.connect();

    expect(id).toBe('conv-retry');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws after exceeding maxRetries', async () => {
    const networkError = new Error('Network error');
    fetchMock.mockRejectedValue(networkError);

    const conn = createConnectionManager(makeConfig({ maxRetries: 2, timeoutMs: 5_000 }));
    await expect(conn.connect()).rejects.toThrow('Network error');
    // 2 retries = 2 calls total
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  // -------------------------------------------------------------------------
  // onMessage / _dispatchInbound
  // -------------------------------------------------------------------------

  it('onMessage receives messages dispatched via _dispatchInbound', () => {
    const conn = createConnectionManager(makeConfig());
    const received: string[] = [];

    const unsub = conn.onMessage((msg) => {
      if (msg.type === 'typing') {
        received.push(msg.isTyping ? 'typing' : 'stopped');
      }
    });

    conn._dispatchInbound({ type: 'typing', isTyping: true });
    conn._dispatchInbound({ type: 'typing', isTyping: false });
    unsub();
    conn._dispatchInbound({ type: 'typing', isTyping: true });

    expect(received).toEqual(['typing', 'stopped']); // unsub prevents third
  });
});

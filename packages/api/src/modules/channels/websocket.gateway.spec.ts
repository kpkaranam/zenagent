import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChatWebSocketGateway } from './websocket.gateway.js';

// ---------------------------------------------------------------------------
// Minimal WebSocket mock
// ---------------------------------------------------------------------------

const WS_OPEN = 1;

function createMockSocket(overrides: Partial<MockSocket> = {}): MockSocket {
  return {
    readyState: WS_OPEN,
    _clientId: undefined,
    sentMessages: [],
    send: vi.fn(function (this: MockSocket, msg: string) {
      this.sentMessages.push(JSON.parse(msg));
    }),
    close: vi.fn(),
    ...overrides,
  } as MockSocket;
}

interface MockSocket {
  readyState: number;
  _clientId: string | undefined;
  sentMessages: Array<{ event: string; data: unknown }>;
  send: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

// Helper to build the fake IncomingMessage args array used in handleConnection
function buildArgs(query: Record<string, string> = {}): unknown[] {
  const params = new URLSearchParams(query);
  const qs = params.toString();
  return [{ url: qs ? `/?${qs}` : '/' }];
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ChatWebSocketGateway', () => {
  let gateway: ChatWebSocketGateway;

  beforeEach(() => {
    gateway = new ChatWebSocketGateway();
  });

  // -------------------------------------------------------------------------
  // Connection lifecycle
  // -------------------------------------------------------------------------

  it('registers a client on connection and sends connection:established', () => {
    const socket = createMockSocket();
    gateway.handleConnection(socket as unknown as WebSocket, ...buildArgs());

    expect(socket.send).toHaveBeenCalledOnce();
    const msg = socket.sentMessages[0];
    expect(msg.event).toBe('connection:established');
    expect(msg.data).toHaveProperty('clientId');
  });

  it('assigns a unique clientId to each connection', () => {
    const s1 = createMockSocket();
    const s2 = createMockSocket();
    gateway.handleConnection(s1 as unknown as WebSocket, ...buildArgs());
    gateway.handleConnection(s2 as unknown as WebSocket, ...buildArgs());

    const id1 = s1.sentMessages[0].data.clientId;
    const id2 = s2.sentMessages[0].data.clientId;
    expect(id1).not.toBe(id2);
  });

  it('cleans up client state on disconnection', () => {
    const socket = createMockSocket();
    gateway.handleConnection(socket as unknown as WebSocket, ...buildArgs());
    const clientId = (socket as unknown as { _clientId: string })._clientId;
    expect(clientId).toBeDefined();

    gateway.handleDisconnect(socket as unknown as WebSocket);

    // sendToClient should now be a no-op (client removed)
    const spy = vi.spyOn(socket, 'send');
    gateway.sendToClient(clientId!, 'test', {});
    expect(spy).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Auth on connect
  // -------------------------------------------------------------------------

  it('rejects connection with short/invalid token and closes socket', () => {
    const socket = createMockSocket();
    // Token shorter than 8 chars triggers the invalid-token path
    gateway.handleConnection(socket as unknown as WebSocket, ...buildArgs({ token: 'short' }));

    expect(socket.close).toHaveBeenCalledWith(4001, 'Unauthorized');
  });

  it('accepts connection with a valid (long enough) token', () => {
    const socket = createMockSocket();
    gateway.handleConnection(
      socket as unknown as WebSocket,
      ...buildArgs({ token: 'valid-token-longer-than-8' }),
    );

    expect(socket.close).not.toHaveBeenCalled();
    expect(socket.sentMessages[0].event).toBe('connection:established');
  });

  it('accepts anonymous connections (no token, no apiKey)', () => {
    const socket = createMockSocket();
    gateway.handleConnection(socket as unknown as WebSocket, ...buildArgs());

    expect(socket.close).not.toHaveBeenCalled();
    expect(socket.sentMessages[0].event).toBe('connection:established');
  });

  it('rejects connection with short/invalid apiKey', () => {
    const socket = createMockSocket();
    gateway.handleConnection(socket as unknown as WebSocket, ...buildArgs({ apiKey: 'bad' }));

    expect(socket.close).toHaveBeenCalledWith(4001, 'Unauthorized');
  });

  // -------------------------------------------------------------------------
  // chat:message routing
  // -------------------------------------------------------------------------

  it('emits chat:response when chat:message is received', () => {
    const socket = createMockSocket();
    gateway.handleConnection(socket as unknown as WebSocket, ...buildArgs());
    socket.sentMessages.length = 0; // clear the connection:established message

    gateway.handleMessage(socket as unknown as WebSocket, {
      agentId: 'agent_1',
      message: 'Hello',
      conversationId: 'conv_1',
    });

    const responseMsg = socket.sentMessages.find((m) => m.event === 'chat:response');
    expect(responseMsg).toBeDefined();
    expect(responseMsg!.data).toMatchObject({ agentId: 'agent_1' });
  });

  // -------------------------------------------------------------------------
  // chat:stream routing
  // -------------------------------------------------------------------------

  it('emits chat:chunk and chat:done when chat:stream is received', () => {
    const socket = createMockSocket();
    gateway.handleConnection(socket as unknown as WebSocket, ...buildArgs());
    socket.sentMessages.length = 0;

    gateway.handleStream(socket as unknown as WebSocket, {
      agentId: 'agent_2',
      message: 'Stream me',
      conversationId: 'conv_2',
    });

    const chunkMsg = socket.sentMessages.find((m) => m.event === 'chat:chunk');
    const doneMsg = socket.sentMessages.find((m) => m.event === 'chat:done');
    expect(chunkMsg).toBeDefined();
    expect(doneMsg).toBeDefined();
  });

  // -------------------------------------------------------------------------
  // Client-conversation mapping
  // -------------------------------------------------------------------------

  it('associates a client with a conversationId after chat:message', () => {
    const socket = createMockSocket();
    gateway.handleConnection(socket as unknown as WebSocket, ...buildArgs());
    socket.sentMessages.length = 0;

    gateway.handleMessage(socket as unknown as WebSocket, {
      agentId: 'agent_3',
      message: 'Hi',
      conversationId: 'conv_tracked',
    });

    // broadcastToConversation should reach this client
    gateway.broadcastToConversation('conv_tracked', 'test:event', { ok: true });

    const broadcastMsg = socket.sentMessages.find((m) => m.event === 'test:event');
    expect(broadcastMsg).toBeDefined();
  });

  it('sendToClient delivers events to the correct socket only', () => {
    const s1 = createMockSocket();
    const s2 = createMockSocket();
    gateway.handleConnection(s1 as unknown as WebSocket, ...buildArgs());
    gateway.handleConnection(s2 as unknown as WebSocket, ...buildArgs());

    const clientId1 = s1.sentMessages[0].data.clientId as string;
    s1.sentMessages.length = 0;
    s2.sentMessages.length = 0;

    gateway.sendToClient(clientId1, 'direct:message', { hello: 'world' });

    expect(s1.sentMessages).toHaveLength(1);
    expect(s1.sentMessages[0].event).toBe('direct:message');
    expect(s2.sentMessages).toHaveLength(0);
  });

  // -------------------------------------------------------------------------
  // Error resilience
  // -------------------------------------------------------------------------

  it('does not throw when handleMessage is called for an unknown client', () => {
    const socket = createMockSocket();
    // Deliberately skip handleConnection so socket has no _clientId
    expect(() =>
      gateway.handleMessage(socket as unknown as WebSocket, {
        agentId: 'a',
        message: 'hello',
      }),
    ).not.toThrow();
  });

  it('does not throw when handleDisconnect is called for an unknown socket', () => {
    const socket = createMockSocket();
    expect(() =>
      gateway.handleDisconnect(socket as unknown as WebSocket),
    ).not.toThrow();
  });

  it('does not throw when broadcasting to a conversation with no subscribers', () => {
    expect(() =>
      gateway.broadcastToConversation('non_existent_conv', 'event', {}),
    ).not.toThrow();
  });
});

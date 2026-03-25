import {
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import type { Server as WsServer } from 'ws';
import type WebSocket from 'ws';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ChatMessagePayload {
  agentId: string;
  message: string;
  conversationId?: string;
}

export interface ConnectedClient {
  /** Unique identifier for this connection (assigned on connect). */
  clientId: string;
  /** Conversation the client has joined (set after first message). */
  conversationId?: string;
  /** Workspace ID extracted from the auth token. */
  workspaceId?: string;
  /** Raw WebSocket socket. */
  socket: WebSocket;
}

// ---------------------------------------------------------------------------
// Gateway
// ---------------------------------------------------------------------------

/**
 * WebSocket gateway for real-time agent chat.
 *
 * Clients connect to /ws and authenticate via a JWT or API key passed as
 * query parameters:
 *   ?token=<jwt>          (Clerk session token)
 *   ?apiKey=<key>         (workspace API key)
 *
 * Inbound events:
 *   chat:message  — Send a single message and receive a full response.
 *   chat:stream   — Send a message and receive incremental text chunks.
 *
 * Outbound events emitted to clients:
 *   chat:response   — Complete agent response (non-streaming).
 *   chat:chunk      — Single streaming text chunk.
 *   chat:tool_call  — Tool execution event during streaming.
 *   chat:done       — Stream complete.
 *   chat:error      — An error occurred.
 */
@WebSocketGateway({ cors: true, path: '/ws' })
export class ChatWebSocketGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: WsServer;

  private readonly logger = new Logger(ChatWebSocketGateway.name);

  /** Map from clientId to ConnectedClient metadata. */
  private readonly clients = new Map<string, ConnectedClient>();

  /** Map from conversationId to a Set of clientIds subscribed to it. */
  private readonly conversationSubscribers = new Map<string, Set<string>>();

  // -------------------------------------------------------------------------
  // Connection lifecycle
  // -------------------------------------------------------------------------

  /**
   * Called by the NestJS adapter when a new WebSocket connection is established.
   * Validates credentials and registers the client.
   */
  handleConnection(client: WebSocket, ...args: unknown[]): void {
    const clientId = this.generateClientId();

    try {
      const workspaceId = this.extractAuth(args);
      const connectedClient: ConnectedClient = { clientId, socket: client, workspaceId };
      this.clients.set(clientId, connectedClient);

      // Attach our internal ID to the socket for later look-up
      (client as WebSocket & { _clientId?: string })._clientId = clientId;

      this.logger.log(`Client connected: ${clientId} (workspace: ${workspaceId ?? 'anonymous'})`);
      this.emit(client, 'connection:established', { clientId });
    } catch (err) {
      this.logger.warn(`Rejected connection: ${(err as Error).message}`);
      this.emit(client, 'chat:error', { message: 'Authentication failed' });
      client.close(4001, 'Unauthorized');
    }
  }

  /**
   * Called by the NestJS adapter when a client disconnects.
   * Cleans up all client state and conversation subscriptions.
   */
  handleDisconnect(client: WebSocket): void {
    const clientId = (client as WebSocket & { _clientId?: string })._clientId;
    if (!clientId) return;

    const meta = this.clients.get(clientId);
    if (meta?.conversationId) {
      this.unsubscribeFromConversation(clientId, meta.conversationId);
    }

    this.clients.delete(clientId);
    this.logger.log(`Client disconnected: ${clientId}`);
  }

  // -------------------------------------------------------------------------
  // Message handlers
  // -------------------------------------------------------------------------

  /**
   * Handle chat:message — returns a single complete response.
   */
  @SubscribeMessage('chat:message')
  handleMessage(
    @ConnectedSocket() client: WebSocket,
    @MessageBody() payload: ChatMessagePayload,
  ): void {
    const clientId = (client as WebSocket & { _clientId?: string })._clientId;
    if (!clientId) return;

    const meta = this.clients.get(clientId);
    if (!meta) return;

    // Associate the client with the conversation
    if (payload.conversationId && meta.conversationId !== payload.conversationId) {
      this.subscribeToConversation(clientId, payload.conversationId);
      meta.conversationId = payload.conversationId;
    }

    this.logger.debug(
      `chat:message from ${clientId} — agent: ${payload.agentId}, conversation: ${payload.conversationId ?? 'new'}`,
    );

    // TODO: Dispatch to AgentsService / LlmGatewayService and stream back.
    // For now, echo a placeholder response so the gateway is testable end-to-end.
    this.emit(client, 'chat:response', {
      agentId: payload.agentId,
      conversationId: payload.conversationId,
      text: '[agent response placeholder]',
    });
  }

  /**
   * Handle chat:stream — streams the response in incremental chunks.
   */
  @SubscribeMessage('chat:stream')
  handleStream(
    @ConnectedSocket() client: WebSocket,
    @MessageBody() payload: ChatMessagePayload,
  ): void {
    const clientId = (client as WebSocket & { _clientId?: string })._clientId;
    if (!clientId) return;

    const meta = this.clients.get(clientId);
    if (!meta) return;

    if (payload.conversationId && meta.conversationId !== payload.conversationId) {
      this.subscribeToConversation(clientId, payload.conversationId);
      meta.conversationId = payload.conversationId;
    }

    this.logger.debug(
      `chat:stream from ${clientId} — agent: ${payload.agentId}`,
    );

    // TODO: Wire to real LLM streaming once LlmGatewayService supports it.
    // Placeholder: emit a single chunk then done.
    this.emit(client, 'chat:chunk', {
      agentId: payload.agentId,
      conversationId: payload.conversationId,
      chunk: '[streamed chunk placeholder]',
    });
    this.emit(client, 'chat:done', {
      agentId: payload.agentId,
      conversationId: payload.conversationId,
    });
  }

  // -------------------------------------------------------------------------
  // Public broadcast helpers
  // -------------------------------------------------------------------------

  /**
   * Send an event to a single connected client by its clientId.
   */
  sendToClient(clientId: string, event: string, data: unknown): void {
    const meta = this.clients.get(clientId);
    if (!meta) return;
    this.emit(meta.socket, event, data);
  }

  /**
   * Broadcast an event to all clients subscribed to a conversation.
   */
  broadcastToConversation(conversationId: string, event: string, data: unknown): void {
    const subscribers = this.conversationSubscribers.get(conversationId);
    if (!subscribers) return;

    for (const clientId of subscribers) {
      this.sendToClient(clientId, event, data);
    }
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /**
   * Extract workspace identity from the connection handshake.
   * Accepts ?token=<jwt> or ?apiKey=<key> query parameters.
   * Returns workspaceId when present; returns undefined for anonymous connections.
   * Throws UnauthorizedException when credentials are present but invalid.
   */
  private extractAuth(args: unknown[]): string | undefined {
    // args[0] is the IncomingMessage from the HTTP upgrade request
    const req = args[0] as { url?: string } | undefined;
    if (!req?.url) return undefined;

    const queryString = req.url.includes('?') ? req.url.split('?')[1] : '';
    const params = new URLSearchParams(queryString);

    const token = params.get('token');
    const apiKey = params.get('apiKey');

    if (!token && !apiKey) {
      // Anonymous connection — allowed; workspace-scoped features will be unavailable.
      return undefined;
    }

    if (token) {
      // TODO: Verify with Clerk SDK and extract workspaceId from claims.
      // Stub: accept any non-empty token as valid for now.
      if (token.length < 8) {
        throw new UnauthorizedException('Invalid token');
      }
      return `ws_from_token_${token.slice(0, 8)}`;
    }

    if (apiKey) {
      // TODO: Hash and look up via AuthService.
      if (apiKey.length < 8) {
        throw new UnauthorizedException('Invalid API key');
      }
      return `ws_from_key_${apiKey.slice(0, 8)}`;
    }

    return undefined;
  }

  /** Register a client as a subscriber of a conversation. */
  private subscribeToConversation(clientId: string, conversationId: string): void {
    if (!this.conversationSubscribers.has(conversationId)) {
      this.conversationSubscribers.set(conversationId, new Set());
    }
    this.conversationSubscribers.get(conversationId)!.add(clientId);
  }

  /** Remove a client from a conversation subscriber set. */
  private unsubscribeFromConversation(clientId: string, conversationId: string): void {
    const subscribers = this.conversationSubscribers.get(conversationId);
    if (!subscribers) return;
    subscribers.delete(clientId);
    if (subscribers.size === 0) {
      this.conversationSubscribers.delete(conversationId);
    }
  }

  /** Emit a typed event to a WebSocket client as a JSON string. */
  private emit(client: WebSocket, event: string, data: unknown): void {
    try {
      if ((client.readyState as number) === 1 /* OPEN */) {
        client.send(JSON.stringify({ event, data }));
      }
    } catch (err) {
      this.logger.error(`Failed to send event "${event}" to client: ${(err as Error).message}`);
    }
  }

  /** Generate a random unique client ID. */
  private generateClientId(): string {
    return `client_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }
}

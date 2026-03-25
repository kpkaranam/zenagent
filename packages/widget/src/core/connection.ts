/**
 * Connection manager stub.
 *
 * Manages the WebSocket connection between the embedded widget and the
 * ZenAgent agent runtime.  In Sprint 3 this will be fully implemented;
 * for now every method is a documented stub so the rest of the widget can
 * compile and render in isolation.
 *
 * Architecture note (ADR-009): WebSocket is used for bidirectional widget
 * communication (typing indicators, heartbeat, multi-turn without repeated
 * HTTP handshakes).  SSE is used on the API layer for LLM token streaming.
 */

import type { Message } from '@zenagent/shared';
import type { ResolvedWidgetConfig } from './config.js';
import type { WidgetStore } from './state.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A message payload sent from the widget client to the agent runtime. */
export interface OutboundMessage {
  type: 'message';
  conversationId: string | null;
  content: string;
  /** Optional end-user JWT set via `WidgetConfig.userToken`. */
  userToken?: string;
}

/** A message payload received from the agent runtime. */
export type InboundMessage =
  | { type: 'message'; data: Message }
  | { type: 'typing'; isTyping: boolean }
  | { type: 'error'; code: string; message: string }
  | { type: 'conversation_created'; conversationId: string };

/** Callback invoked for every inbound message from the server. */
export type MessageHandler = (message: InboundMessage) => void;

// ---------------------------------------------------------------------------
// Connection manager
// ---------------------------------------------------------------------------

/**
 * Creates a connection manager that wraps a native WebSocket.
 *
 * All public methods are stubs that log intent and return immediately.
 * Full implementation is planned for Sprint 3.
 */
export function createConnectionManager(
  config: ResolvedWidgetConfig,
  store: WidgetStore,
) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- used in Sprint 3
  let socket: WebSocket | null = null;
  const handlers = new Set<MessageHandler>();

  /**
   * Open the WebSocket connection to the agent runtime.
   *
   * The WebSocket URL is derived from `config.apiUrl`:
   *   `wss://<host>/v1/agents/<agentId>/ws`
   *
   * @stub Sprint 3 implementation will perform the handshake, handle
   *       reconnection with exponential back-off, and update `store`.
   */
  function connect(): void {
    // STUB: Sprint 3 will replace this with a real WebSocket connection.
    store.setConnectionStatus('connecting');
    console.debug('[ZenAgent] connect() stub called — not yet implemented');
  }

  /**
   * Close the WebSocket connection gracefully.
   *
   * @stub Sprint 3 implementation will send a close frame and clean up.
   */
  function disconnect(): void {
    // STUB: Sprint 3 will send WebSocket close frame.
    if (socket) {
      socket.close();
      socket = null;
    }
    store.setConnectionStatus('disconnected');
    console.debug('[ZenAgent] disconnect() stub called');
  }

  /**
   * Send a user message to the agent runtime.
   *
   * @param content  The plain-text message content.
   * @stub Sprint 3 will serialise to `OutboundMessage` and send over the
   *      open WebSocket, handling buffering when the socket is not yet ready.
   */
  function sendMessage(content: string): void {
    // STUB: Sprint 3 will implement real message sending.
    console.debug('[ZenAgent] sendMessage() stub called with content:', content);
    void content; // suppress lint warning on stub parameter
  }

  /**
   * Register a handler that is called for every message received from the
   * agent runtime.
   *
   * Returns an unsubscribe function.
   *
   * @stub Sprint 3 will wire this to the WebSocket `message` event.
   */
  function onMessage(handler: MessageHandler): () => void {
    handlers.add(handler);
    return () => handlers.delete(handler);
  }

  /**
   * Deliver an inbound message to all registered handlers.
   * Used internally and in tests to simulate server messages.
   */
  function _dispatchInbound(message: InboundMessage): void {
    handlers.forEach((h) => h(message));
  }

  return { connect, disconnect, sendMessage, onMessage, _dispatchInbound };
}

/** Type of the connection manager returned by `createConnectionManager`. */
export type ConnectionManager = ReturnType<typeof createConnectionManager>;

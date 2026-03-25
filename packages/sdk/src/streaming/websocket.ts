/**
 * WebSocket transport for bi-directional communication with the ZenAgent
 * platform API.
 *
 * TODO: implement in Sprint 1
 */

export interface WebSocketTransportOptions {
  /** Full WebSocket URL (ws:// or wss://). */
  url: string;
  /** HTTP headers converted to sub-protocol headers where supported. */
  headers?: Record<string, string>;
  /** Reconnect delay in milliseconds. Defaults to 1 000. */
  reconnectDelayMs?: number;
  /** Maximum reconnect attempts before giving up. Defaults to 5. */
  maxReconnectAttempts?: number;
}

export interface WebSocketMessage {
  type: string;
  payload: unknown;
}

export type WebSocketStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

/**
 * Manages a WebSocket connection to the ZenAgent platform.
 *
 * TODO: implement in Sprint 1
 */
export class WebSocketTransport {
  status: WebSocketStatus = 'disconnected';

  constructor(_options: WebSocketTransportOptions) {
    // TODO: implement in Sprint 1 — store options
  }

  /**
   * Establish the WebSocket connection.
   *
   * TODO: implement in Sprint 1
   */
  async connect(): Promise<void> {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }

  /**
   * Send a typed message to the server.
   *
   * TODO: implement in Sprint 1
   */
  send(_message: WebSocketMessage): void {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }

  /**
   * Yield inbound messages from the server.
   *
   * TODO: implement in Sprint 1
   */
  async *messages(): AsyncGenerator<WebSocketMessage> {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
    // eslint-disable-next-line no-unreachable
    yield { type: '', payload: null };
  }

  /**
   * Close the WebSocket connection gracefully.
   *
   * TODO: implement in Sprint 1
   */
  disconnect(): void {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }
}

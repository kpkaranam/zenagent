/**
 * Server-Sent Events (SSE) transport for consuming streaming responses from
 * the ZenAgent platform API.
 *
 * TODO: implement in Sprint 1
 */

export interface SSETransportOptions {
  /** Full URL of the SSE endpoint. */
  url: string;
  /** HTTP headers to include (e.g. Authorization). */
  headers?: Record<string, string>;
  /** Connection timeout in milliseconds. Defaults to 30 000. */
  timeoutMs?: number;
}

export interface SSEEvent {
  /** Event type (default: "message"). */
  type: string;
  /** Raw event data string. */
  data: string;
  /** Optional event ID for reconnect support. */
  id?: string;
}

/**
 * Connects to an SSE stream and yields parsed events.
 *
 * TODO: implement in Sprint 1
 */
export class SSETransport {
  constructor(_options: SSETransportOptions) {
    // TODO: implement in Sprint 1 — store options
  }

  /**
   * Open the SSE connection and yield events until the stream closes or an
   * error occurs.
   *
   * TODO: implement in Sprint 1
   */
  async *connect(): AsyncGenerator<SSEEvent> {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
    // eslint-disable-next-line no-unreachable
    yield { type: 'message', data: '' };
  }

  /**
   * Close the SSE connection.
   *
   * TODO: implement in Sprint 1
   */
  close(): void {
    // TODO: implement in Sprint 1
    throw new Error('Not implemented');
  }
}

/**
 * Server-Sent Events (SSE) transport for consuming streaming responses from
 * the ZenAgent platform API.
 *
 * Exports:
 *  - SSEEvent        — parsed event shape
 *  - SSEParser       — stateful line/chunk parser
 *  - fetchSSE        — one-shot async generator over a fetch Response
 *  - SSETransport    — persistent connection with auto-reconnect
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SSEEvent {
  event?: string;
  data: string;
  id?: string;
  retry?: number;
}

export interface SSETransportConfig {
  url: string;
  headers?: Record<string, string>;
  reconnect?: boolean;
  maxRetries?: number;
}

/** @deprecated Use SSETransportConfig instead */
export type SSETransportOptions = SSETransportConfig;

/** Sentinel value that signals the end of an SSE stream. */
export const SSE_DONE_SENTINEL = '[DONE]';

// ---------------------------------------------------------------------------
// SSEParser
// ---------------------------------------------------------------------------

/**
 * Stateful SSE parser.  Feed raw text chunks via `feed()` and receive
 * complete SSEEvent objects through the `onEvent` callback.
 *
 * Handles:
 *  - `data:`, `event:`, `id:`, `retry:` fields
 *  - Multi-line data (consecutive `data:` lines joined with `\n`)
 *  - `data: [DONE]` sentinel (fires the event; callers decide when to stop)
 *  - Comments (lines starting with `:`) — silently ignored
 *  - Empty lines as event boundary
 *  - Partial chunks spread across multiple `feed()` calls
 */
export class SSEParser {
  onEvent: ((event: SSEEvent) => void) | null = null;

  // Incomplete line carried over from the previous chunk
  private buffer = '';

  // Fields accumulated for the current event block
  private dataLines: string[] = [];
  private eventType: string | undefined = undefined;
  private id: string | undefined = undefined;
  private retry: number | undefined = undefined;

  /**
   * Feed a raw text chunk.  May fire `onEvent` zero or more times for
   * complete events contained within the chunk.
   */
  feed(chunk: string): void {
    // Normalise CRLF and CR to LF, then prepend any leftover incomplete line
    const text = (this.buffer + chunk).replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    const lines = text.split('\n');

    // The last element is either an empty string (chunk ended with \n) or an
    // incomplete line fragment — keep it in the buffer either way.
    this.buffer = lines.pop() ?? '';

    for (const line of lines) {
      this.processLine(line);
    }
  }

  /** Reset all internal state (buffer + current event fields). */
  reset(): void {
    this.buffer = '';
    this.dataLines = [];
    this.eventType = undefined;
    this.id = undefined;
    this.retry = undefined;
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  private processLine(line: string): void {
    // Empty line = event boundary
    if (line === '') {
      this.dispatchEvent();
      return;
    }

    // Comments are ignored
    if (line.startsWith(':')) return;

    const colonIdx = line.indexOf(':');

    let field: string;
    let value: string;

    if (colonIdx === -1) {
      field = line;
      value = '';
    } else {
      field = line.slice(0, colonIdx);
      // A single leading space after the colon is stripped per spec
      value = line.slice(colonIdx + 1).replace(/^ /, '');
    }

    switch (field) {
      case 'data':
        this.dataLines.push(value);
        break;
      case 'event':
        this.eventType = value;
        break;
      case 'id':
        this.id = value;
        break;
      case 'retry': {
        const parsed = parseInt(value, 10);
        if (!isNaN(parsed)) this.retry = parsed;
        break;
      }
      default:
        // Unknown fields are ignored per spec
        break;
    }
  }

  private dispatchEvent(): void {
    // No data field means no event is dispatched per the SSE spec
    if (this.dataLines.length === 0) {
      this.clearCurrentEvent();
      return;
    }

    const evt: SSEEvent = {
      ...(this.eventType !== undefined && { event: this.eventType }),
      data: this.dataLines.join('\n'),
      ...(this.id !== undefined && { id: this.id }),
      ...(this.retry !== undefined && { retry: this.retry }),
    };

    this.clearCurrentEvent();

    if (this.onEvent) {
      this.onEvent(evt);
    }
  }

  private clearCurrentEvent(): void {
    this.dataLines = [];
    this.eventType = undefined;
    this.id = undefined;
    this.retry = undefined;
  }
}

// ---------------------------------------------------------------------------
// Legacy helpers (kept for backward compatibility)
// ---------------------------------------------------------------------------

/**
 * Parse a block of SSE lines (between empty-line boundaries) into an
 * SSEEvent.  Returns null if the block contains no usable data.
 */
export function parseSSEBlock(lines: string[]): SSEEvent | null {
  const parser = new SSEParser();
  let result: SSEEvent | null = null;
  parser.onEvent = (evt) => {
    result = evt;
  };
  // Feed lines joined with \n and an extra \n to trigger event boundary
  parser.feed(lines.join('\n') + '\n\n');
  return result;
}

/**
 * Parse a raw SSE text chunk (may contain multiple events) into SSEEvent
 * objects.  Each event is delimited by one or more empty lines.
 */
export function* parseSSEChunk(chunk: string): Generator<SSEEvent> {
  const parser = new SSEParser();
  const events: SSEEvent[] = [];
  parser.onEvent = (evt) => events.push(evt);
  parser.feed(chunk);
  // Flush if chunk did not end with a blank line
  parser.feed('\n\n');
  yield* events;
}

// ---------------------------------------------------------------------------
// fetchSSE — one-shot helper for LLM providers
// ---------------------------------------------------------------------------

/**
 * Read a fetch Response body as an SSE stream and yield parsed SSEEvent
 * objects.  Yields events until the stream ends or a `data: [DONE]` sentinel
 * is received.
 *
 * ```ts
 * const response = await fetch('/api/chat/stream', { method: 'POST', body });
 * for await (const evt of fetchSSE(response)) {
 *   console.log(evt.data);
 * }
 * ```
 */
export async function* fetchSSE(response: Response): AsyncGenerator<SSEEvent> {
  if (!response.ok) {
    throw new Error(`SSE request failed: ${response.status} ${response.statusText}`);
  }

  const body = response.body;
  if (!body) {
    throw new Error('SSE response has no body');
  }

  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = new SSEParser();

  const pending: SSEEvent[] = [];
  let done = false;

  parser.onEvent = (evt) => {
    pending.push(evt);
  };

  try {
    while (true) {
      const { done: streamDone, value } = await reader.read();

      if (streamDone) break;

      parser.feed(decoder.decode(value, { stream: true }));

      for (const evt of pending.splice(0)) {
        if (evt.data === SSE_DONE_SENTINEL) {
          done = true;
          break;
        }
        yield evt;
      }

      if (done) break;
    }

    // Flush any remaining data from the decoder
    parser.feed(decoder.decode());
    parser.feed('\n\n');

    for (const evt of pending.splice(0)) {
      if (evt.data !== SSE_DONE_SENTINEL) {
        yield evt;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// SSETransport class
// ---------------------------------------------------------------------------

type MessageHandler = (event: SSEEvent) => void;
type ErrorHandler = (error: Error) => void;
type OpenHandler = () => void;

/**
 * SSE transport that manages a persistent connection to an SSE endpoint,
 * including automatic reconnection with exponential backoff.
 *
 * Backoff schedule: 1 s → 2 s → 4 s → 8 s … capped at 30 s.
 */
export class SSETransport {
  private readonly config: Required<SSETransportConfig>;
  private messageHandlers: MessageHandler[] = [];
  private errorHandlers: ErrorHandler[] = [];
  private openHandlers: OpenHandler[] = [];
  private connected = false;
  private abortController: AbortController | null = null;
  private retryCount = 0;
  private lastEventId: string | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(config: SSETransportConfig) {
    this.config = {
      url: config.url,
      headers: config.headers ?? {},
      reconnect: config.reconnect ?? true,
      maxRetries: config.maxRetries ?? 3,
    };
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  get isConnected(): boolean {
    return this.connected;
  }

  onMessage(handler: MessageHandler): void {
    this.messageHandlers.push(handler);
  }

  onError(handler: ErrorHandler): void {
    this.errorHandlers.push(handler);
  }

  onOpen(handler: OpenHandler): void {
    this.openHandlers.push(handler);
  }

  connect(): void {
    this.retryCount = 0;
    this.startConnection();
  }

  disconnect(): void {
    this.connected = false;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  private startConnection(): void {
    this.abortController = new AbortController();
    this.runConnection(this.abortController.signal).catch((err: unknown) => {
      const error = err instanceof Error ? err : new Error(String(err));
      // AbortError means we disconnected intentionally
      if (error.name === 'AbortError') return;

      this.connected = false;
      this.emitError(error);

      if (this.config.reconnect && this.retryCount < this.config.maxRetries) {
        const delay = this.backoffDelay(this.retryCount);
        this.retryCount += 1;
        this.reconnectTimer = setTimeout(() => this.startConnection(), delay);
      }
    });
  }

  private async runConnection(signal: AbortSignal): Promise<void> {
    const headers: Record<string, string> = {
      Accept: 'text/event-stream',
      'Cache-Control': 'no-cache',
      ...this.config.headers,
    };

    if (this.lastEventId !== undefined) {
      headers['Last-Event-ID'] = this.lastEventId;
    }

    const response = await fetch(this.config.url, { headers, signal });

    if (!response.ok) {
      throw new Error(`SSE connection failed: ${response.status} ${response.statusText}`);
    }

    this.connected = true;
    this.retryCount = 0;
    this.emitOpen();

    const body = response.body;
    if (!body) throw new Error('SSE response body is empty');

    const reader = body.getReader();
    const decoder = new TextDecoder();
    const parser = new SSEParser();

    parser.onEvent = (evt) => {
      if (evt.id !== undefined) this.lastEventId = evt.id;
      // Servers can override reconnect interval via retry field
      if (evt.data !== SSE_DONE_SENTINEL) {
        this.emitMessage(evt);
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.feed(decoder.decode(value, { stream: true }));
      }
      // Flush remaining bytes
      parser.feed(decoder.decode());
    } finally {
      reader.releaseLock();
      this.connected = false;
    }
  }

  /**
   * Exponential backoff: 1s, 2s, 4s … capped at 30s.
   * Exposed as a method so tests can verify the schedule.
   */
  backoffDelay(attempt: number): number {
    return Math.min(1000 * Math.pow(2, attempt), 30_000);
  }

  private emitMessage(evt: SSEEvent): void {
    for (const h of this.messageHandlers) h(evt);
  }

  private emitError(err: Error): void {
    for (const h of this.errorHandlers) h(err);
  }

  private emitOpen(): void {
    for (const h of this.openHandlers) h();
  }
}

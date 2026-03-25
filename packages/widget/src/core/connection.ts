/**
 * Connection manager for the ZenAgent chat widget.
 *
 * Manages HTTP-based communication between the embedded widget and the
 * ZenAgent platform API. Uses:
 *  - POST /v1/conversations           to create a new conversation
 *  - POST /v1/conversations/{id}/messages  for non-streaming replies
 *  - POST /v1/conversations/{id}/stream    for streaming (SSE) replies
 *
 * The widget is a standalone bundle — it does NOT import from @zenagent/sdk.
 * The SSE parser below is a self-contained copy of the same logic.
 */

import type { Message } from '@zenagent/shared';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'error';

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

/** Assistant message returned by the connection manager. */
export interface AssistantMessage {
  id: string;
  conversationId: string;
  role: 'assistant';
  content: string;
  toolCalls?: Array<{ id: string; name: string; arguments: Record<string, unknown> }>;
  createdAt: string;
}

/** Streaming callbacks for `sendMessageStream`. */
export interface StreamCallbacks {
  onChunk: (chunk: string) => void;
  onToolCall?: (name: string, input: unknown) => void;
  onToolResult?: (name: string, output: unknown) => void;
  onDone: (response: AssistantMessage) => void;
  onError: (error: Error) => void;
}

// ---------------------------------------------------------------------------
// Inline SSE parser (standalone — no SDK import)
// ---------------------------------------------------------------------------

interface SSEEvent {
  event?: string;
  data: string;
  id?: string;
}

class InlineSSEParser {
  onEvent: ((event: SSEEvent) => void) | null = null;

  private buffer = '';
  private dataLines: string[] = [];
  private eventType: string | undefined = undefined;
  private id: string | undefined = undefined;

  feed(chunk: string): void {
    const text = (this.buffer + chunk).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const lines = text.split('\n');
    this.buffer = lines.pop() ?? '';
    for (const line of lines) {
      this.processLine(line);
    }
  }

  flush(): void {
    // Force dispatch any pending event
    this.feed('\n\n');
  }

  reset(): void {
    this.buffer = '';
    this.dataLines = [];
    this.eventType = undefined;
    this.id = undefined;
  }

  private processLine(line: string): void {
    if (line === '') {
      this.dispatchEvent();
      return;
    }
    if (line.startsWith(':')) return;

    const colonIdx = line.indexOf(':');
    let field: string;
    let value: string;
    if (colonIdx === -1) {
      field = line;
      value = '';
    } else {
      field = line.slice(0, colonIdx);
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
      default:
        break;
    }
  }

  private dispatchEvent(): void {
    if (this.dataLines.length === 0) {
      this.clearCurrentEvent();
      return;
    }

    const evt: SSEEvent = {
      ...(this.eventType !== undefined && { event: this.eventType }),
      data: this.dataLines.join('\n'),
      ...(this.id !== undefined && { id: this.id }),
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
  }
}

// ---------------------------------------------------------------------------
// Connection manager config
// ---------------------------------------------------------------------------

export interface ConnectionManagerConfig {
  apiUrl: string;
  agentId: string;
  authToken?: string;
  timeoutMs?: number;
  maxRetries?: number;
}

// ---------------------------------------------------------------------------
// createConnectionManager
// ---------------------------------------------------------------------------

/**
 * Creates a connection manager that handles HTTP communication with the
 * ZenAgent platform API. Supports both non-streaming and SSE streaming.
 *
 * Usage:
 * ```ts
 * const conn = createConnectionManager({ apiUrl, agentId, authToken });
 * const conversationId = await conn.connect();
 * await conn.sendMessageStream('Hello', { onChunk, onDone, onError });
 * ```
 */
export function createConnectionManager(config: ConnectionManagerConfig) {
  const { apiUrl, agentId, authToken } = config;
  const timeoutMs = config.timeoutMs ?? 30_000;
  const maxRetries = config.maxRetries ?? 3;

  let _conversationId: string | null = null;
  let _status: ConnectionStatus = 'idle';
  const handlers = new Set<MessageHandler>();

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  function buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (authToken) {
      // Heuristic: if token starts with "sk-" treat as API key, else Bearer JWT
      if (authToken.startsWith('sk-')) {
        headers['x-api-key'] = authToken;
      } else {
        headers['Authorization'] = `Bearer ${authToken}`;
      }
    }
    return headers;
  }

  async function fetchWithTimeout(
    input: string,
    init: RequestInit,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(input, {
        ...init,
        signal: controller.signal,
      });
      return response;
    } finally {
      clearTimeout(timer);
    }
  }

  async function withRetry<T>(
    operation: () => Promise<T>,
    attempt = 0,
  ): Promise<T> {
    try {
      return await operation();
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      // Don't retry on abort (timeout)
      if (error.name === 'AbortError') throw error;
      // Don't retry on 4xx client errors (if we can detect them)
      if (attempt >= maxRetries - 1) throw error;
      // Exponential backoff: 500ms, 1000ms, 2000ms
      const delay = Math.min(500 * Math.pow(2, attempt), 5_000);
      await new Promise((resolve) => setTimeout(resolve, delay));
      return withRetry(operation, attempt + 1);
    }
  }

  function dispatchInbound(message: InboundMessage): void {
    handlers.forEach((h) => h(message));
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /**
   * Connect to the agent — creates or resumes a conversation.
   * Returns the conversationId.
   */
  async function connect(): Promise<string> {
    if (_status === 'connected' && _conversationId !== null) {
      return _conversationId;
    }

    _status = 'connecting';

    const conversationId = await withRetry(async () => {
      const response = await fetchWithTimeout(
        `${apiUrl}/v1/conversations`,
        {
          method: 'POST',
          headers: buildHeaders(),
          body: JSON.stringify({ agentId }),
        },
      );

      if (!response.ok) {
        throw new Error(`Failed to create conversation: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as { id: string };
      return data.id;
    });

    _conversationId = conversationId;
    _status = 'connected';

    dispatchInbound({ type: 'conversation_created', conversationId });

    return conversationId;
  }

  /**
   * Send a message and receive a non-streaming JSON response.
   */
  async function sendMessage(message: string): Promise<AssistantMessage> {
    if (_conversationId === null) {
      await connect();
    }

    return withRetry(async () => {
      const response = await fetchWithTimeout(
        `${apiUrl}/v1/conversations/${_conversationId}/messages`,
        {
          method: 'POST',
          headers: buildHeaders(),
          body: JSON.stringify({ content: message, role: 'user' }),
        },
      );

      if (!response.ok) {
        throw new Error(`Failed to send message: ${response.status} ${response.statusText}`);
      }

      const data = (await response.json()) as AssistantMessage;

      dispatchInbound({ type: 'message', data: data as unknown as Message });

      return data;
    });
  }

  /**
   * Send a message and receive a streaming SSE response.
   * Calls `onChunk` for each text delta, `onDone` when the response is
   * complete, and `onError` if anything goes wrong.
   */
  async function sendMessageStream(
    message: string,
    callbacks: StreamCallbacks,
  ): Promise<void> {
    if (_conversationId === null) {
      await connect();
    }

    let response: Response;
    try {
      response = await fetchWithTimeout(
        `${apiUrl}/v1/conversations/${_conversationId}/stream`,
        {
          method: 'POST',
          headers: {
            ...buildHeaders(),
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({ content: message, role: 'user' }),
        },
      );
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      callbacks.onError(error);
      return;
    }

    if (!response.ok) {
      callbacks.onError(
        new Error(`Stream request failed: ${response.status} ${response.statusText}`),
      );
      return;
    }

    const body = response.body;
    if (!body) {
      callbacks.onError(new Error('Stream response has no body'));
      return;
    }

    const reader = body.getReader();
    const decoder = new TextDecoder();
    const parser = new InlineSSEParser();

    // Accumulated content for building the final AssistantMessage
    let fullContent = '';
    let finalMessage: AssistantMessage | null = null;

    parser.onEvent = (evt) => {
      if (evt.data === '[DONE]') return;

      let parsed: unknown;
      try {
        parsed = JSON.parse(evt.data);
      } catch {
        // Non-JSON SSE data — treat as raw text chunk
        callbacks.onChunk(evt.data);
        fullContent += evt.data;
        return;
      }

      const eventType = evt.event ?? (parsed as Record<string, unknown>)?.['type'];

      switch (eventType) {
        case 'content_delta':
        case 'delta': {
          const delta =
            (parsed as Record<string, unknown>)?.['delta'] as string | undefined ??
            (parsed as Record<string, unknown>)?.['content'] as string | undefined ??
            '';
          if (delta) {
            callbacks.onChunk(delta);
            fullContent += delta;
          }
          break;
        }

        case 'tool_call': {
          const name = (parsed as Record<string, unknown>)?.['name'] as string | undefined ?? '';
          const input = (parsed as Record<string, unknown>)?.['input'];
          if (callbacks.onToolCall) {
            callbacks.onToolCall(name, input);
          }
          break;
        }

        case 'tool_result': {
          const name = (parsed as Record<string, unknown>)?.['name'] as string | undefined ?? '';
          const output = (parsed as Record<string, unknown>)?.['output'];
          if (callbacks.onToolResult) {
            callbacks.onToolResult(name, output);
          }
          break;
        }

        case 'message_done':
        case 'done': {
          const msg = parsed as Partial<AssistantMessage>;
          finalMessage = {
            id: msg.id ?? crypto.randomUUID(),
            conversationId: _conversationId!,
            role: 'assistant',
            content: msg.content ?? fullContent,
            ...(msg.toolCalls && { toolCalls: msg.toolCalls }),
            createdAt: msg.createdAt ?? new Date().toISOString(),
          };
          break;
        }

        default: {
          // Unknown event — try extracting a text chunk if present
          const content = (parsed as Record<string, unknown>)?.['content'] as string | undefined;
          if (typeof content === 'string') {
            callbacks.onChunk(content);
            fullContent += content;
          }
          break;
        }
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.feed(decoder.decode(value, { stream: true }));
      }
      // Flush remaining bytes from decoder
      parser.feed(decoder.decode());
      parser.flush();
    } catch (err) {
      reader.releaseLock();
      const error = err instanceof Error ? err : new Error(String(err));
      callbacks.onError(error);
      return;
    }

    reader.releaseLock();

    // Build final message if the server didn't send a 'done' event
    if (finalMessage === null) {
      finalMessage = {
        id: crypto.randomUUID(),
        conversationId: _conversationId!,
        role: 'assistant',
        content: fullContent,
        createdAt: new Date().toISOString(),
      };
    }

    dispatchInbound({ type: 'message', data: finalMessage as unknown as Message });
    callbacks.onDone(finalMessage);
  }

  /**
   * Disconnect and reset state. The next `connect()` call will create a new
   * conversation.
   */
  function disconnect(): void {
    _conversationId = null;
    _status = 'idle';
  }

  /**
   * Register a handler that is called for every inbound message.
   * Returns an unsubscribe function.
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
    dispatchInbound(message);
  }

  return {
    connect,
    sendMessage,
    sendMessageStream,
    disconnect,
    onMessage,
    _dispatchInbound,
    get isConnected(): boolean {
      return _status === 'connected';
    },
    get conversationId(): string | null {
      return _conversationId;
    },
    get status(): ConnectionStatus {
      return _status;
    },
  };
}

/** Type of the connection manager returned by `createConnectionManager`. */
export type ConnectionManager = ReturnType<typeof createConnectionManager>;

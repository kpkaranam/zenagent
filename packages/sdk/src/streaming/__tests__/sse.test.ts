/**
 * Tests for the SSE streaming transport:
 *  - SSEParser class
 *  - fetchSSE async generator
 *  - SSETransport connection state & backoff
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  SSEParser,
  SSEEvent,
  SSETransport,
  fetchSSE,
  SSE_DONE_SENTINEL,
} from '../sse.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Collect all events emitted by an SSEParser from a series of feeds. */
function collectEvents(feeds: string[]): SSEEvent[] {
  const parser = new SSEParser();
  const events: SSEEvent[] = [];
  parser.onEvent = (evt) => events.push(evt);
  for (const chunk of feeds) {
    parser.feed(chunk);
  }
  return events;
}

/** Build a mock fetch Response whose body streams the given SSE text. */
function mockSSEResponse(text: string, status = 200): Response {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(text);

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });

  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

/** Build a mock Response that streams chunks one-by-one with a delay. */
function mockChunkedSSEResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  let idx = 0;

  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (idx >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(chunks[idx++]));
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

// ---------------------------------------------------------------------------
// SSEParser tests
// ---------------------------------------------------------------------------

describe('SSEParser', () => {
  it('fires onEvent for a single-line data event', () => {
    const events = collectEvents(['data: hello\n\n']);
    expect(events).toHaveLength(1);
    expect(events[0].data).toBe('hello');
  });

  it('joins consecutive data lines with newlines (multi-line data)', () => {
    const events = collectEvents(['data: line1\ndata: line2\ndata: line3\n\n']);
    expect(events).toHaveLength(1);
    expect(events[0].data).toBe('line1\nline2\nline3');
  });

  it('captures the event type field', () => {
    const events = collectEvents(['event: update\ndata: payload\n\n']);
    expect(events).toHaveLength(1);
    expect(events[0].event).toBe('update');
    expect(events[0].data).toBe('payload');
  });

  it('captures the id field', () => {
    const events = collectEvents(['id: abc-123\ndata: hello\n\n']);
    expect(events).toHaveLength(1);
    expect(events[0].id).toBe('abc-123');
  });

  it('fires the event for data: [DONE] sentinel (callers decide when to stop)', () => {
    const events = collectEvents([`data: ${SSE_DONE_SENTINEL}\n\n`]);
    expect(events).toHaveLength(1);
    expect(events[0].data).toBe(SSE_DONE_SENTINEL);
  });

  it('ignores comment lines (lines starting with :)', () => {
    const events = collectEvents([': this is a comment\ndata: real\n\n']);
    expect(events).toHaveLength(1);
    expect(events[0].data).toBe('real');
  });

  it('does not emit an event when there is no data field', () => {
    // Only a comment — no data — should produce no event
    const events = collectEvents([': comment only\n\n']);
    expect(events).toHaveLength(0);
  });

  it('parses empty data value (data: with no value)', () => {
    const events = collectEvents(['data:\n\n']);
    expect(events).toHaveLength(1);
    expect(events[0].data).toBe('');
  });

  it('emits multiple events from a single chunk', () => {
    const chunk = 'data: first\n\ndata: second\n\ndata: third\n\n';
    const events = collectEvents([chunk]);
    expect(events).toHaveLength(3);
    expect(events.map((e) => e.data)).toEqual(['first', 'second', 'third']);
  });

  it('handles partial chunks spread across multiple feed() calls', () => {
    // Split 'data: hello\n\n' into three pieces
    const events = collectEvents(['data: hel', 'lo\n', '\n']);
    expect(events).toHaveLength(1);
    expect(events[0].data).toBe('hello');
  });

  it('parses the retry field as a number', () => {
    const events = collectEvents(['retry: 5000\ndata: ping\n\n']);
    expect(events).toHaveLength(1);
    expect(events[0].retry).toBe(5000);
  });

  it('reset() clears buffer and pending event state', () => {
    const parser = new SSEParser();
    const events: SSEEvent[] = [];
    parser.onEvent = (evt) => events.push(evt);

    // Feed a partial event then reset — nothing should fire afterwards
    parser.feed('data: partial');
    parser.reset();
    // Complete a second event after reset
    parser.feed('data: fresh\n\n');

    expect(events).toHaveLength(1);
    expect(events[0].data).toBe('fresh');
  });
});

// ---------------------------------------------------------------------------
// fetchSSE tests
// ---------------------------------------------------------------------------

describe('fetchSSE', () => {
  it('yields events from a mock ReadableStream response', async () => {
    const text = 'data: alpha\n\ndata: beta\n\n';
    const response = mockSSEResponse(text);

    const events: SSEEvent[] = [];
    for await (const evt of fetchSSE(response)) {
      events.push(evt);
    }

    expect(events).toHaveLength(2);
    expect(events[0].data).toBe('alpha');
    expect(events[1].data).toBe('beta');
  });

  it('stops at [DONE] sentinel and does not yield it', async () => {
    const text = `data: first\n\ndata: ${SSE_DONE_SENTINEL}\n\ndata: after\n\n`;
    const response = mockSSEResponse(text);

    const events: SSEEvent[] = [];
    for await (const evt of fetchSSE(response)) {
      events.push(evt);
    }

    expect(events).toHaveLength(1);
    expect(events[0].data).toBe('first');
  });

  it('throws for non-ok responses', async () => {
    const response = new Response(null, { status: 500, statusText: 'Server Error' });
    await expect(async () => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      for await (const _ of fetchSSE(response)) {
        // drain
      }
    }).rejects.toThrow('SSE request failed: 500');
  });

  it('yields events across multiple chunks (chunked transfer)', async () => {
    // Deliberately split across chunks
    const chunks = ['data: chunk', 'ed\n\n', 'data: two\n\n'];
    const response = mockChunkedSSEResponse(chunks);

    const events: SSEEvent[] = [];
    for await (const evt of fetchSSE(response)) {
      events.push(evt);
    }

    expect(events).toHaveLength(2);
    expect(events[0].data).toBe('chunked');
    expect(events[1].data).toBe('two');
  });
});

// ---------------------------------------------------------------------------
// SSETransport tests
// ---------------------------------------------------------------------------

describe('SSETransport', () => {
  it('starts as disconnected', () => {
    const transport = new SSETransport({ url: 'https://example.com/events' });
    expect(transport.isConnected).toBe(false);
  });

  it('sets isConnected to false after disconnect()', () => {
    const transport = new SSETransport({ url: 'https://example.com/events' });

    // Patch fetch to hang indefinitely so we can disconnect mid-flight
    vi.stubGlobal(
      'fetch',
      () =>
        new Promise(() => {
          /* never resolves */
        }),
    );

    transport.connect();
    expect(transport.isConnected).toBe(false); // not yet connected (fetch hasn't resolved)

    transport.disconnect();
    expect(transport.isConnected).toBe(false);

    vi.unstubAllGlobals();
  });

  it('invokes onError handler when fetch rejects', async () => {
    const transport = new SSETransport({
      url: 'https://example.com/events',
      reconnect: false,
    });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network failure')));

    const errors: Error[] = [];
    transport.onError((e) => errors.push(e));

    transport.connect();

    // Allow microtasks to drain
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(errors).toHaveLength(1);
    expect(errors[0].message).toBe('network failure');

    vi.unstubAllGlobals();
  });

  it('invokes onOpen and onMessage handlers on successful connection', async () => {
    const transport = new SSETransport({
      url: 'https://example.com/events',
      reconnect: false,
    });

    const sseText = 'data: hello\n\ndata: world\n\n';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockSSEResponse(sseText)));

    const opened: boolean[] = [];
    const messages: SSEEvent[] = [];
    transport.onOpen(() => opened.push(true));
    transport.onMessage((evt) => messages.push(evt));

    transport.connect();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(opened).toHaveLength(1);
    expect(messages.map((m) => m.data)).toEqual(['hello', 'world']);

    vi.unstubAllGlobals();
  });

  it('backoffDelay returns exponential values capped at 30 s', () => {
    const transport = new SSETransport({ url: 'https://example.com/events' });

    expect(transport.backoffDelay(0)).toBe(1_000);
    expect(transport.backoffDelay(1)).toBe(2_000);
    expect(transport.backoffDelay(2)).toBe(4_000);
    expect(transport.backoffDelay(3)).toBe(8_000);
    expect(transport.backoffDelay(4)).toBe(16_000);
    expect(transport.backoffDelay(5)).toBe(30_000); // capped
    expect(transport.backoffDelay(10)).toBe(30_000); // still capped
  });

  it('respects maxRetries — backoff is scheduled up to maxRetries times', async () => {
    // We test the retry mechanic by observing that fetch is called at most
    // maxRetries + 1 times (initial + retries) after immediate failures.
    // We use zero-delay backoff by overriding backoffDelay on the instance.
    const transport = new SSETransport({
      url: 'https://example.com/events',
      reconnect: true,
      maxRetries: 2,
    });

    // Make backoff instant so retries fire synchronously in the microtask queue
    (transport as unknown as { backoffDelay: () => number }).backoffDelay = () => 0;

    const mockFetch = vi.fn().mockRejectedValue(new Error('fail'));
    vi.stubGlobal('fetch', mockFetch);

    const errors: Error[] = [];
    transport.onError((e) => errors.push(e));

    transport.connect();

    // Allow all micro + macro tasks to drain (3 rounds = initial + 2 retries)
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 5));
    }

    // fetch should have been called initial + up to maxRetries times = 3
    expect(mockFetch.mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(mockFetch.mock.calls.length).toBeLessThanOrEqual(3);
    // errors should equal number of fetch calls
    expect(errors.length).toEqual(mockFetch.mock.calls.length);

    transport.disconnect();
    vi.unstubAllGlobals();
  }, 15_000);

  it('passes Last-Event-ID header on reconnect after receiving an id', async () => {
    const sseText = 'id: evt-42\ndata: ping\n\n';

    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(mockSSEResponse(sseText))
      .mockResolvedValueOnce(mockSSEResponse('data: next\n\n'));

    vi.stubGlobal('fetch', mockFetch);

    const transport = new SSETransport({
      url: 'https://example.com/events',
      reconnect: false,
    });

    // First connection — drains the stream which contains id: evt-42
    transport.connect();
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Second connection — should send Last-Event-ID: evt-42
    transport.connect();
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(mockFetch).toHaveBeenCalledTimes(2);
    const secondCallHeaders = mockFetch.mock.calls[1][1]?.headers as
      | Record<string, string>
      | undefined;
    expect(secondCallHeaders?.['Last-Event-ID']).toBe('evt-42');

    vi.unstubAllGlobals();
  }, 15_000);
});

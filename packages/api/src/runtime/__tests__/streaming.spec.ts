/**
 * Unit tests for StreamingManager.
 *
 * Verifies SSE formatting, response writing, and disconnect handling.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StreamingManager, type SseEvent, type SseResponse } from '../streaming.js';
import type { ExecuteStreamEvent, ExecuteResult } from '../agent-executor.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeMockResponse(): SseResponse & {
  _written: string[];
  _ended: boolean;
} {
  const _written: string[] = [];
  let _ended = false;

  return {
    _written,
    _ended,
    raw: {
      write: vi.fn((chunk: string) => {
        _written.push(chunk);
        return true;
      }),
      end: vi.fn(() => {
        _ended = true;
      }),
      writable: true,
    },
  };
}

async function* makeAgentEvents(
  events: ExecuteStreamEvent[],
): AsyncGenerator<ExecuteStreamEvent> {
  for (const event of events) {
    yield event;
  }
}

async function* makeSseEvents(
  events: SseEvent[],
): AsyncGenerator<SseEvent> {
  for (const event of events) {
    yield event;
  }
}

const BASE_RESULT: ExecuteResult = {
  content: 'Hello',
  usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
  iterations: 1,
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('StreamingManager', () => {
  let manager: StreamingManager;
  let response: ReturnType<typeof makeMockResponse>;

  beforeEach(() => {
    manager = new StreamingManager();
    response = makeMockResponse();
  });

  describe('formatSseEvent()', () => {
    it('formats a text event correctly', () => {
      const formatted = manager.formatSseEvent({
        event: 'text',
        data: { content: 'Hello' },
      });

      expect(formatted).toBe(
        'event: text\ndata: {"content":"Hello"}\n\n',
      );
    });

    it('formats a done event with complex data', () => {
      const formatted = manager.formatSseEvent({
        event: 'done',
        data: BASE_RESULT,
      });

      expect(formatted).toContain('event: done\n');
      expect(formatted).toContain('"content":"Hello"');
      expect(formatted.endsWith('\n\n')).toBe(true);
    });

    it('formats an error event', () => {
      const formatted = manager.formatSseEvent({
        event: 'error',
        data: { message: 'Something went wrong' },
      });

      expect(formatted).toContain('event: error\n');
      expect(formatted).toContain('Something went wrong');
    });
  });

  describe('streamAgentEvents()', () => {
    it('writes text events to the response', async () => {
      const events: ExecuteStreamEvent[] = [
        { type: 'text', content: 'Hello' },
        { type: 'text', content: ' world' },
        { type: 'done', result: BASE_RESULT },
      ];

      await manager.streamAgentEvents(makeAgentEvents(events), response);

      const written = response._written.join('');
      expect(written).toContain('event: text');
      expect(written).toContain('"Hello"');
      expect(written).toContain('" world"');
    });

    it('writes tool_call_start and tool_call_end events', async () => {
      const events: ExecuteStreamEvent[] = [
        { type: 'tool_call_start', name: 'weather', input: { city: 'London' } },
        { type: 'tool_call_end', name: 'weather', output: { temp: '20C' } },
        { type: 'done', result: BASE_RESULT },
      ];

      await manager.streamAgentEvents(makeAgentEvents(events), response);

      const written = response._written.join('');
      expect(written).toContain('event: tool_call_start');
      expect(written).toContain('event: tool_call_end');
      expect(written).toContain('"weather"');
    });

    it('calls response.raw.end() when stream completes', async () => {
      const events: ExecuteStreamEvent[] = [
        { type: 'done', result: BASE_RESULT },
      ];

      await manager.streamAgentEvents(makeAgentEvents(events), response);

      expect(response.raw.end).toHaveBeenCalledOnce();
    });

    it('writes a done event and stops', async () => {
      const events: ExecuteStreamEvent[] = [
        { type: 'text', content: 'Hi' },
        { type: 'done', result: BASE_RESULT },
        { type: 'text', content: 'After done — should not be written' },
      ];

      await manager.streamAgentEvents(makeAgentEvents(events), response);

      const written = response._written.join('');
      expect(written).not.toContain('After done');
    });

    it('writes an error event and stops', async () => {
      const events: ExecuteStreamEvent[] = [
        { type: 'error', error: new Error('Execution failed') },
      ];

      await manager.streamAgentEvents(makeAgentEvents(events), response);

      const written = response._written.join('');
      expect(written).toContain('event: error');
      expect(written).toContain('Execution failed');
    });

    it('stops writing when AbortSignal is aborted mid-stream', async () => {
      const controller = new AbortController();

      async function* slowEvents(): AsyncGenerator<ExecuteStreamEvent> {
        yield { type: 'text', content: 'First' };
        controller.abort();
        yield { type: 'text', content: 'Second — should be skipped' };
        yield { type: 'done', result: BASE_RESULT };
      }

      await manager.streamAgentEvents(
        slowEvents(),
        response,
        controller.signal,
      );

      const written = response._written.join('');
      expect(written).toContain('First');
      expect(written).not.toContain('Second');
    });

    it('handles stream generator errors gracefully', async () => {
      async function* failingEvents(): AsyncGenerator<ExecuteStreamEvent> {
        yield { type: 'text', content: 'Before error' };
        throw new Error('Generator threw');
      }

      await manager.streamAgentEvents(failingEvents(), response);

      expect(response.raw.end).toHaveBeenCalled();
    });
  });

  describe('streamSse()', () => {
    it('writes all SSE events to the response', async () => {
      const events: SseEvent[] = [
        { event: 'text', data: { content: 'Hello' } },
        { event: 'done', data: { content: 'Final' } },
      ];

      await manager.streamSse(makeSseEvents(events), response);

      expect(response._written).toHaveLength(2);
      expect(response._written[0]).toContain('event: text');
    });

    it('calls response.raw.end() after all events', async () => {
      await manager.streamSse(
        makeSseEvents([{ event: 'done', data: {} }]),
        response,
      );

      expect(response.raw.end).toHaveBeenCalledOnce();
    });
  });
});

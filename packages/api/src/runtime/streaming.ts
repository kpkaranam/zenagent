/**
 * StreamingManager — manages SSE (Server-Sent Events) streaming responses.
 *
 * Writes ExecuteStreamEvents to a Fastify response as SSE, handles client
 * disconnect via an AbortSignal, and flushes buffered chunks.
 */

import { Injectable, Logger } from '@nestjs/common';
import type { ExecuteStreamEvent } from './agent-executor.js';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * A single SSE event to be sent to the client.
 */
export interface SseEvent {
  event: 'text' | 'tool_call_start' | 'tool_call_end' | 'done' | 'error';
  data: unknown;
}

/**
 * Minimal Fastify reply surface needed for SSE streaming.
 */
export interface SseResponse {
  raw: {
    write: (chunk: string) => boolean;
    end: () => void;
    writable?: boolean;
  };
}

// ---------------------------------------------------------------------------
// StreamingManager
// ---------------------------------------------------------------------------

/**
 * StreamingManager converts an AsyncGenerator of ExecuteStreamEvents to
 * an HTTP SSE stream.
 *
 * Protocol:
 *   - Sets Content-Type to text/event-stream.
 *   - Each event is formatted as `event: <type>\ndata: <json>\n\n`.
 *   - When the generator is exhausted or an abort signal fires, the response
 *     is ended cleanly.
 */
@Injectable()
export class StreamingManager {
  private readonly logger = new Logger(StreamingManager.name);

  /**
   * Stream agent execution events to an HTTP response via SSE.
   *
   * @param events   - Async generator of ExecuteStreamEvents from AgentExecutor.
   * @param response - The Fastify reply object.
   * @param signal   - Optional AbortSignal to cancel the stream early.
   */
  async streamAgentEvents(
    events: AsyncGenerator<ExecuteStreamEvent>,
    response: SseResponse,
    signal?: AbortSignal,
  ): Promise<void> {
    // Write SSE headers via raw response.  In NestJS/Fastify the controller
    // sets headers before this method is called; here we just write the body.
    try {
      for await (const event of events) {
        if (signal?.aborted) {
          this.logger.debug('Client disconnected — aborting SSE stream');
          break;
        }

        const sseEvent = this._mapToSseEvent(event);
        const formatted = this.formatSseEvent(sseEvent);

        const canWrite = response.raw.writable !== false;
        if (!canWrite) {
          this.logger.debug('Response no longer writable — stopping SSE stream');
          break;
        }

        response.raw.write(formatted);

        // Stop after emitting the done or error event.
        if (sseEvent.event === 'done' || sseEvent.event === 'error') {
          break;
        }
      }
    } catch (err) {
      this.logger.error(`SSE stream error: ${String(err)}`);

      const errEvent = this.formatSseEvent({
        event: 'error',
        data: { message: err instanceof Error ? err.message : String(err) },
      });

      try {
        response.raw.write(errEvent);
      } catch {
        // Ignore write errors after a stream failure.
      }
    } finally {
      response.raw.end();
    }
  }

  /**
   * Stream an arbitrary async generator of SseEvent objects to an HTTP response.
   *
   * Sets the appropriate Content-Type and Cache-Control headers.
   *
   * @param events   - Async generator producing SseEvent objects.
   * @param response - The Fastify reply object.
   */
  async streamSse(
    events: AsyncGenerator<SseEvent>,
    response: SseResponse,
  ): Promise<void> {
    try {
      for await (const event of events) {
        const line = this.formatSseEvent(event);
        response.raw.write(line);
      }
    } catch (err) {
      this.logger.error(`SSE stream error: ${String(err)}`);
    } finally {
      response.raw.end();
    }
  }

  /**
   * Format a single SSE event as a string per the SSE protocol spec.
   *
   * @param event - The event to format.
   * @returns     The formatted SSE string.
   */
  formatSseEvent(event: SseEvent): string {
    return `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /** Map an ExecuteStreamEvent to an SseEvent. */
  private _mapToSseEvent(event: ExecuteStreamEvent): SseEvent {
    switch (event.type) {
      case 'text':
        return { event: 'text', data: { content: event.content } };

      case 'tool_call_start':
        return {
          event: 'tool_call_start',
          data: { name: event.name, input: event.input },
        };

      case 'tool_call_end':
        return {
          event: 'tool_call_end',
          data: { name: event.name, output: event.output },
        };

      case 'done':
        return { event: 'done', data: event.result };

      case 'error':
        return {
          event: 'error',
          data: { message: event.error.message },
        };
    }
  }
}

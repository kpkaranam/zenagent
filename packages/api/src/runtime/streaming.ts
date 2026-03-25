/**
 * A single SSE event to be sent to the client.
 */
export interface SseEvent {
  event: 'token' | 'tool_call' | 'tool_result' | 'done' | 'error';
  data: unknown;
}

/**
 * Stub StreamingManager class.
 * Manages Server-Sent Events (SSE) and WebSocket streaming of LLM token output.
 *
 * TODO: Implement SSE transport using NestJS/Fastify response stream.
 * TODO: Implement WebSocket transport for bidirectional widget communication.
 * TODO: Integrate with Redis Pub/Sub for horizontal scaling of WS connections.
 */
export class StreamingManager {
  /**
   * Stream an async generator of SSE events to an HTTP response.
   * Sets the appropriate Content-Type and Cache-Control headers.
   *
   * @param events - Async generator producing SseEvent objects.
   * @param response - The Fastify reply object.
   */
  async streamSse(
    events: AsyncGenerator<SseEvent>,
    response: { raw: { write: (chunk: string) => void; end: () => void } },
  ): Promise<void> {
    // TODO: implement proper SSE streaming
    for await (const event of events) {
      const line = `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
      response.raw.write(line);
    }
    response.raw.end();
  }

  /**
   * Format a single SSE event as a string per the SSE protocol.
   */
  formatSseEvent(event: SseEvent): string {
    return `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
  }
}

/**
 * k6 load test — SSE streaming endpoint
 *
 * Tests POST /v1/conversations/:id/stream which returns a Server-Sent Events
 * response.  Because k6 does not have a native SSE client, we open the
 * connection with http.post and capture the raw response body so we can
 * measure:
 *   - Time to first byte (TTFB) — latency until the stream starts
 *   - Total stream duration — wall-clock time to receive [DONE]
 *
 * Configuration:
 *   20 VUs for 3 minutes
 *
 * Thresholds:
 *   - TTFB p95 < 1500 ms
 *   - http_req_failed rate < 1 %
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';
import { BASE_URL, AGENT_ID, AUTH_HEADERS } from '../config.js';

// Custom metrics
const streamTTFB          = new Trend('stream_ttfb_ms',           true);
const streamTotalDuration = new Trend('stream_total_duration_ms', true);
const streamErrors        = new Rate('stream_error_rate');

export const options = {
  vus: 20,
  duration: '3m',
  thresholds: {
    // Primary NFR: time to first byte p95 < 1500 ms
    stream_ttfb_ms: ['p(95)<1500'],
    // Total request duration (full stream) p95 < 10 s
    http_req_duration: ['p(95)<10000'],
    http_req_failed: ['rate<0.01'],
    stream_error_rate: ['rate<0.01'],
  },
};

/**
 * Creates a conversation used for streaming tests.
 */
function createConversation() {
  const res = http.post(
    `${BASE_URL}/v1/conversations`,
    JSON.stringify({ agentId: AGENT_ID, channel: 'web' }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/conversations (setup)' } },
  );

  if (res.status !== 201) {
    return null;
  }

  try {
    return JSON.parse(res.body).id;
  } catch {
    return null;
  }
}

export default function () {
  // Arrange: create a fresh conversation
  const conversationId = createConversation();
  if (!conversationId) {
    streamErrors.add(1);
    sleep(1);
    return;
  }

  // Act: send a streaming request
  // k6 captures the full response body after the stream ends, so:
  //   - res.timings.waiting  = TTFB (ms until first byte arrives from the server)
  //   - res.timings.duration = total round-trip including body transfer
  const streamStart = Date.now();

  const res = http.post(
    `${BASE_URL}/v1/conversations/${conversationId}/stream`,
    JSON.stringify({ content: 'Tell me a short story about a robot learning to paint.' }),
    {
      headers: {
        ...AUTH_HEADERS,
        Accept: 'text/event-stream',
      },
      tags: { name: 'POST /v1/conversations/:id/stream' },
      // Allow up to 30 seconds for the full stream to complete
      timeout: '30s',
    },
  );

  const totalDuration = Date.now() - streamStart;

  // Record TTFB from k6's built-in timing (waiting = time until first byte)
  streamTTFB.add(res.timings.waiting);
  streamTotalDuration.add(totalDuration);

  // Assert: validate the stream response
  const ok = check(res, {
    'stream: status 200': (r) => r.status === 200,
    'stream: content-type is event-stream': (r) =>
      (r.headers['Content-Type'] || '').includes('text/event-stream'),
    'stream: body contains data: events': (r) =>
      typeof r.body === 'string' && r.body.includes('data:'),
    'stream: body contains [DONE] marker': (r) =>
      typeof r.body === 'string' && r.body.includes('[DONE]'),
  });

  streamErrors.add(ok ? 0 : 1);

  sleep(1);
}

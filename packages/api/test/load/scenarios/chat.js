/**
 * k6 load test — Chat endpoint
 *
 * Scenario:
 *   Each virtual user (VU) creates a conversation then sends 5 sequential
 *   messages, verifying that each response is well-formed.
 *
 * Stages (ramp up 10 → 50 → 100 VUs over 5 minutes):
 *   0:00 – 1:00  ramp from  0 to  10 VUs
 *   1:00 – 2:30  ramp from 10 to  50 VUs
 *   2:30 – 4:00  ramp from 50 to 100 VUs
 *   4:00 – 5:00  hold at 100 VUs
 *   5:00 – 5:30  ramp down to 0 VUs
 *
 * Thresholds:
 *   - p95 response time < 2000 ms
 *   - http_req_failed rate < 1 %
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';
import { BASE_URL, AGENT_ID, AUTH_HEADERS } from '../config.js';

// Custom metrics
const sendMessageDuration = new Trend('chat_send_message_duration', true);
const createConversationDuration = new Trend('chat_create_conversation_duration', true);
const messageErrorRate = new Rate('chat_message_errors');

export const options = {
  stages: [
    { duration: '1m',   target: 10  },
    { duration: '1m30s', target: 50 },
    { duration: '1m30s', target: 100 },
    { duration: '1m',   target: 100 },
    { duration: '30s',  target: 0   },
  ],
  thresholds: {
    // Overall p95 must be under 2 seconds
    http_req_duration: ['p(95)<2000'],
    // Less than 1 % of all requests may fail
    http_req_failed: ['rate<0.01'],
    // Custom metric thresholds
    chat_send_message_duration: ['p(95)<2000'],
    chat_message_errors: ['rate<0.01'],
  },
};

/**
 * Creates a new conversation and returns its id.
 * Returns null on failure so the VU can skip gracefully.
 */
function createConversation() {
  const payload = JSON.stringify({
    agentId: AGENT_ID,
    channel: 'web',
    metadata: { loadTest: true },
  });

  const res = http.post(`${BASE_URL}/v1/conversations`, payload, {
    headers: AUTH_HEADERS,
    tags: { name: 'POST /v1/conversations' },
  });

  createConversationDuration.add(res.timings.duration);

  const ok = check(res, {
    'create conversation: status 201': (r) => r.status === 201,
    'create conversation: has id': (r) => {
      try {
        return !!JSON.parse(r.body).id;
      } catch {
        return false;
      }
    },
  });

  if (!ok) {
    messageErrorRate.add(1);
    return null;
  }

  messageErrorRate.add(0);
  return JSON.parse(res.body).id;
}

/**
 * Sends a single message to an existing conversation.
 */
function sendMessage(conversationId, messageIndex) {
  const payload = JSON.stringify({
    content: `Load test message ${messageIndex}: What can you help me with today?`,
  });

  const res = http.post(
    `${BASE_URL}/v1/conversations/${conversationId}/messages`,
    payload,
    {
      headers: AUTH_HEADERS,
      tags: { name: 'POST /v1/conversations/:id/messages' },
    },
  );

  sendMessageDuration.add(res.timings.duration);

  const ok = check(res, {
    'send message: status 200': (r) => r.status === 200,
    'send message: has content': (r) => {
      try {
        const body = JSON.parse(r.body);
        return typeof body.content === 'string' || typeof body.message === 'object';
      } catch {
        return false;
      }
    },
  });

  messageErrorRate.add(ok ? 0 : 1);
  return ok;
}

export default function () {
  // Arrange: create a fresh conversation for this VU iteration
  const conversationId = createConversation();
  if (!conversationId) {
    sleep(1);
    return;
  }

  // Act: send 5 messages in sequence, pausing briefly between each
  for (let i = 1; i <= 5; i++) {
    sendMessage(conversationId, i);
    // Brief pause between messages to simulate realistic typing cadence
    sleep(0.5);
  }

  // Small think time between iterations
  sleep(1);
}

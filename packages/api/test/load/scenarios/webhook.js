/**
 * k6 load test — Webhook receiver burst load
 *
 * Tests POST /hooks/:agentId/:triggerName simulating a burst of inbound
 * webhook calls from external systems.  Each request is signed with a
 * HMAC-SHA256 signature in the `X-ZenAgent-Signature` header.
 *
 * Note: k6 does not ship with a native HMAC-SHA256 implementation.  We use
 * the k6 `crypto` module (available from k6 v0.42+).  For environments
 * running older k6 versions the WEBHOOK_SKIP_HMAC env var can be set to
 * "true" to send unsigned requests (which the server will reject with 401 —
 * use only against a stub that skips signature verification).
 *
 * Configuration:
 *   100 VUs for 2 minutes (burst traffic pattern)
 *
 * Thresholds:
 *   - p95 < 500 ms
 *   - error rate < 0.1 %
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';
import crypto from 'k6/crypto';
import { BASE_URL, AGENT_ID, WEBHOOK_SECRET } from '../config.js';

// Custom metrics
const webhookDuration   = new Trend('webhook_duration_ms', true);
const webhookErrorRate  = new Rate('webhook_error_rate');

export const options = {
  vus: 100,
  duration: '2m',
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.001'],
    webhook_error_rate: ['rate<0.001'],
  },
};

/**
 * Generates an HMAC-SHA256 hex signature for the given payload string.
 * Uses the shared secret configured via WEBHOOK_SECRET env var.
 *
 * @param {string} rawBody - The serialised JSON string to sign.
 * @returns {string} Hex-encoded HMAC-SHA256 digest.
 */
function signPayload(rawBody) {
  const hmac = crypto.createHMAC('sha256', WEBHOOK_SECRET);
  hmac.update(rawBody);
  return hmac.digest('hex');
}

/**
 * Builds a realistic webhook payload for the given iteration.
 */
function buildPayload(iteration) {
  return {
    event: 'user.action',
    timestamp: new Date().toISOString(),
    iteration,
    data: {
      userId: `user-${Math.floor(Math.random() * 10000)}`,
      action: 'form_submitted',
      formId: `form-${Math.floor(Math.random() * 100)}`,
    },
  };
}

export default function () {
  const triggerName = 'form-submitted';
  const payload = buildPayload(__ITER);
  const rawBody = JSON.stringify(payload);
  const signature = signPayload(rawBody);

  const res = http.post(
    `${BASE_URL}/hooks/${AGENT_ID}/${triggerName}`,
    rawBody,
    {
      headers: {
        'Content-Type': 'application/json',
        'X-ZenAgent-Signature': signature,
      },
      tags: { name: 'POST /hooks/:agentId/:triggerName' },
    },
  );

  webhookDuration.add(res.timings.duration);

  const ok = check(res, {
    'webhook: status 202': (r) => r.status === 202,
    'webhook: received true': (r) => {
      try {
        return JSON.parse(r.body).received === true;
      } catch {
        return false;
      }
    },
    'webhook: has eventId': (r) => {
      try {
        return !!JSON.parse(r.body).eventId;
      } catch {
        return false;
      }
    },
  });

  webhookErrorRate.add(ok ? 0 : 1);

  // No think time — this is a burst scenario
  sleep(0);
}

/**
 * Shared k6 load test configuration for ZenAgent API.
 *
 * Override defaults via environment variables when running against staging or
 * production-like environments:
 *
 *   BASE_URL=https://api.staging.zenagent.io \
 *   API_KEY=sk_live_xxx \
 *   AGENT_ID=<uuid> \
 *   k6 run scenarios/chat.js
 */

export const BASE_URL = __ENV.BASE_URL || 'http://localhost:3001';
export const API_KEY = __ENV.API_KEY || 'test-api-key';
export const AGENT_ID = __ENV.AGENT_ID || 'test-agent-id';
export const KB_ID = __ENV.KB_ID || 'test-kb-id';
export const WEBHOOK_SECRET = __ENV.WEBHOOK_SECRET || 'test-webhook-secret';

/**
 * Common HTTP headers used by all authenticated requests.
 */
export const AUTH_HEADERS = {
  Authorization: `Bearer ${API_KEY}`,
  'Content-Type': 'application/json',
};

/**
 * Default check options reused across scenarios.
 */
export const DEFAULT_CHECK_TAGS = { env: __ENV.ENV || 'local' };

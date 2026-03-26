/**
 * k6 load test — Agent API CRUD mix
 *
 * Simulates realistic read-heavy traffic on the agents and conversations
 * management endpoints with the following weighted distribution:
 *
 *   40 % — GET  /v1/agents             (list agents)
 *   30 % — GET  /v1/agents/:id         (get agent)
 *   10 % — POST /v1/agents             (create agent)
 *   10 % — PATCH /v1/agents/:id        (update agent)
 *   10 % — GET  /v1/conversations       (list conversations)
 *
 * Configuration:
 *   50 VUs for 3 minutes
 *
 * Thresholds:
 *   - p95 < 500 ms
 *   - p99 < 1000 ms
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate, Counter } from 'k6/metrics';
import { BASE_URL, AGENT_ID, AUTH_HEADERS } from '../config.js';

// Custom metrics per operation type
const listAgentsDuration   = new Trend('crud_list_agents_duration',   true);
const getAgentDuration     = new Trend('crud_get_agent_duration',     true);
const createAgentDuration  = new Trend('crud_create_agent_duration',  true);
const updateAgentDuration  = new Trend('crud_update_agent_duration',  true);
const listConvsDuration    = new Trend('crud_list_conversations_duration', true);
const crudErrors           = new Rate('crud_error_rate');
const agentsCreated        = new Counter('crud_agents_created');

export const options = {
  vus: 50,
  duration: '3m',
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    http_req_failed: ['rate<0.01'],
    crud_error_rate: ['rate<0.01'],
  },
};

// Track IDs created during the test so update calls have a valid target
const createdAgentIds = [];

function listAgents() {
  const res = http.get(`${BASE_URL}/v1/agents?page=1&perPage=20`, {
    headers: AUTH_HEADERS,
    tags: { name: 'GET /v1/agents' },
  });

  listAgentsDuration.add(res.timings.duration);

  const ok = check(res, {
    'list agents: status 200': (r) => r.status === 200,
    'list agents: has data array': (r) => {
      try {
        const body = JSON.parse(r.body);
        return Array.isArray(body.data) || Array.isArray(body);
      } catch {
        return false;
      }
    },
  });

  crudErrors.add(ok ? 0 : 1);
}

function getAgent() {
  // Use configured agent id or one we created, whichever is available
  const id = createdAgentIds.length > 0
    ? createdAgentIds[Math.floor(Math.random() * createdAgentIds.length)]
    : AGENT_ID;

  const res = http.get(`${BASE_URL}/v1/agents/${id}`, {
    headers: AUTH_HEADERS,
    tags: { name: 'GET /v1/agents/:id' },
  });

  getAgentDuration.add(res.timings.duration);

  // A 404 is acceptable when agent doesn't exist in the test environment
  const ok = check(res, {
    'get agent: status 200 or 404': (r) => r.status === 200 || r.status === 404,
  });

  crudErrors.add(ok ? 0 : 1);
}

function createAgent() {
  const uniqueName = `load-test-agent-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const payload = JSON.stringify({
    name: uniqueName,
    description: 'Ephemeral agent created by k6 load test',
    config: {
      model: 'gpt-4o-mini',
      systemPrompt: 'You are a helpful assistant.',
      temperature: 0.7,
    },
  });

  const res = http.post(`${BASE_URL}/v1/agents`, payload, {
    headers: AUTH_HEADERS,
    tags: { name: 'POST /v1/agents' },
  });

  createAgentDuration.add(res.timings.duration);

  const ok = check(res, {
    'create agent: status 201': (r) => r.status === 201,
    'create agent: has id': (r) => {
      try {
        return !!JSON.parse(r.body).id;
      } catch {
        return false;
      }
    },
  });

  if (ok) {
    try {
      const id = JSON.parse(res.body).id;
      createdAgentIds.push(id);
      agentsCreated.add(1);
    } catch {
      // ignore parse errors
    }
  }

  crudErrors.add(ok ? 0 : 1);
}

function updateAgent() {
  const id = createdAgentIds.length > 0
    ? createdAgentIds[Math.floor(Math.random() * createdAgentIds.length)]
    : AGENT_ID;

  const payload = JSON.stringify({
    description: `Updated at ${new Date().toISOString()} by k6 load test`,
  });

  const res = http.patch(`${BASE_URL}/v1/agents/${id}`, payload, {
    headers: AUTH_HEADERS,
    tags: { name: 'PATCH /v1/agents/:id' },
  });

  updateAgentDuration.add(res.timings.duration);

  const ok = check(res, {
    'update agent: status 200 or 404': (r) => r.status === 200 || r.status === 404,
  });

  crudErrors.add(ok ? 0 : 1);
}

function listConversations() {
  const res = http.get(`${BASE_URL}/v1/conversations?agentId=${AGENT_ID}&page=1&perPage=20`, {
    headers: AUTH_HEADERS,
    tags: { name: 'GET /v1/conversations' },
  });

  listConvsDuration.add(res.timings.duration);

  const ok = check(res, {
    'list conversations: status 200': (r) => r.status === 200,
  });

  crudErrors.add(ok ? 0 : 1);
}

export default function () {
  // Weighted random selection based on the specified distribution
  const roll = Math.random();

  if (roll < 0.40) {
    listAgents();
  } else if (roll < 0.70) {
    getAgent();
  } else if (roll < 0.80) {
    createAgent();
  } else if (roll < 0.90) {
    updateAgent();
  } else {
    listConversations();
  }

  // Short think time between requests
  sleep(Math.random() * 0.5 + 0.1);
}

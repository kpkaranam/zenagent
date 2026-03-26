/**
 * k6 load test — Knowledge base search endpoint
 *
 * Tests POST /v1/knowledge-bases/:id/search which performs a vector
 * similarity search over indexed documents.  This endpoint is expensive
 * because it calls an embedding model and queries a vector store.
 *
 * Configuration:
 *   30 VUs for 3 minutes
 *
 * Thresholds:
 *   - p95 < 1000 ms
 *   - http_req_failed rate < 1 %
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';
import { BASE_URL, KB_ID, AUTH_HEADERS } from '../config.js';

// Custom metrics
const kbSearchDuration = new Trend('kb_search_duration_ms', true);
const kbSearchErrors   = new Rate('kb_search_error_rate');

// Representative search queries that cover a range of query lengths
const SAMPLE_QUERIES = [
  'How do I reset my password?',
  'What are the pricing plans available?',
  'Explain the refund policy',
  'How can I integrate the API with my application?',
  'What file formats are supported for document upload?',
  'Can I export my data?',
  'How do I invite team members to my workspace?',
  'What is the maximum file size for uploads?',
  'How do I configure SSO?',
  'What are the rate limits for the API?',
];

export const options = {
  vus: 30,
  duration: '3m',
  thresholds: {
    http_req_duration: ['p(95)<1000'],
    http_req_failed: ['rate<0.01'],
    kb_search_duration_ms: ['p(95)<1000'],
    kb_search_error_rate: ['rate<0.01'],
  },
};

export default function () {
  // Pick a random query from the sample set
  const query = SAMPLE_QUERIES[Math.floor(Math.random() * SAMPLE_QUERIES.length)];

  const payload = JSON.stringify({
    query,
    topK: 5,
    minScore: 0.5,
  });

  const res = http.post(
    `${BASE_URL}/v1/knowledge-bases/${KB_ID}/search`,
    payload,
    {
      headers: AUTH_HEADERS,
      tags: { name: 'POST /v1/knowledge-bases/:id/search' },
    },
  );

  kbSearchDuration.add(res.timings.duration);

  const ok = check(res, {
    'kb search: status 200': (r) => r.status === 200,
    'kb search: has data array': (r) => {
      try {
        return Array.isArray(JSON.parse(r.body).data);
      } catch {
        return false;
      }
    },
    'kb search: results are scored': (r) => {
      try {
        const results = JSON.parse(r.body).data;
        // Either empty (no indexed docs) or each result has a score
        return results.length === 0 || typeof results[0].score === 'number';
      } catch {
        return false;
      }
    },
  });

  kbSearchErrors.add(ok ? 0 : 1);

  // Short think time between searches
  sleep(Math.random() * 0.3 + 0.1);
}

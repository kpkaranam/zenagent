# ZenAgent API — k6 Load Tests

This directory contains [k6](https://k6.io/) load test scripts for all major
ZenAgent API endpoints.

---

## Prerequisites

1. **Install k6** (v0.42 or newer required for `k6/crypto` module):

   ```bash
   # macOS
   brew install k6

   # Linux (Debian/Ubuntu)
   sudo gpg -k
   sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg \
     --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
   echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" \
     | sudo tee /etc/apt/sources.list.d/k6.list
   sudo apt-get update && sudo apt-get install k6

   # Windows (via Chocolatey)
   choco install k6
   ```

   Verify: `k6 version`

2. **A running ZenAgent API server** — see `packages/api/README.md`.

---

## Running Against the Local Dev Server

Start the API server first:

```bash
cd packages/api
npm run start:dev
```

Then in a separate terminal, run individual scenarios:

```bash
# From packages/api/test/load/
k6 run scenarios/chat.js
k6 run scenarios/api-crud.js
k6 run scenarios/stream.js
k6 run scenarios/webhook.js
k6 run scenarios/knowledge-base.js
```

Or run the full suite at once:

```bash
chmod +x run-all.sh
./run-all.sh
```

Or use the npm script (runs the chat scenario):

```bash
cd packages/api
npm run test:load
```

---

## Running Against Staging

Override the default `BASE_URL` and credentials via environment variables:

```bash
BASE_URL=https://api.staging.zenagent.io \
API_KEY=sk_live_your_staging_key \
AGENT_ID=<uuid-of-a-deployed-agent> \
KB_ID=<uuid-of-a-knowledge-base> \
WEBHOOK_SECRET=<hmac-secret-for-webhook-endpoint> \
./run-all.sh
```

Available environment variables:

| Variable         | Default                    | Description                                    |
|------------------|----------------------------|------------------------------------------------|
| `BASE_URL`       | `http://localhost:3001`    | API base URL (no trailing slash)               |
| `API_KEY`        | `test-api-key`             | Bearer token / API key for authenticated routes|
| `AGENT_ID`       | `test-agent-id`            | Agent UUID used by chat, stream, and CRUD tests|
| `KB_ID`          | `test-kb-id`               | Knowledge base UUID for search test            |
| `WEBHOOK_SECRET` | `test-webhook-secret`      | HMAC-SHA256 secret for webhook signature       |
| `ENV`            | `local`                    | Tag applied to all metrics for grouping        |

---

## Scenarios

| File                       | Endpoint(s)                                   | VUs        | Duration     |
|----------------------------|-----------------------------------------------|------------|--------------|
| `scenarios/chat.js`        | `POST /v1/conversations/:id/messages`          | 10–100     | 5 min ramp   |
| `scenarios/api-crud.js`    | `GET/POST/PATCH /v1/agents`, `GET /v1/conversations` | 50 | 3 min        |
| `scenarios/stream.js`      | `POST /v1/conversations/:id/stream`            | 20         | 3 min        |
| `scenarios/webhook.js`     | `POST /hooks/:agentId/:triggerName`            | 100        | 2 min (burst)|
| `scenarios/knowledge-base.js` | `POST /v1/knowledge-bases/:id/search`       | 30         | 3 min        |

---

## Interpreting Results

k6 prints a summary table at the end of each run.  Key columns:

- **`http_req_duration`** — End-to-end request latency. Look at `p(95)` and
  `p(99)` columns. Values above the threshold turn red and fail the test.
- **`http_req_failed`** — Fraction of requests that received a network error
  or a status >= 400. Should be < 1 % (< 0.1 % for webhooks).
- **Custom trends** (e.g. `chat_send_message_duration`) — Per-operation
  breakdowns that help pinpoint which specific endpoint is slow.
- **`checks`** — Percentage of assertions that passed.  Aim for 100 %.

A run **passes** when all defined thresholds are satisfied (exit code 0).
A run **fails** when any threshold is breached (exit code non-zero), which
also causes `run-all.sh` to stop and report an error.

---

## NFR Targets (from PRD)

| Endpoint category          | p95 target | p99 target | Error rate |
|----------------------------|-----------|-----------|------------|
| Chat messages              | < 2000 ms | —         | < 1 %      |
| Agent CRUD reads           | < 500 ms  | < 1000 ms | < 1 %      |
| Agent CRUD writes          | < 500 ms  | < 1000 ms | < 1 %      |
| SSE streaming (TTFB)       | < 1500 ms | —         | < 1 %      |
| Webhook receiver           | < 500 ms  | —         | < 0.1 %    |
| Knowledge base search      | < 1000 ms | —         | < 1 %      |

---

## Tips

- Run load tests in a dedicated environment to avoid impacting other users.
- Pre-seed the database with test agents and knowledge bases before running.
- Use `k6 run --out json=results.json scenarios/chat.js` to export raw
  metrics for post-processing or dashboards.
- Integrate with Grafana + InfluxDB for real-time dashboards:
  `k6 run --out influxdb=http://localhost:8086/k6 scenarios/chat.js`

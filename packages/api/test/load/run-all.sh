#!/bin/bash
# run-all.sh — Run all ZenAgent k6 load test scenarios sequentially.
#
# Usage:
#   ./run-all.sh
#
# Environment variables (all optional, defaults shown):
#   BASE_URL         http://localhost:3001
#   API_KEY          test-api-key
#   AGENT_ID         test-agent-id
#   KB_ID            test-kb-id
#   WEBHOOK_SECRET   test-webhook-secret
#   ENV              local
#
# Pass environment variables inline:
#   BASE_URL=https://api.staging.zenagent.io API_KEY=sk_live_xxx ./run-all.sh
#
# Exit behaviour:
#   The script exits immediately if any scenario exits with a non-zero code
#   (i.e. if any threshold is breached).  Remove `set -e` to collect all
#   results regardless of failures.

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Colour helpers
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No colour

run_scenario() {
  local name="$1"
  local file="$2"
  echo ""
  echo -e "${YELLOW}==> Running scenario: ${name}${NC}"
  k6 run "${SCRIPT_DIR}/scenarios/${file}"
  echo -e "${GREEN}==> Scenario passed: ${name}${NC}"
}

echo ""
echo "========================================"
echo "  ZenAgent API — k6 Load Test Suite"
echo "  Target: ${BASE_URL:-http://localhost:3001}"
echo "========================================"

run_scenario "Chat (POST /v1/conversations/:id/messages)"   "chat.js"
run_scenario "API CRUD mix (agents + conversations)"        "api-crud.js"
run_scenario "SSE Streaming (POST /v1/conversations/:id/stream)" "stream.js"
run_scenario "Webhook burst (POST /hooks/:agentId/:triggerName)" "webhook.js"
run_scenario "Knowledge base search (POST /v1/knowledge-bases/:id/search)" "knowledge-base.js"

echo ""
echo -e "${GREEN}========================================"
echo "  All load tests complete."
echo -e "========================================${NC}"

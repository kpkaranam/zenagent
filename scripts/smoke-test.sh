#!/bin/bash
# smoke-test.sh — Basic post-deploy smoke tests for the ZenAgent API.
#
# Usage:
#   ./scripts/smoke-test.sh [BASE_URL]
#
# Examples:
#   ./scripts/smoke-test.sh                              # defaults to http://localhost:3001
#   ./scripts/smoke-test.sh https://api.staging.zenagent.io
#   ./scripts/smoke-test.sh https://api.zenagent.io
#
# Exit codes:
#   0  All checks passed
#   1  One or more checks failed

set -euo pipefail

BASE_URL="${1:-http://localhost:3001}"
PASS=0
FAIL=0

# Colour helpers (disabled when not a terminal)
if [ -t 1 ]; then
  GREEN="\033[0;32m"; RED="\033[0;31m"; YELLOW="\033[0;33m"; RESET="\033[0m"
else
  GREEN=""; RED=""; YELLOW=""; RESET=""
fi

ok()   { echo -e "${GREEN}[PASS]${RESET} $1"; PASS=$((PASS + 1)); }
fail() { echo -e "${RED}[FAIL]${RESET} $1"; FAIL=$((FAIL + 1)); }
info() { echo -e "${YELLOW}[INFO]${RESET} $1"; }

# ---------------------------------------------------------------------------
# Helper: send an HTTP request and return the status code.
# ---------------------------------------------------------------------------
http_status() {
  curl --silent --output /dev/null --write-out "%{http_code}" \
    --max-time 10 "$@"
}

# ---------------------------------------------------------------------------
echo ""
info "Running smoke tests against ${BASE_URL}"
echo "---------------------------------------------------"

# ── 1. Health check ──────────────────────────────────────────────────────────
info "1/5  Health endpoint"
STATUS=$(http_status "${BASE_URL}/v1/health")
if [ "${STATUS}" = "200" ]; then
  ok "GET /v1/health → ${STATUS}"
else
  fail "GET /v1/health → ${STATUS} (expected 200)"
fi

# ── 2. OpenAPI / docs endpoint ───────────────────────────────────────────────
info "2/5  OpenAPI docs endpoint"
STATUS=$(http_status "${BASE_URL}/v1/docs")
if [ "${STATUS}" = "200" ] || [ "${STATUS}" = "301" ] || [ "${STATUS}" = "302" ]; then
  ok "GET /v1/docs → ${STATUS}"
else
  fail "GET /v1/docs → ${STATUS} (expected 200/301/302)"
fi

# ── 3. Unauthenticated request returns 401, not 500 ─────────────────────────
info "3/5  Auth guard (agents endpoint without token)"
STATUS=$(http_status "${BASE_URL}/v1/agents")
if [ "${STATUS}" = "401" ] || [ "${STATUS}" = "403" ]; then
  ok "GET /v1/agents (no auth) → ${STATUS}"
else
  fail "GET /v1/agents (no auth) → ${STATUS} (expected 401 or 403)"
fi

# ── 4. Readiness probe ───────────────────────────────────────────────────────
info "4/5  Readiness probe"
STATUS=$(http_status "${BASE_URL}/v1/health/ready")
if [ "${STATUS}" = "200" ] || [ "${STATUS}" = "204" ]; then
  ok "GET /v1/health/ready → ${STATUS}"
else
  fail "GET /v1/health/ready → ${STATUS} (expected 200 or 204)"
fi

# ── 5. Response-time guard (health should respond < 2 s) ────────────────────
info "5/5  Response time"
ELAPSED=$(curl --silent --output /dev/null \
  --write-out "%{time_total}" \
  --max-time 5 "${BASE_URL}/v1/health" || echo "timeout")
if [ "${ELAPSED}" = "timeout" ]; then
  fail "GET /v1/health timed out (> 5 s)"
else
  # Use awk for floating-point comparison (bash doesn't support it natively)
  SLOW=$(awk "BEGIN { print (${ELAPSED} > 2.0) }")
  if [ "${SLOW}" = "1" ]; then
    fail "GET /v1/health took ${ELAPSED}s (> 2 s threshold)"
  else
    ok "GET /v1/health responded in ${ELAPSED}s"
  fi
fi

# ---------------------------------------------------------------------------
echo "---------------------------------------------------"
echo -e "Results: ${GREEN}${PASS} passed${RESET}, ${RED}${FAIL} failed${RESET}"
echo ""

if [ "${FAIL}" -gt 0 ]; then
  echo -e "${RED}Smoke tests FAILED. Deployment should be rolled back.${RESET}"
  exit 1
fi

echo -e "${GREEN}All smoke tests passed.${RESET}"
exit 0

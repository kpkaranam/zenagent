#!/bin/bash
# deploy.sh — Manual deployment helper for ZenAgent.
#
# Usage:
#   ./scripts/deploy.sh <version> [environment]
#
# Arguments:
#   version      Required. Semantic version tag, e.g. "1.2.3" or a Git SHA.
#   environment  Optional. "staging" (default) or "production".
#
# Prerequisites:
#   - Docker + Docker Compose v2 installed locally
#   - AWS CLI configured (for ECR push / ECS deploy)
#   - GHCR_TOKEN or AWS credentials set in the environment
#
# Exit codes:
#   0  Deploy succeeded
#   1  Deploy failed

set -euo pipefail

# ---------------------------------------------------------------------------
# Arguments
# ---------------------------------------------------------------------------
VERSION="${1:-}"
if [ -z "${VERSION}" ]; then
  echo "ERROR: version argument is required."
  echo "Usage: $0 <version> [staging|production]"
  exit 1
fi

ENVIRONMENT="${2:-staging}"
if [ "${ENVIRONMENT}" != "staging" ] && [ "${ENVIRONMENT}" != "production" ]; then
  echo "ERROR: environment must be 'staging' or 'production'."
  exit 1
fi

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
REGISTRY="${REGISTRY:-ghcr.io/zenagent}"
API_IMAGE="${REGISTRY}/zenagent-api"
WEB_IMAGE="${REGISTRY}/zenagent-web"
API_TAG="${API_IMAGE}:${VERSION}"
WEB_TAG="${WEB_IMAGE}:${VERSION}"

echo "========================================================"
echo "  Deploying ZenAgent v${VERSION} → ${ENVIRONMENT}"
echo "========================================================"

# ---------------------------------------------------------------------------
# Step 1: Build Docker images
# ---------------------------------------------------------------------------
echo ""
echo "[1/5] Building Docker images..."
docker build \
  --file Dockerfile.api \
  --tag "${API_TAG}" \
  --tag "${API_IMAGE}:latest" \
  .

docker build \
  --file Dockerfile.web \
  --tag "${WEB_TAG}" \
  --tag "${WEB_IMAGE}:latest" \
  .

echo "      Built: ${API_TAG}"
echo "      Built: ${WEB_TAG}"

# ---------------------------------------------------------------------------
# Step 2: Push images to registry
# ---------------------------------------------------------------------------
echo ""
echo "[2/5] Pushing images to registry..."
docker push "${API_TAG}"
docker push "${WEB_TAG}"
if [ "${ENVIRONMENT}" = "staging" ]; then
  # :latest alias only for staging
  docker push "${API_IMAGE}:latest"
  docker push "${WEB_IMAGE}:latest"
fi
echo "      Push complete."

# ---------------------------------------------------------------------------
# Step 3: Deploy
# ---------------------------------------------------------------------------
echo ""
echo "[3/5] Deploying to ${ENVIRONMENT}..."

if [ "${ENVIRONMENT}" = "staging" ]; then
  # Staging: docker compose rolling update on the staging host
  # Requires SSH access or a remote Docker context to be configured.
  API_IMAGE="${API_TAG}" WEB_IMAGE="${WEB_TAG}" \
    docker compose --file docker-compose.staging.yml pull
  API_IMAGE="${API_TAG}" WEB_IMAGE="${WEB_TAG}" \
    docker compose --file docker-compose.staging.yml up --detach --remove-orphans
  echo "      Staging containers updated."
else
  # Production: update ECS task definitions + trigger rolling deploy.
  # TODO: Replace with actual ECS task-definition update commands once
  #       infrastructure is provisioned. See infrastructure/terraform/ecs.tf.
  echo "      [TODO] Update ECS task definition for ${API_TAG} and trigger rolling deploy."
  echo "      Run: aws ecs update-service --cluster zenagent-production \\"
  echo "                                   --service zenagent-api-production \\"
  echo "                                   --force-new-deployment"
fi

# ---------------------------------------------------------------------------
# Step 4: Wait for health
# ---------------------------------------------------------------------------
echo ""
echo "[4/5] Waiting for services to become healthy..."
sleep 10  # Give containers/ECS a moment to start

if [ "${ENVIRONMENT}" = "staging" ]; then
  API_BASE="http://localhost:3001"
else
  API_BASE="https://api.zenagent.io"
fi

for i in $(seq 1 10); do
  STATUS=$(curl --silent --output /dev/null --write-out "%{http_code}" \
    --max-time 5 "${API_BASE}/v1/health" || echo "000")
  if [ "${STATUS}" = "200" ]; then
    echo "      Health check passed (attempt ${i})."
    break
  fi
  echo "      Attempt ${i}/10: HTTP ${STATUS}. Retrying in 10s..."
  sleep 10
  if [ "${i}" = "10" ]; then
    echo "ERROR: Health check failed after 10 attempts. Deployment may need rollback."
    exit 1
  fi
done

# ---------------------------------------------------------------------------
# Step 5: Smoke tests
# ---------------------------------------------------------------------------
echo ""
echo "[5/5] Running smoke tests..."
bash "$(dirname "$0")/smoke-test.sh" "${API_BASE}"

# ---------------------------------------------------------------------------
echo ""
echo "========================================================"
echo "  Deploy of v${VERSION} to ${ENVIRONMENT} COMPLETE"
echo "========================================================"
exit 0

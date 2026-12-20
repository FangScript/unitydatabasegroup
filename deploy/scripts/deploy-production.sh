#!/usr/bin/env bash
set -Eeuo pipefail

trap 'rc=$?; echo "[deploy] ERROR: command failed at line ${LINENO} (exit=${rc}): ${BASH_COMMAND}" >&2' ERR

TARGET_IMAGE="${1:?Usage: deploy-production.sh <target-image> [is-rollback]}"
IS_ROLLBACK="${2:-false}"

APP_DIR="${UNITY_APP_DIR:-/opt/unity/app}"
ENV_FILE="${UNITY_ENV_FILE:-.env.production}"
COMPOSE_FILE="${UNITY_COMPOSE_FILE:-deploy/compose/compose.production.yml}"
LETSENCRYPT_DIR="${UNITY_LETSENCRYPT_DIR:-/etc/letsencrypt}"
CERTBOT_WEBROOT="${UNITY_CERTBOT_WEBROOT:-/var/www/certbot}"
PUBLIC_DOMAIN="${UNITY_PUBLIC_DOMAIN:-unitydatabasegroup.com}"
PUBLIC_URL="${UNITY_PUBLIC_URL:-https://${PUBLIC_DOMAIN}}"
DOCKER_BIN="${UNITY_DOCKER_BIN:-docker}"
CURL_BIN="${UNITY_CURL_BIN:-curl}"

cd "${APP_DIR}"

echo "[deploy] [2/9] Verifying ${ENV_FILE} and reading non-secret PostgreSQL settings..."
if [ ! -f "${ENV_FILE}" ]; then
  echo "[deploy] ERROR: ${APP_DIR}/${ENV_FILE} is missing." >&2
  exit 1
fi

read_env_var() {
  local key="$1"
  local default_val="${2:-}"
  local val
  val="$(grep -E "^${key}=" "${ENV_FILE}" | tail -n 1 | cut -d '=' -f 2- | tr -d '\r' || true)"
  val="${val%\"}"
  val="${val#\"}"
  val="${val%\'}"
  val="${val#\'}"
  if [ -n "${val}" ]; then
    printf '%s' "${val}"
  else
    printf '%s' "${default_val}"
  fi
}

PG_USER="$(read_env_var POSTGRES_USER unity_app)"
PG_DB="$(read_env_var POSTGRES_DB unity_database)"
NOTIFY_EMAIL="$(read_env_var ADMIN_NOTIFICATION_EMAIL unitydatabasegroup@gmail.com)"

mkdir -p .data
PREVIOUS_IMAGE="$(cat .data/current-image 2>/dev/null || true)"
export UNITY_IMAGE="${TARGET_IMAGE}"
COMPOSE_ARGS=(compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}")

echo "[deploy] [3/9] Validating Docker Compose production configuration..."
"${DOCKER_BIN}" "${COMPOSE_ARGS[@]}" config --quiet

echo "[deploy] [4/9] Ensuring unity-postgres is running and healthy..."
"${DOCKER_BIN}" "${COMPOSE_ARGS[@]}" up -d postgres
for _ in $(seq 1 30); do
  PG_HEALTH="$("${DOCKER_BIN}" inspect -f '{{.State.Health.Status}}' unity-postgres 2>/dev/null || echo missing)"
  if [ "${PG_HEALTH}" = "healthy" ]; then
    break
  fi
  sleep 2
done
PG_HEALTH="$("${DOCKER_BIN}" inspect -f '{{.State.Health.Status}}' unity-postgres 2>/dev/null || echo missing)"
if [ "${PG_HEALTH}" != "healthy" ]; then
  echo "[deploy] ERROR: unity-postgres is not healthy (status=${PG_HEALTH})." >&2
  exit 1
fi
echo "[deploy] unity-postgres status: ${PG_HEALTH}"

echo "[deploy] [5/9] Inspecting PostgreSQL schema for pre-deploy backup..."
TABLE_COUNT_RAW="$("${DOCKER_BIN}" exec unity-postgres psql -v ON_ERROR_STOP=1 -U "${PG_USER}" -d "${PG_DB}" -tAc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';")"
TABLE_COUNT="$(printf '%s' "${TABLE_COUNT_RAW}" | tr -d '[:space:]')"
if ! [[ "${TABLE_COUNT}" =~ ^[0-9]+$ ]]; then
  echo "[deploy] ERROR: Invalid table count returned by PostgreSQL: '${TABLE_COUNT}'" >&2
  exit 1
fi
echo "[deploy] Existing public tables: ${TABLE_COUNT}"
if [ "${TABLE_COUNT}" -gt 0 ]; then
  PG_CONTAINER=unity-postgres POSTGRES_USER="${PG_USER}" POSTGRES_DB="${PG_DB}" bash deploy/scripts/backup-db.sh
else
  echo "[deploy] First deployment detected; skipping database backup."
fi

echo "[deploy] [6/9] Pulling production Docker image..."
"${DOCKER_BIN}" pull "${TARGET_IMAGE}"

echo "[deploy] [7/9] Running Drizzle migrations and initial seed (if empty)..."
if [ "${IS_ROLLBACK}" != "true" ]; then
  "${DOCKER_BIN}" "${COMPOSE_ARGS[@]}" run --rm web node scripts/migrate-prod.mjs
  "${DOCKER_BIN}" "${COMPOSE_ARGS[@]}" run --rm web node .output/seed-prod.mjs --if-empty
else
  echo "[deploy] Rollback requested; skipping migrations and seed."
fi

rollback_on_error() {
  echo "[deploy] ERROR: Rollout failed. Capturing web and nginx logs..." >&2
  "${DOCKER_BIN}" "${COMPOSE_ARGS[@]}" logs --tail=80 web || true
  "${DOCKER_BIN}" "${COMPOSE_ARGS[@]}" logs --tail=50 nginx || true
  if [ -n "${PREVIOUS_IMAGE}" ]; then
    echo "[deploy] Restoring previous application image: ${PREVIOUS_IMAGE}" >&2
    UNITY_IMAGE="${PREVIOUS_IMAGE}" "${DOCKER_BIN}" "${COMPOSE_ARGS[@]}" up -d web email-worker
    "${DOCKER_BIN}" exec unity-nginx nginx -s reload >/dev/null 2>&1 || true
  fi
  exit 1
}

echo "[deploy] [8/9] Starting web and email-worker containers..."
"${DOCKER_BIN}" "${COMPOSE_ARGS[@]}" up -d --remove-orphans web email-worker

WEB_READY=false
for _ in $(seq 1 20); do
  if "${DOCKER_BIN}" exec unity-web "${CURL_BIN}" -fsS http://127.0.0.1:8080/api/health/ready >/dev/null 2>&1; then
    WEB_READY=true
    break
  fi
  sleep 3
done
if [ "${WEB_READY}" != "true" ]; then
  echo "[deploy] ERROR: unity-web did not become ready on /api/health/ready." >&2
  rollback_on_error
fi
echo "[deploy] unity-web is ready."

echo "[deploy] [9/9] Checking TLS certificates, starting Nginx, and verifying HTTPS..."
CERT_FULLCHAIN="${LETSENCRYPT_DIR}/live/${PUBLIC_DOMAIN}/fullchain.pem"
CERT_PRIVKEY="${LETSENCRYPT_DIR}/live/${PUBLIC_DOMAIN}/privkey.pem"
if [ ! -f "${CERT_FULLCHAIN}" ] || [ ! -f "${CERT_PRIVKEY}" ]; then
  echo "[deploy] TLS certificates not found; running HTTP ACME bootstrap and Certbot issuance..."
  mkdir -p "${CERTBOT_WEBROOT}" "${LETSENCRYPT_DIR}"
  "${DOCKER_BIN}" rm -f unity-nginx unity-nginx-bootstrap >/dev/null 2>&1 || true
  "${DOCKER_BIN}" run -d --name unity-nginx-bootstrap \
    --network unity-production_unity_internal \
    -p 80:80 \
    -v "${APP_DIR}/docker/nginx/unity-bootstrap.conf:/etc/nginx/conf.d/default.conf:ro" \
    -v "${CERTBOT_WEBROOT}:/var/www/certbot" \
    nginx:1.27-alpine
  trap '"${DOCKER_BIN}" rm -f unity-nginx-bootstrap >/dev/null 2>&1 || true' EXIT

  "${DOCKER_BIN}" run --rm \
    -v "${LETSENCRYPT_DIR}:/etc/letsencrypt" \
    -v "${CERTBOT_WEBROOT}:/var/www/certbot" \
    certbot/certbot certonly --webroot \
    -w /var/www/certbot \
    -d "${PUBLIC_DOMAIN}" -d "www.${PUBLIC_DOMAIN}" \
    --email "${NOTIFY_EMAIL}" \
    --agree-tos --non-interactive --keep-until-expiring

  "${DOCKER_BIN}" rm -f unity-nginx-bootstrap >/dev/null 2>&1 || true
  trap 'rc=$?; echo "[deploy] ERROR: command failed at line ${LINENO} (exit=${rc}): ${BASH_COMMAND}" >&2' ERR
fi

"${DOCKER_BIN}" "${COMPOSE_ARGS[@]}" up -d --force-recreate nginx
sleep 2
"${DOCKER_BIN}" exec unity-nginx nginx -t || rollback_on_error
"${CURL_BIN}" -fsS --retry 15 --retry-delay 2 --retry-connrefused --retry-all-errors "${PUBLIC_URL}/api/health/live" >/dev/null || rollback_on_error
"${CURL_BIN}" -fsS --retry 15 --retry-delay 2 --retry-connrefused --retry-all-errors "${PUBLIC_URL}/api/health/ready" >/dev/null || rollback_on_error
"${CURL_BIN}" -fsS --retry 5 --retry-delay 2 --retry-connrefused --max-time 10 "${PUBLIC_URL}/" >/dev/null || rollback_on_error

echo "${TARGET_IMAGE}" > .data/current-image
printf '{"ts":"%s","image":"%s","rollback":%s}\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${TARGET_IMAGE}" "${IS_ROLLBACK}" \
  >> .data/deployments.log
echo "[deploy] Deployment succeeded for ${TARGET_IMAGE}."

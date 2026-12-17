#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ -z "${DATABASE_URL:-}" ]; then
  echo "[migrate-safe] ERROR: DATABASE_URL is required." >&2
  exit 1
fi

if [ "${SKIP_BACKUP:-false}" != "true" ]; then
  echo "[migrate-safe] Taking pre-migration backup..."
  "${SCRIPT_DIR}/backup-db.sh"
fi

echo "[migrate-safe] Running Drizzle migrations (node scripts/migrate-prod.mjs)..."
node scripts/migrate-prod.mjs
echo "[migrate-safe] Migrations completed cleanly."

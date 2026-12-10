#!/usr/bin/env bash
set -euo pipefail

# PostgreSQL Recovery Script for Unity Database Group, LLC
# Usage: DATABASE_URL=... ./scripts/restore-postgres.sh /var/backups/unity-pg/unity_database_YYYYMMDDTHHMMSSZ.dump

BACKUP_FILE="${1:-}"

if [[ -z "${BACKUP_FILE}" || ! -f "${BACKUP_FILE}" ]]; then
  echo "[restore] ERROR: Provide a valid .dump file path." >&2
  exit 1
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "[restore] ERROR: DATABASE_URL is not set." >&2
  exit 1
fi

echo "[restore] Verifying archive ${BACKUP_FILE}..."
pg_restore --list "${BACKUP_FILE}" >/dev/null

echo "[restore] Restoring into target database..."
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="${DATABASE_URL}" "${BACKUP_FILE}"

echo "[restore] Restore completed. Run 'npm run db:verify' or inspect row counts."

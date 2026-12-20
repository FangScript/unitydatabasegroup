#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/unity-postgres}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET_FILE="${BACKUP_DIR}/unity_database_${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "[backup-db] Starting PostgreSQL custom-format backup -> ${TARGET_FILE}"
if [ -n "${PG_CONTAINER:-}" ]; then
  docker exec "${PG_CONTAINER}" pg_dump -U "${POSTGRES_USER:-unity_app}" -d "${POSTGRES_DB:-unity_database}" -Fc > "${TARGET_FILE}"
elif [ -n "${DATABASE_URL:-}" ]; then
  pg_dump "${DATABASE_URL}" -Fc -f "${TARGET_FILE}"
else
  echo "[backup-db] ERROR: Set DATABASE_URL or PG_CONTAINER." >&2
  exit 1
fi

if [ ! -s "${TARGET_FILE}" ]; then
  echo "[backup-db] ERROR: Backup file is empty!" >&2
  rm -f "${TARGET_FILE}"
  exit 1
fi

if [ -n "${PG_CONTAINER:-}" ]; then
  docker exec -i "${PG_CONTAINER}" pg_restore --list < "${TARGET_FILE}" >/dev/null
else
  pg_restore --list "${TARGET_FILE}" >/dev/null
fi
echo "[backup-db] Verified backup integrity: $(du -h "${TARGET_FILE}" | cut -f1)"

find "${BACKUP_DIR}" -type f -name "unity_database_*.dump" -mtime "+${RETENTION_DAYS}" -delete
echo "[backup-db] Pruned backups older than ${RETENTION_DAYS} days."

#!/usr/bin/env bash
set -euo pipefail

# Automated PostgreSQL Backup Script for Unity Database Group, LLC
# Usage: DATABASE_URL=... BACKUP_DIR=/var/backups/unity-pg ./scripts/backup-postgres.sh

BACKUP_DIR="${BACKUP_DIR:-/var/backups/unity-pg}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="${BACKUP_DIR}/unity_database_${TIMESTAMP}.dump"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "[backup] ERROR: DATABASE_URL is not set." >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "[backup] Starting pg_dump -> ${BACKUP_FILE}"
pg_dump --format=custom --no-owner --no-privileges --dbname="${DATABASE_URL}" --file="${BACKUP_FILE}"
chmod 600 "${BACKUP_FILE}"

# Verify archive integrity before rotating old backups
pg_restore --list "${BACKUP_FILE}" >/dev/null
echo "[backup] Verified backup archive integrity."

# Prune local backups older than RETENTION_DAYS
find "${BACKUP_DIR}" -type f -name "unity_database_*.dump" -mtime +"${RETENTION_DAYS}" -delete

# Optional offsite sync (configure RCLONE_REMOTE or S3_BUCKET in root-owned cron env)
if [[ -n "${RCLONE_REMOTE:-}" ]]; then
  echo "[backup] Syncing to offsite remote: ${RCLONE_REMOTE}"
  rclone copy "${BACKUP_FILE}" "${RCLONE_REMOTE}"
fi

echo "[backup] Completed successfully: ${BACKUP_FILE}"

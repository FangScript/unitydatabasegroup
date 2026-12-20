#!/usr/bin/env bash
set -euo pipefail

TARGET_URL="${TARGET_URL:-https://unitydatabasegroup.com}"
DISK_THRESHOLD="${DISK_THRESHOLD:-85}"

echo "[monitor] Checking ${TARGET_URL}/api/health/live..."
curl -fsS --max-time 5 "${TARGET_URL}/api/health/live" >/dev/null

echo "[monitor] Checking ${TARGET_URL}/api/health/ready..."
curl -fsS --max-time 5 "${TARGET_URL}/api/health/ready" >/dev/null

DISK_PCT="$(df -P / | awk 'NR==2 {gsub("%",""); print $5}')"
if [ "${DISK_PCT:-0}" -ge "${DISK_THRESHOLD}" ]; then
  echo "[monitor] ALERT: Disk usage at ${DISK_PCT}% (threshold ${DISK_THRESHOLD}%)" >&2
  exit 2
fi

echo "[monitor] OK (disk=${DISK_PCT}%)"

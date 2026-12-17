# Rollback Procedure

1. Identify the last known-good immutable GHCR digest from `.data/deployments.log` or GitHub Actions release summary.
2. Roll back the `web` container image **without** reversing database migrations:
   ```bash
   export UNITY_IMAGE="ghcr.io/fangscript/unitydatabasegroup@sha256:<PREVIOUS_DIGEST>"
   docker compose -f deploy/compose/compose.production.yml up -d web
   ```
3. Verify `/api/health/live`, `/api/health/ready`, and homepage rendering.
4. Only restore PostgreSQL from `pg_dump` (`docs/database-backup-recovery.md`) if data corruption occurred.

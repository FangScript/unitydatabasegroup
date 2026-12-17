# PostgreSQL Backup & Disaster Recovery Runbook

## 1. Automated Daily Backups

`deploy/scripts/backup-db.sh` creates a compressed custom-format dump (`pg_dump -Fc`), verifies it with `pg_restore --list`, and retains 14 days of backups by default.

### Cron Schedule (AlmaLinux 9 VPS)

```cron
0 2 * * * PG_CONTAINER=unity-postgres POSTGRES_USER=unity_app POSTGRES_DB=unity_database /opt/unity/deploy/scripts/backup-db.sh >> /var/log/unity-backup.log 2>&1
```

## 2. Restore Procedure (Isolated / Recovery)

1. Stop the web container so no writes occur during restore:
   ```bash
   docker compose -f deploy/compose/compose.production.yml stop web
   ```
2. Verify the dump archive before restoring:
   ```bash
   pg_restore --list /var/backups/unity-postgres/unity_database_YYYYMMDDTHHMMSSZ.dump | head -n 20
   ```
3. Restore into a clean target database or overwrite existing objects safely:
   ```bash
   docker exec -i unity-postgres pg_restore \
     -U unity_app \
     -d unity_database \
     --clean --if-exists --no-owner --no-privileges \
     < /var/backups/unity-postgres/unity_database_YYYYMMDDTHHMMSSZ.dump
   ```
4. Start the web container and verify `/api/health/ready`:
   ```bash
   docker compose -f deploy/compose/compose.production.yml up -d web
   curl -fsS http://127.0.0.1:8080/api/health/ready
   ```

## 3. Rollback Policy

- **Never automatically reverse database migrations** during an application rollback.
- Roll back the application container to the previous immutable image digest first; restore a `pg_dump` backup only if data corruption occurred.

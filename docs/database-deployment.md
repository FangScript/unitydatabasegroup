# PostgreSQL Production Deployment Guide

**Database Engine:** PostgreSQL 16  
**ORM / Migration Tool:** Drizzle ORM (`0.45.4`) + Drizzle Kit (`src/db/migrations/`)  
**Connection Driver:** `pg` (`Pool` with `max=10`, `idleTimeoutMillis=30000`, `connectionTimeoutMillis=5000`)

---

## 1. Security & Network Isolation

- **No public exposure:** PostgreSQL port `5432` is never published to `0.0.0.0` in `deploy/compose/compose.production.yml`. It is reachable only on the private `unity_internal` Docker network.
- **Least-privilege role:** Application connects as `unity_app` (non-superuser) owning `unity_database`.
- **No dev seeds in production:** Never run `npm run db:seed` or `drizzle-kit push --force` against production.

## 2. Schema & Migration Workflow

1. All schema changes are generated as SQL migrations under `src/db/migrations/` via `npm run db:generate`.
2. Migrations are **expand-and-contract**: add nullable columns or new tables first, deploy application code, then backfill/tighten constraints in a later release.
3. Migrations execute **once per deployment** (via `deploy/scripts/migrate-safe.sh` or the release/Jenkins migration step), never concurrently from multiple web replicas.

## 3. Running Safe Migrations

```bash
# On VPS / deployment host (takes a verified pg_dump backup first)
export DATABASE_URL="postgresql://unity_app:<ENCODED_PW>@127.0.0.1:5432/unity_database"
bash deploy/scripts/migrate-safe.sh
```

In Docker Compose deployments:

```bash
docker compose -f deploy/compose/compose.production.yml run --rm web node scripts/migrate-prod.mjs
```

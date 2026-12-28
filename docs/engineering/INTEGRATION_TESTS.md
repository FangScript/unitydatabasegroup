# Integration & Acceptance Tests

## Fresh Native PostgreSQL 16.16 Vitest Suite

- **Migrations:** `npx drizzle-kit migrate` → `14/14` applied (**`92` tables**, `preSeededJobs=0`).
- **Backup & Restore:** `pg_dump` → `psql` restore into disposable `unity_ent_restore_test` verified **`92` tables** and persisted synthetic data.
- **Result:** **`26/26` test files passed, `140/140` tests passed, `0` skipped, `0` failed** (`10.18s`, `CLEANUP_VERIFIED: synthJobsRemaining=0`).
- **New/Updated Suites:** `cms-events-pg-pubsub` (`2/2`), `enterprise-operations` (`2/2`), `enterprise-vertical`, `enterprise-challenger` (`7/7`), `business-email` (`11/11`).

## CI Quality Gates

- `npm run format:check` — **PASS**
- `npm run typecheck` — **PASS** (`0` errors)
- `npm run lint` — **PASS** (`0` errors, `21` warnings)
- `npm audit --omit=dev --audit-level=high` — **PASS** (`0` vulnerabilities)
- `npm run build` — **PASS**
- `git diff --check` — **PASS**

## Browser Archives

- `docs/acceptance/enterprise/index.html` (`27` captures, `0` overflows, `0` HTTP errors)
- `docs/audit/index.html` (`15` captures, `0` overflows, `0` HTTP errors)

Windows and CI can set PGHOST=127.0.0.1, PGPORT, PGUSER and PGPASSWORD for a disposable PostgreSQL 16 cluster and run node scripts/test-postgres-isolated.mjs. It provisions a UTF-8 database, tests Unicode persistence and drops its own database in finally.

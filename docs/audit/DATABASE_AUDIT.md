# Database Architecture Audit

## Schema & Migration Metrics (Verified Against `src/db/schema.ts` & Fresh PG 16.16)

- **Migrations:** `13` SQL files (`0000`–`0012`), `13` journal entries — **zero drift**.
- **Tables:** `74` tables in `public` schema, verified via `npx drizzle-kit migrate` on fresh disposable PostgreSQL `16.16` (`preSeededJobs=0`).
- **Foreign Keys:** `145` FK/REFERENCES declarations across migration SQL.
- **Indexes:** `106` explicit `CREATE (UNIQUE) INDEX` statements.
- **Unique Constraints:** `45` `UNIQUE` declarations.
- **Triggers:** `2` triggers in `0009_hiring.sql` (`validate_intake`, `link_candidate`).
- **Concurrency Controls:** `11` integer `version` columns + `1` `draftVersion` column.
- **Monetary Representation:** **`8` `bigint` cent columns** (`estimatedBudgetCents`, `valueCents`, `subtotalCents`, `discountCents`, `taxCents`, `totalCents`, `unitPriceCents`, `lineTotalCents`); `0` float/numeric drift columns.
- **Timezone Safety:** `152` `timestamptz` (`withTimezone: true`) column usages.
- **Soft Delete / Archive:** `4` `archivedAt` columns; `0` `deletedAt` columns (hard deletes only occur in explicit admin/test cleanup paths).

## Findings

- **Strength:** Strict integer-cent accounting, optimistic concurrency on critical documents, fail-closed `validate_intake` trigger, and additive-only migration history.
- **Gap:** Missing schema domains for `projects`, `project_tasks`, `project_milestones`, `time_entries`, `client_users`, `invoices`, `payments`, `expenses`, `support_tickets`.
- **Gap:** No automated point-in-time recovery (PITR) verification yet (nightly/pre-deploy `pg_dump` script exists in `deploy/scripts/backup-db.sh`).

# Automated Test Report

## Fresh Native PostgreSQL 16.16 Verification (Current Working Tree)

- **Database:** Native PostgreSQL `16.16` (disposable loopback cluster, `drizzle-kit migrate` `13/13`, `74` tables, `preSeededJobs=0`).
- **Command Results:**
  - `npm ci` → **PASS** (`676` packages added)
  - `npm run format:check` → **PASS**
  - `npm run typecheck` → **PASS** (`tsc --noEmit`, `0` errors)
  - `npm run lint` → **PASS** (`0` errors, `21` warnings)
  - `npx vitest run` → **PASS** (`22/22` test files, **`119/119` tests**, `0` skipped, `0` failed, `13.59s`, `CLEANUP_VERIFIED: synthJobsRemaining=0`)
  - `npm audit --omit=dev --audit-level=high` → **PASS** (`0` vulnerabilities)
  - `npm run build` → **PASS**
  - `git diff --check` → **PASS**

## Timeout Investigation (`AUD-011`)

- `src/test/business-email.test.ts:219` (`persists synced IMAP threads, prevents duplicates, converts to Lead, and creates Candidate in PostgreSQL`) ran in `5436ms` and `5011ms` under parallel 22-file execution (default Vitest timeout: `5000ms`), finishing in `5353ms` with an explicit `20_000`ms timeout. Root cause is cumulative dynamic imports + multi-step IMAP/DB roundtrips + FK-safe cleanup under parallel CPU contention, not deadlock or hanging queries.

## Note on `.skipIf`

`10` `it.skipIf(!HAS_TEST_DB)` calls exist across 9 DB test files so DB tests stay runnable without PostgreSQL locally; **0** tests were skipped when executed against native PostgreSQL `16.16`.

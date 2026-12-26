# Integration & Acceptance Tests

## Fresh Native PostgreSQL 16.16 Vitest Suite

- **Migrations:** `npx drizzle-kit migrate` → `13/13` applied (`74` tables, `preSeededJobs=0`).
- **Result:** **`22/22` test files passed, `118/118` tests passed, `0` skipped, `0` failed** (`7.37s`).
- **Key suites:** `business-email` (`10/10`), `crm` (`8/8`), `proposals` (`8/8`), `contracts` (`8/8`), `security-guards` (`7/7`), `email-hiring-integration` (`3/3`), `hiring` (`4/4`), `db-postgres` (`9/9`), `slice3-sync` (`6/6`), `visual-builder` (`8/8`), `rag-enterprise` (`7/7`), `deploy-script` (`3/3`).

## CI Quality Gates

- `npm run format:check` — **PASS**
- `npm run typecheck` — **PASS** (`0` errors)
- `npm run lint` — **PASS** (`0` errors, `21` warnings)
- `npm audit --omit=dev --audit-level=high` — **PASS** (`0` vulnerabilities)
- `npm run build` — **PASS**
- `git diff --check` — **PASS**

## Browser Screenshots

Navigable archive: `docs/acceptance/screenshots/qa-index.html` and `docs/acceptance/screenshots/index.html`.

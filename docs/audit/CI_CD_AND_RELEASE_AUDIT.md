# CI/CD and Release Audit

## Remote & Workflow State

- **GitHub `origin/main`:** `0a164cf28b3bac941bef2c1e8172b173b960994e` (`0a164cf`).
- **Workflows:** `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `.github/workflows/lighthouse.yml`, `.github/workflows/documenso-compat.yml`, `.github/dependabot.yml`.
- **Last Observed GitHub CI Failure (CI #61 on `0a164cf`):**
  - `src/test/business-email.test.ts(454,16): error TS2339`
  - `src/test/business-email.test.ts(461,16): error TS2339`
  - **Status:** Fixed locally (uncommitted) with explicit `threadRows[0]` / `msgRows[0]` narrowing + `20_000`ms integration timeout.

## Release Gate Verification (`release.yml`)

- `verify-and-publish` runs full quality/test/audit/build suite on `postgres:16-alpine` **and** explicitly polls `ci.yml` for `github.sha`, failing closed (`exit 1`) if no CI run exists or `conclusion != 'success'`.
- `deploy-staging` requires `verify-and-publish.result == 'success'`.
- `deploy-production` requires both `verify-and-publish` and `deploy-staging` to succeed (except validated manual `workflow_dispatch` rollback digests matching `^sha256:[a-f0-9]{64}$`).
- `deploy/scripts/deploy-production.sh` validates compose config, waits for healthy `unity-postgres`, takes pre-deploy `pg_dump` backup (`backup-db.sh`), runs `migrate-prod.mjs`, verifies `/api/health/ready`, checks Nginx config, and rolls back automatically on failure.

## Separate Environment Status

| Environment           | Status                                                                        |
| --------------------- | ----------------------------------------------------------------------------- |
| Local                 | **VERIFIED** (`119/119` tests, build/lint/typecheck/format/audit green)       |
| GitHub CI (`0a164cf`) | **FAILED (CI #61)** — awaiting push of local fix                              |
| Staging               | **NOT VERIFIED** for `0a164cf`                                                |
| Production            | **NOT DEPLOYED / BLOCKED** pending green CI, staging smoke test, and approval |

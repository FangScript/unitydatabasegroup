# GitHub Actions CI/CD & GHCR Guide

- **CI (`.github/workflows/ci.yml`):** Runs on every PR and push to `main`/`develop`:
  - `npm ci`, `npm run format:check`, `npm run typecheck`, `npm run lint`
  - Isolated `postgres:16-alpine` service + `npx drizzle-kit migrate` + `npm test`
  - `npm audit --omit=dev --audit-level=high` and `NODE_ENV=production npm run build`
  - Docker Buildx + Trivy (`CRITICAL`) container scan
- **CD & GHCR Release (`.github/workflows/release.yml`):** Runs on `main` merge, `v*.*.*` tag, or manual `workflow_dispatch`:
  - Publishes immutable digest to `ghcr.io/fangscript/unitydatabasegroup` with SBOM & provenance
  - Scans published digest with Trivy (`CRITICAL`)
  - Deploys to `staging` and verifies `/api/health/ready`
  - Gates `production` behind GitHub Environment **Required Reviewers** + `ALLOW_PRODUCTION_DEPLOY == 'true'`
  - Runs pre-deploy `backup-db.sh`, `node scripts/migrate-prod.mjs`, Compose rollout, health checks, and automatic previous-digest rollback on failure (or manual rollback via `workflow_dispatch` `rollback_digest`).

# Production Runbook — Unity Database Group, LLC

- **Domain & DNS:** Point `A` records for `unitydatabasegroup.com` and `www` to the VPS IP. Do **not** alter `MX`, `SPF`, `DKIM`, or `DMARC` records.
- **Startup Command (Container):** `node .output/server/index.mjs` (listening on `PORT=8080`).
- **Pre-Deploy Checklist:**
  1. Confirm CI is green and immutable `sha256` digest is published to GHCR.
  2. Run `deploy/scripts/backup-db.sh` and confirm non-empty `.dump` verification.
  3. Run `npx drizzle-kit migrate` once.
  4. Roll out `web` container and verify `/api/health/ready` + public routes + `/admin` login + `/api/resumes/*` auth protection (`401` when logged out).

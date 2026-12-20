# Deployment Verification — Unity Database Group, LLC

**Production URL:** `https://unitydatabasegroup.com`  
**VPS Host:** `209.74.88.204` (`/opt/unity/app`)  
**Containers:** `unity-postgres`, `unity-web`, `unity-email-worker`, `unity-nginx`

---

## 1. Pre-Optimization Live Check Results

Verified against `https://unitydatabasegroup.com/`:

- `HTTP 200` on `/` with HSTS (`max-age=31536000; includeSubDomains`), `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
- `0` browser console errors on `/`.
- PostgreSQL `unity-postgres` healthy and serving CMS/admin authentication.

---

## 2. Automated CI/CD Rollout

This optimization release is deployed via [.github/workflows/release.yml](file:///e:/unity%20database%20group/project/screenshot-perfect-main/.github/workflows/release.yml):

1. `CI` runs `format:check`, `typecheck`, `lint`, Vitest (`48/48` tests), `npm run build`, Docker build, and Trivy `CRITICAL` scan.
2. `Release & Deploy` publishes an immutable `ghcr.io/fangscript/unitydatabasegroup@sha256:...` image, runs Trivy scan, and deploys to `/opt/unity/app` on `209.74.88.204` via [deploy-production.sh](file:///e:/unity%20database%20group/project/screenshot-perfect-main/deploy/scripts/deploy-production.sh).
3. Post-deploy health checks verify `/api/health/live`, `/api/health/ready`, and `/` over HTTPS.
4. [lighthouse.yml](file:///e:/unity%20database%20group/project/screenshot-perfect-main/.github/workflows/lighthouse.yml) runs non-blocking Lighthouse checks against `https://unitydatabasegroup.com/`.

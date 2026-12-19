# Security Test Results — Unity Database Group, LLC

**Date:** December 19, 2026  
**Note:** Intrusive exploitation tests were **not** run against production. Verification consisted of static code audit, dependency audit, unit/integration tests, and non-destructive live header checks.

## Automated Checks Performed

- **Production Dependency Audit (`npm audit --omit=dev`):** **`0 vulnerabilities`**.
- **Static Sink Scan (`rg` on `src/`):**
  - `sql.raw`: `0` hits
  - `eval(` / `new Function`: `0` hits
  - `child_process`: `0` hits
  - `dangerouslySetInnerHTML`: audited — CMS/email/builder HTML is sanitized server-side via `sanitize-html`; uploaded SVGs now served under `CSP: sandbox`.
- **CI Container Scanning:** Trivy `CRITICAL` scan (`aquasecurity/trivy-action@v0.36.0`) enforced with `exit-code: "1"` in both `ci.yml` and `release.yml` (previous `cross-spawn@7.0.6` CVE resolved in `ac9b96f`).
- **Live Non-Destructive Header Check (`https://unitydatabasegroup.com/`):** Verified HTTPS `200`, HSTS, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, and `Sec-Fetch-Site` CSRF enforcement (`403 Forbidden` without `Sec-Fetch-Site: same-origin` on `/_serverFn/`).
- **Regression Suite:** Executed after the `src/server.ts`, `unity.conf`, and `.github/dependabot.yml` edits (`format:check`, `typecheck`, `lint`, `vitest run`, `vite build`).

## Limitations

- Live penetration testing in an isolated staging environment and post-deploy verification of the new `Permissions-Policy` and `Content-Security-Policy-Report-Only` headers remain pending rollout of this commit.
- The 12 PostgreSQL-gated Vitest integration tests require `TEST_DATABASE_URL` (run automatically in GitHub Actions `CI`).

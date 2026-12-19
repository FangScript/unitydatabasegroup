# Security Audit — Unity Database Group, LLC

**Date:** December 19, 2026  
**Scope:** Application (`src/`), PostgreSQL (`src/db/`), Email (`src/server/email/`), Docker (`Dockerfile`, `deploy/compose/`), Nginx (`docker/nginx/unity.conf`), GitHub Actions (`.github/workflows/`).

---

## Findings Summary

| ID     | Severity   | Area                                      | Finding                                                                                                                                 | Status                                                 |
| ------ | ---------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| SEC-01 | **High**   | File Uploads (`src/server.ts`)            | Uploaded `.svg` files served inline as `image/svg+xml` without `Content-Security-Policy: sandbox` or `X-Content-Type-Options: nosniff`. | **Fixed**                                              |
| SEC-02 | **Medium** | Authorization (`src/server.ts`)           | `/api/resumes/*` and `/api/email-attachments/*` checked login session only, not RBAC permissions (`leads:read` / `email:read`).         | **Fixed**                                              |
| SEC-03 | **Medium** | HTTP Headers (`src/server.ts`)            | `Content-Disposition` filenames stripped `"` only, not `\r`, `\n`, or `\`.                                                              | **Fixed**                                              |
| SEC-04 | **Medium** | Input Handling (`src/server.ts`)          | Raw `decodeURIComponent()` on URL segments could throw unhandled `URIError` → HTTP `500`.                                               | **Fixed**                                              |
| SEC-05 | **Medium** | Nginx Headers (`docker/nginx/unity.conf`) | Missing `Permissions-Policy`, `Content-Security-Policy-Report-Only`, and dotfile deny rule (`/\.(?!well-known)`).                       | **Fixed**                                              |
| SEC-06 | **Medium** | Supply Chain (`.github/`)                 | No automated Dependabot PRs configured; GitHub Actions use major tags (`@v4`, `@v1.2.0`) rather than SHA pins.                          | **Partial** (Dependabot added; SHA pinning documented) |
| SEC-07 | **Low**    | Auth Rate Limit (`auth.repository.ts`)    | Login rate-limit map is in-memory (resets on container restart).                                                                        | **Open (Documented)**                                  |
| SEC-08 | **Medium** | Admin Auth (`auth.repository.ts`)         | No TOTP/WebAuthn MFA for `Super Admin` accounts yet.                                                                                    | **Open (Roadmap)**                                     |
| SEC-09 | **High**   | VPS SSH (`209.74.88.204`)                 | Historical log showed 126 failed SSH login attempts against `root`.                                                                     | **Open — Requires Owner Approval**                     |
| SEC-10 | **Medium** | Backups (`deploy/scripts/backup-db.sh`)   | Backups are local (`/var/backups/unity-postgres`) without encrypted off-server replication.                                             | **Open (Documented)**                                  |

## Clean Areas Verified

- **SQL Injection:** `0` occurrences of `sql.raw` in `src/`; Drizzle parameterized queries used throughout.
- **Dangerous Code Execution:** `0` occurrences of `eval(`, `new Function`, or `child_process` in `src/`.
- **Production Dependencies:** `npm audit --omit=dev` reported **`0 vulnerabilities`**.
- **Password Hashing & Sessions:** `scrypt` with 16-byte random salt + constant-time `timingSafeEqual`; 256-bit random session tokens stored as SHA-256 hashes in revocable `admin_sessions`.
- **Database Exposure:** PostgreSQL (`unity-postgres`) is attached only to `unity_internal` Docker bridge — port `5432` is not published.
- **Runtime User:** `unity-web` and `unity-email-worker` run as non-root `unity` (`uid 1001`) with global `npm`/`corepack`/`yarn` stripped.
- **HTML Sanitization:** `sanitizeRichHtml` (`sanitize-html`) enforces tag/attribute/scheme allowlists (no `javascript:` or protocol-relative URLs).

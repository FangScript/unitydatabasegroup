# Unity Database Group, LLC — Production Readiness Audit

**Repository:** `FangScript/unitydatabasegroup`  
**Audit Date:** 2026-12-16  
**Target Domain:** `unitydatabasegroup.com`  
**Target Hosting:** Namecheap Quasar VPS (AlmaLinux 9, 6 GB RAM, 120 GB SSD — verify provisioning before live deployment)

---

## 1. Existing Application Architecture

| Layer                      | Technology / File(s)                                                                                                                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend & SSR**         | React `19.2.0`, TanStack Start (`1.168.61`), TanStack Router (`1.170.42`), Tailwind CSS v4 (`4.3.5`), GSAP, Motion                                                                                    |
| **Build & Runtime**        | Vite `8.1.7` + Nitro (`nitro/vite`), Node.js `v24.14.0`, `npm` (`package-lock.json`)                                                                                                                  |
| **Production Entrypoint**  | `vite build` generates `.output/server/index.mjs` (Nitro HTTP server respecting `PORT` / `NITRO_PORT`, default `3000` unless `PORT=8080` is set)                                                      |
| **Custom HTTP Handler**    | `src/server.ts` wraps `@tanstack/react-start/server-entry` and handles `/api/cms/events` (SSE), `/api/media/*`, `/sitemap.xml`, and DB-backed redirects                                               |
| **Database & ORM**         | PostgreSQL 16 + Drizzle ORM `0.45.4` + `pg` `8.23.1` (`src/db/client.server.ts`, `src/db/schema.ts`, `src/db/migrations/0000–0004`)                                                                   |
| **Authentication**         | Scrypt password hashes + HMAC-signed HTTP-only session cookie (`unity_admin_session`) + PostgreSQL `admin_sessions` (`src/db/repositories/auth.repository.ts`)                                        |
| **CMS & Visual Builder**   | Server functions in `src/lib/cms.ts`, `page_documents` + `page_builder_revisions` + `reusable_blocks` in `src/db/repositories/builder.repository.ts`                                                  |
| **Careers & AI Screening** | `submitJobApplicationFn` (`src/lib/cms.ts`), `src/lib/candidate-screening.server.ts` (Gemini/OpenAI + heuristic fallback), `src/lib/email.server.ts` (Resend API + `.data/sent-emails.json` fallback) |
| **RAG AI Assistant**       | `src/lib/rag/*` (ingestion, chunking, embeddings, lexical/hybrid retrieval, LLM generation) + `chatbot_*` tables                                                                                      |
| **Media & File Uploads**   | Written to `.data/uploads/` (`uploadMediaFn`, `uploadCareerResumeFn`, `submitJobApplicationFn`) and served at `/api/media/<filename>`                                                                 |

---

## 2. Production Blockers & Security Findings

### Critical

1. **Private Applicant Resumes Publicly Readable via `/api/media/*`**
   - `submitJobApplicationFn` and `uploadCareerResumeFn` store resumes inside `.data/uploads/resume-*` and expose `/api/media/resume-*`.
   - `handleUploadedMedia()` in `src/server.ts` serves every file in `.data/uploads/` with no authentication check.
   - **Remediation:** Separate resume storage (`.data/private/resumes/` or `RESUME_STORAGE_DIR`), require an authenticated admin session (`leads:read`) to download `/api/resumes/*` or `/api/media/resume-*`, and return `401 Unauthorized` to unauthenticated requests.
2. **Missing Container/Kubernetes Health Endpoints**
   - `GET /api/health/live` and `GET /api/health/ready` do not exist in `src/server.ts`.
   - **Remediation:** Implement `/api/health/live` (process liveness) and `/api/health/ready` (bounded `SELECT 1` DB connectivity check with 2s timeout, returning `503` if PostgreSQL is unreachable).
3. **No Docker / Compose / CI / CD / Kubernetes Artifacts**
   - No `Dockerfile`, `.dockerignore`, `deploy/compose/*`, `.github/workflows/*`, `Jenkinsfile`, or `deploy/kubernetes/*` exist.

### High

4. **Missing Startup Environment Validation**
   - Missing `DATABASE_URL` or weak/missing `UNITY_SESSION_SECRET` fails lazily on first request instead of failing clearly at startup (or warning clearly when running with safe defaults).
   - `.env.example` lacks `PUBLIC_APP_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `UPLOAD_DIR`, `RESUME_DIR`, `COOKIE_SECURE`, and `LOG_LEVEL`.
5. **Cookie `Secure` Flag Behavior Behind Reverse Proxy / Local HTTP Docker**
   - `src/lib/cms.ts` sets `secure: process.env["NODE_ENV"] === "production"`. Without explicit `COOKIE_SECURE` support or `X-Forwarded-Proto` awareness, local production-mode Docker verification over `http://localhost:8080` cannot retain admin login cookies, while behind Nginx TLS it must remain `Secure`.
6. **Ephemeral File Storage Without Persistent Volumes**
   - `.data/uploads` and `.data/private/resumes` live on the container filesystem unless mounted to persistent Docker/Kubernetes volumes (or S3-compatible object storage).

### Medium

7. **Missing `npm start` Script & Graceful Pool Shutdown**
   - `package.json` lacks `"start": "node .output/server/index.mjs"`. `src/server.ts` should register `SIGTERM`/`SIGINT` handlers to close the `pg` pool cleanly.
8. **No Production Reverse Proxy / TLS / Security Headers**
   - Nginx configuration with HTTP->HTTPS redirect, `X-Forwarded-*` headers, upload body limits (`15m`), HSTS, `X-Frame-Options`, `X-Content-Type-Options`, and Let's Encrypt certbot webroot is not yet provisioned in-repo.

### Low

9. **Console-only Error Logging**
   - Structured JSON logging helper (redacting `DATABASE_URL`, `UNITY_SESSION_SECRET`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `RESEND_API_KEY`, and cookies) improves log parsing on VPS/Kubernetes.

---

## 3. Proposed Deployment Architecture

1. **CI & Image Build (GitHub Actions):** PRs and `main` pushes run `tsc --noEmit`, `eslint`, `prettier --check`, `vitest`, isolated PostgreSQL tests, `vite build`, Docker build, and Trivy/npm audit scans. `main` merges publish immutable SHA/version-tagged images to `ghcr.io/fangscript/unitydatabasegroup`.
2. **Production & Staging Runtime (Namecheap AlmaLinux 9 VPS — 6 GB RAM):** Docker Compose (`deploy/compose/compose.production.yml`) running `web` (Nitro Node 22 container), `postgres` (PostgreSQL 16 bound to internal Docker network only, persistent volume), and `nginx` (TLS + reverse proxy) with persistent volumes for uploads and private resumes.
3. **Controlled CD (GitHub Actions):** `.github/workflows/release.yml` gates production deployment behind GitHub Environment approval, runs `backup-db.sh` and `scripts/migrate-prod.mjs` once, deploys the immutable GHCR digest, verifies `/api/health/live` & `/api/health/ready`, and rolls back the `web` image automatically on failure.

---

## 4. Exact Implementation Plan

1. **Phase 2 (App Readiness):** Add `src/lib/env.server.ts`, update `.env.example`, add `/api/health/live` & `/api/health/ready`, secure resume downloads behind admin auth, add `COOKIE_SECURE` handling, and add `"start"` script + graceful `SIGTERM` DB pool shutdown.
2. **Phase 3 (PostgreSQL Safety):** Add `docs/database-deployment.md`, `docs/database-backup-recovery.md`, `scripts/migrate-prod.mjs`, and `deploy/scripts/backup-db.sh` / `deploy/scripts/migrate-safe.sh`.
3. **Phase 4 (Docker & Nginx):** Add multi-stage non-root `Dockerfile`, `.dockerignore`, `docker/nginx/unity.conf`, `deploy/compose/compose.production.yml`, and `deploy/compose/compose.staging.yml`; validate locally with Docker.
4. **Phases 5–7 (CI/CD, Monitoring & Docs):** Add `.github/workflows/ci.yml`, `.github/workflows/release.yml`, monitoring scripts, and runbooks under `docs/`.

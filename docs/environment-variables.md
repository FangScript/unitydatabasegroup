# Environment Variables Reference

| Variable                            | Required   | Default                                          | Description                                                        |
| ----------------------------------- | ---------- | ------------------------------------------------ | ------------------------------------------------------------------ |
| `NODE_ENV`                          | Yes        | `production`                                     | Runtime environment (`development`, `test`, `production`)          |
| `PORT` / `NITRO_PORT`               | Yes        | `8080`                                           | HTTP port bound by Nitro `.output/server/index.mjs`                |
| `PUBLIC_APP_URL`                    | Yes        | `https://unitydatabasegroup.com`                 | Canonical public site URL                                          |
| `DATABASE_URL`                      | Yes (prod) | —                                                | PostgreSQL connection string (`postgresql://user:pw@host:5432/db`) |
| `PG_POOL_MAX`                       | No         | `10`                                             | Max `pg` pool connections                                          |
| `TEST_DATABASE_URL`                 | CI/Test    | —                                                | Isolated PostgreSQL URL for tests                                  |
| `UNITY_SESSION_SECRET`              | Yes (prod) | —                                                | HMAC session cookie secret (`>= 24` chars; `openssl rand -hex 32`) |
| `COOKIE_SECURE`                     | No         | `true` (prod)                                    | Set `false` only for HTTP-only local/staging Docker testing        |
| `UPLOAD_DIR`                        | No         | `.data/uploads`                                  | Persistent directory for public CMS media uploads                  |
| `RESUME_DIR`                        | No         | `.data/private/resumes`                          | Private directory for career resumes (admin auth required)         |
| `RESEND_API_KEY`                    | No         | —                                                | Resend API key for candidate confirmation emails                   |
| `EMAIL_FROM`                        | No         | `Unity Careers <careers@unitydatabasegroup.com>` | Sender address for transactional emails                            |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` | No         | —                                                | Optional AI keys (falls back to local RAG & heuristic screening)   |
| `BOOTSTRAP_ADMIN_*`                 | Setup only | —                                                | Used only by `npm run db:bootstrap-admin`                          |

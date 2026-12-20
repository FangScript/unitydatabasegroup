# Deployment Architecture — Unity Database Group, LLC

```text
Developer -> GitHub Repository -> GitHub Actions CI (format, typecheck, lint, test, build, Docker, Trivy)
                                       |
                                       v
                     GHCR (ghcr.io/fangscript/unitydatabasegroup@sha256:...)
                                       |
                                       v
                         Production Approval Gate (GitHub Environment)
                                       |
                                       v
                      Namecheap AlmaLinux 9 VPS (Docker Compose)
                        +-- web (Nitro node .output/server/index.mjs)
                        +-- postgres (PostgreSQL 16-alpine, internal only)
                        +-- nginx (TLS + Let's Encrypt + SSE proxy)
                                       |
                                       v
                             unitydatabasegroup.com
```

- **No Jenkins or Kubernetes:** GitHub Actions handles both CI and CD; Docker Compose runs staging and production directly.
- **Immutable Releases:** Every production deployment pins an exact `@sha256:...` GHCR digest, takes a pre-deploy `pg_dump` backup, runs `node scripts/migrate-prod.mjs` once, verifies `/api/health/live` and `/api/health/ready`, and automatically rolls back the `web` container image if health checks fail.

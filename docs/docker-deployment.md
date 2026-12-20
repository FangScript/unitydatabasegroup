# Docker & Compose Deployment Guide

## 1. Local Staging Stack (Isolated Test)

```bash
docker compose -f deploy/compose/compose.staging.yml up -d --build
docker compose -f deploy/compose/compose.staging.yml run --rm web node scripts/migrate-prod.mjs
curl -fsS http://127.0.0.1:18080/api/health/live
curl -fsS http://127.0.0.1:18080/api/health/ready
```

Tear down cleanly:

```bash
docker compose -f deploy/compose/compose.staging.yml down -v
```

## 2. Production VPS Stack (AlmaLinux 9)

1. Provision `/opt/unity/.env.production` from `.env.example` (never commit).
2. Obtain initial Let's Encrypt TLS certificate for `unitydatabasegroup.com` and `www.unitydatabasegroup.com`.
3. Pull and start with an immutable GHCR digest:

```bash
export UNITY_IMAGE="ghcr.io/fangscript/unitydatabasegroup@sha256:<digest>"
docker compose -f deploy/compose/compose.production.yml pull web
docker compose -f deploy/compose/compose.production.yml run --rm web node scripts/migrate-prod.mjs
docker compose -f deploy/compose/compose.production.yml up -d --remove-orphans
```

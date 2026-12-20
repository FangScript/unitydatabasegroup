# Security Deployment, Rollback & Recovery — Unity Database Group, LLC

## 1. Deployment Pipeline

All security changes deploy through the existing immutable pipeline:
`git push main` → **CI** (`format:check`, `typecheck`, `lint`, Vitest w/ Postgres, `npm audit`, `vite build`, Docker build, Trivy `CRITICAL` scan) → **Release & Deploy** (GHCR `@sha256:` image, Trivy scan, backup, `migrate-prod.mjs`, `web` + `email-worker`, `nginx -t` + `--force-recreate nginx`, HTTPS health checks with `--retry-connrefused`).

## 2. Rollback Procedure

- **Automatic:** `deploy/scripts/deploy-production.sh` rolls back `web` and `email-worker` to `.data/current-image` and reloads Nginx if health checks fail.
- **Manual:** Trigger **GitHub Actions → `Release & Deploy` → Run workflow** with `rollback_digest` set to a previously verified `sha256:...` digest.

## 3. Database Recovery

- Pre-deploy backups are stored at `/var/backups/unity-postgres/unity_database_<UTC_TIMESTAMP>.dump` (14-day retention, verified with `pg_restore --list` inside `unity-postgres`).
- Restore (only in an approved recovery window, or into an isolated test container first):
  ```bash
  docker exec -i unity-postgres pg_restore --clean --if-exists --no-owner --no-privileges -U unity_app -d unity_database < /var/backups/unity-postgres/<file>.dump
  ```

## 4. Recommended VPS SSH Hardening Procedure (Requires Owner Approval First)

1. Confirm key-based SSH login works in a **second** terminal session before changing `/etc/ssh/sshd_config`.
2. Confirm Namecheap VPS console/VNC recovery access works.
3. Install and enable `fail2ban` (`dnf install -y fail2ban && systemctl enable --now fail2ban`).
4. Only after verifying key-based access for both admin and GitHub Actions (`PROD_SSH_KEY`), set `PasswordAuthentication no` and `PermitRootLogin prohibit-password`, run `sshd -t`, and reload `sshd`.

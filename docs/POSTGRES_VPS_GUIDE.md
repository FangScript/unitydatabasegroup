# Unity Database Group, LLC — VPS PostgreSQL Setup & Operations Guide

**Target Environment:** KVM VPS (6 GB RAM, 120 GB SSD, AlmaLinux 9 or Ubuntu 24.04 LTS), Node.js + Nitro, Nginx reverse proxy.  
**Important:** Detect the actual OS (`cat /etc/os-release`) and resources (`nproc`, `free -h`, `df -h`) before running commands.

---

## 1. Install PostgreSQL 16/17

### Ubuntu 24.04 LTS

```bash
sudo apt update && sudo apt install -y postgresql postgresql-contrib
sudo systemctl enable --now postgresql
```

### AlmaLinux 9 (PostgreSQL 16 module)

```bash
sudo dnf module enable -y postgresql:16
sudo dnf install -y postgresql-server postgresql-contrib
sudo postgresql-setup --initdb
sudo systemctl enable --now postgresql
```

---

## 2. Create Dedicated Role & Database (Least Privilege)

Never use the `postgres` superuser for the application:

```bash
sudo -u postgres psql <<'SQL'
CREATE ROLE unity_app WITH LOGIN PASSWORD 'REPLACE_WITH_STRONG_URL_ENCODED_PASSWORD';
CREATE DATABASE unity_database OWNER unity_app ENCODING 'UTF8';
CREATE DATABASE unity_database_test OWNER unity_app ENCODING 'UTF8';
REVOKE ALL ON DATABASE unity_database FROM PUBLIC;
GRANT CONNECT ON DATABASE unity_database TO unity_app;
SQL
```

---

## 3. Restrict Network & Authentication (`postgresql.conf` & `pg_hba.conf`)

1. Ensure `listen_addresses = '127.0.0.1'` in `postgresql.conf` (never expose port `5432` to the public internet).
2. Ensure `password_encryption = scram-sha-256`.
3. In `pg_hba.conf`, allow only `127.0.0.1/32` and `::1/128` using `scram-sha-256`:
   ```text
   host    unity_database       unity_app    127.0.0.1/32    scram-sha-256
   host    unity_database_test  unity_app    127.0.0.1/32    scram-sha-256
   ```
4. Reload PostgreSQL: `sudo systemctl reload postgresql`.

---

## 4. Conservative 6 GB VPS Tuning (`postgresql.conf`)

Leaves headroom for AlmaLinux/Ubuntu, Nginx, Node.js/Nitro, RAG logic, and backups:

```ini
shared_buffers = 1536MB
effective_cache_size = 4096MB
work_mem = 16MB
maintenance_work_mem = 256MB
max_connections = 60
wal_level = replica
checkpoint_completion_target = 0.9
log_min_duration_statement = 500
autovacuum = on
```

_(Optional)_ Add 2–4 GB swap if not present (`fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile`).

---

## 5. Run Migrations, JSON Import & Admin Bootstrap

```bash
cp .env.example .env
# Edit .env with real DATABASE_URL, UNITY_SESSION_SECRET, and optional AI keys
chmod 600 .env

npm ci
npm run db:migrate
npm run db:import-json
npm run db:verify

BOOTSTRAP_ADMIN_EMAIL="admin@unitydatabasegroup.com" \
BOOTSTRAP_ADMIN_PASSWORD="REPLACE_WITH_STRONG_PASSWORD" \
npm run db:bootstrap-admin
```

---

## 6. Automated Daily Backups & Offsite Sync

1. Store secrets in a root-only env file `/etc/unity-pg-backup.env` (`chmod 600`).
2. Add a daily cron job (`/etc/cron.d/unity-pg-backup`):
   ```cron
   0 2 * * * root set -a && . /etc/unity-pg-backup.env && set +a && /opt/unity/scripts/backup-postgres.sh >> /var/log/unity-pg-backup.log 2>&1
   ```
3. Configure `RCLONE_REMOTE` in `/etc/unity-pg-backup.env` so every daily `.dump` is copied offsite.
4. Periodically test recovery against a staging/test DB using `./scripts/restore-postgres.sh`.

---

## 7. Health Check & Security Checklist

- Health check: `pg_isready -h 127.0.0.1 -p 5432 -d unity_database`
- Verify `5432` is NOT listening publicly: `ss -tulpn | grep 5432` (must show `127.0.0.1:5432`).
- Run test suite against separate test DB: `TEST_DATABASE_URL=... npm test`.
- Build & restart app service only after explicit deployment approval (`npm run build`).

# Production Environment Setup Guide — Unity Database Group, LLC

**Target Domain:** `https://unitydatabasegroup.com`  
**VPS Location:** `/opt/unity/app` (AlmaLinux 9.9)  
**Runtime Stack:** Docker Compose + PostgreSQL 16 + TanStack Start/Nitro (`unity-web`) + IMAP Worker (`unity-email-worker`) + Nginx + Let's Encrypt

---

## 1. Manual Credentials Required From the Owner

Never commit `.env.production` to Git. On the VPS at `/opt/unity/app/.env.production` (`chmod 600`), the owner must supply:

| Variable                      | Description                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `UNITY_IMAGE`                 | Immutable GHCR digest: `ghcr.io/fangscript/unitydatabasegroup@sha256:<digest>` |
| `POSTGRES_PASSWORD`           | Strong random PostgreSQL password (`unity_app` user)                           |
| `DATABASE_URL`                | `postgresql://unity_app:<URL_ENCODED_PASSWORD>@postgres:5432/unity_database`   |
| `UNITY_SESSION_SECRET`        | 64-char hex secret (`openssl rand -hex 32`)                                    |
| `INFO_EMAIL_PASSWORD`         | Namecheap Private Email password for `info@unitydatabasegroup.com`             |
| `CAREER_EMAIL_PASSWORD`       | Namecheap Private Email password for `career@unitydatabasegroup.com`           |
| `GEMINI_API_KEY` _(optional)_ | Gemini API key for RAG assistant (falls back to local RAG if empty)            |
| `OPENAI_API_KEY` _(optional)_ | OpenAI API key if switching LLM provider                                       |

---

## 2. Obtaining the Immutable GHCR Image Digest

1. Open **GitHub → `FangScript/unitydatabasegroup` → Actions → `Release & Deploy`**.
2. Open the latest successful run on `main` (or tag `v*.*.*`).
3. In job **Build, Scan & Publish Immutable Image**, copy the `image_ref` output:
   ```text
   ghcr.io/fangscript/unitydatabasegroup@sha256:<64-hex-digest>
   ```
4. If authenticating GHCR on the VPS (for private packages):
   ```bash
   echo "$GHCR_READ_TOKEN" | docker login ghcr.io -u <github-username> --password-stdin
   ```

---

## 3. Preparing `/opt/unity/app/.env.production` on the VPS

```bash
cd /opt/unity/app
cp .env.production.example .env.production
chmod 600 .env.production
```

Generate strong secrets and URL-encode the PostgreSQL password safely (without printing to shell history logs):

```bash
# Generate 32-byte hex session secret
openssl rand -hex 32

# Generate strong alphanumeric DB password (avoids URL-encoding surprises)
openssl rand -base64 24 | tr -d '/+='
```

If your PostgreSQL password contains special characters (`@`, `:`, `/`, `?`, `#`, `%`, `&`), URL-encode it before placing it in `DATABASE_URL`:

```bash
python3 -c 'import urllib.parse, getpass; print(urllib.parse.quote(getpass.getpass("DB Password: "), safe=""))'
```

Validate the Compose configuration before starting any container:

```bash
docker compose \
  --env-file .env.production \
  -f deploy/compose/compose.production.yml \
  config --quiet
```

---

## 4. Safe TLS / Let's Encrypt Bootstrap (Before Starting `unity.conf`)

`docker/nginx/unity.conf` requires `/etc/letsencrypt/live/unitydatabasegroup.com/fullchain.pem` and `privkey.pem`. Do **not** start HTTPS Nginx before those certificates exist.

1. Create Certbot directories:
   ```bash
   sudo mkdir -p /var/www/certbot /etc/letsencrypt
   ```
2. Temporarily mount `docker/nginx/unity-bootstrap.conf` (HTTP-only ACME challenge) or run Certbot standalone/webroot after DNS A-records point `unitydatabasegroup.com` and `www.unitydatabasegroup.com` to the VPS:
   ```bash
   # Option A: Standalone issuance (before starting nginx on port 80)
   sudo certbot certonly --standalone \
     -d unitydatabasegroup.com -d www.unitydatabasegroup.com \
     --email unitydatabasegroup@gmail.com --agree-tos --non-interactive
   ```
3. Verify certificate files exist:
   ```bash
   sudo ls -l /etc/letsencrypt/live/unitydatabasegroup.com/
   ```

---

## 5. Starting Production Services & Database Migration

```bash
cd /opt/unity/app

# 1. Start PostgreSQL first and wait until healthy
docker compose --env-file .env.production -f deploy/compose/compose.production.yml up -d postgres

# 2. Run Drizzle schema migrations (idempotent)
docker compose --env-file .env.production -f deploy/compose/compose.production.yml run --rm web node scripts/migrate-prod.mjs

# 3. Start web, email-worker, and nginx
docker compose --env-file .env.production -f deploy/compose/compose.production.yml up -d

# 4. Verify container health and endpoints
docker compose --env-file .env.production -f deploy/compose/compose.production.yml ps
curl -fsS https://unitydatabasegroup.com/api/health/live
curl -fsS https://unitydatabasegroup.com/api/health/ready
```

---

## 6. Post-Startup Verification Checklist

1. Log in to `https://unitydatabasegroup.com/admin/email`.
2. Open **Mailbox & Sync Settings** and click **Test IMAP** and **Test SMTP** for both `info@unitydatabasegroup.com` and `career@unitydatabasegroup.com`.
3. Click **Sync Mailboxes Now** and verify threads appear in **Business Inquiries** and **Careers**.
4. Submit a test inquiry on `/contact` and verify:
   - The lead is stored in PostgreSQL (`/admin/leads`).
   - A Gmail alert arrives at `unitydatabasegroup@gmail.com`.
5. Check worker logs without exposing credentials:
   ```bash
   docker compose --env-file .env.production -f deploy/compose/compose.production.yml logs --tail=50 email-worker
   ```

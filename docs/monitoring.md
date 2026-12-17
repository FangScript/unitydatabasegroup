# Monitoring, Logging & Alerting

- **Liveness:** `GET /api/health/live` -> `200 {"status":"ok"}`
- **Readiness:** `GET /api/health/ready` -> `200 {"status":"ready"}` (verifies PostgreSQL connectivity with 2.5s timeout; `503` when unreachable)
- **Structured Logging:** `logStructured()` emits JSON lines to stdout/stderr and redacts secrets (`password`, `secret`, `token`, `cookie`, `apiKey`, `database_url`, `authorization`).
- **VPS Cron Monitor:** Run `deploy/scripts/healthcheck-monitor.sh` every 5 minutes via cron or UptimeRobot/Healthchecks.io to alert on downtime or disk usage >= 85%.
- **Log Rotation:** Configure Docker `json-file` log driver (`max-size: 10m`, `max-file: 5`) in `/etc/docker/daemon.json`.

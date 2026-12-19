# Security Threat Model — Unity Database Group, LLC

**Target Standard:** OWASP ASVS Level 2 (verification baseline — not a certification claim)  
**Domain:** `https://unitydatabasegroup.com`  
**Stack:** React 19, TanStack Start, Nitro, TypeScript, PostgreSQL 16, Drizzle ORM, Docker Compose, Nginx 1.27, Let's Encrypt, GitHub Actions, GHCR

---

## 1. Architecture & Trust Boundaries

```text
[Internet / Anonymous Visitor]
        |  TLS 1.2/1.3 (Let's Encrypt)
        v
[unity-nginx :80/:443]  <--- Trust Boundary 1: Public Edge
        |  Docker internal bridge (unity_internal)
        v
[unity-web :8080 (non-root uid 1001)]  <--- Trust Boundary 2: App / Auth / RBAC
   |             |                 |
   |             v                 v
   |   [/var/lib/unity/private]  [/var/lib/unity/uploads]
   |   (resumes, email att.)     (public CMS media)
   v
[unity-postgres :5432 (internal only)]  <--- Trust Boundary 3: Data Tier
   ^
   |
[unity-email-worker (non-root uid 1001)]  ---> [Namecheap IMAPS :993 / SMTPS :465]
```

## 2. Sensitive Assets

- **Administrator Accounts & Sessions:** `admin_users` (`scrypt` password hashes), `admin_sessions` (SHA-256 hashed 256-bit tokens).
- **Customer Leads & Job Applications:** `leads`, `job_applications`, private resumes (`/var/lib/unity/private/resumes`).
- **Business Mailboxes & Attachments:** `info@unitydatabasegroup.com`, `career@unitydatabasegroup.com`, `email_threads`, `email_messages`, `/var/lib/unity/private/email-attachments`.
- **CMS Content & Visual Builder Trees:** `pages`, `page_documents`, `services`, `blog_posts`, `case_studies`, `site_settings`.
- **Secrets & Keys:** `POSTGRES_PASSWORD`, `DATABASE_URL`, `UNITY_SESSION_SECRET`, `INFO_EMAIL_PASSWORD`, `CAREER_EMAIL_PASSWORD`, `GEMINI_API_KEY` / `OPENAI_API_KEY`, `PROD_SSH_KEY`.

## 3. Key Attack Scenarios & Mitigations

| Scenario                                                     | Trust Boundary          | Control / Mitigation                                                                                                                  |
| ------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Stored XSS via uploaded SVG in `/api/media/*`                | Public Edge → Browser   | `Content-Security-Policy: sandbox` + `X-Content-Type-Options: nosniff`                                                                |
| Unauthorized download of private resumes / email attachments | App / Auth / RBAC       | Session verification (`401`) + RBAC permission checks (`leads:read` / `email:read`, `403`) + path traversal check (`path.basename`)   |
| CSRF on cookie-authenticated server functions                | Browser → `/_serverFn/` | TanStack Start `Sec-Fetch-Site: same-origin` check + `HttpOnly`, `SameSite`, `Secure` cookies                                         |
| Header injection in download filenames / SMTP                | App → Browser / Mail    | Strip `\r`, `\n`, `"`, `\` in `Content-Disposition`; `sanitizeHeaderValue` in SMTP client                                             |
| SQL injection                                                | App → PostgreSQL        | Drizzle ORM parameterized queries (`0` `sql.raw` usages)                                                                              |
| RAG prompt injection / private data leak                     | Public Chat → RAG       | Publication-status filtering before retrieval; no shell/DB/admin tools exposed to LLM                                                 |
| VPS SSH brute-force                                          | Internet → Host `:22`   | Key-based auth + `fail2ban` recommended (see `SECURITY-REMAINING-RISKS.md`)                                                           |
| Supply-chain / container CVEs                                | CI/CD → VPS             | Trivy `CRITICAL` scan gate, `npm audit --omit=dev`, immutable `@sha256:` digests, stripped global `npm`/`corepack`/`yarn`, Dependabot |

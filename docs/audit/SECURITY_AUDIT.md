# Security & Authorization Audit

## Role & Permission Matrix (`src/lib/rbac.ts`)

| Role                        | Key Permissions                                                                                          | Restricted                                                                                            |
| --------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `Super Admin`               | All 36 permissions                                                                                       | Contract approve/sign still gated by `is_authorized_signatory === true` (`canApproveOrSignContracts`) |
| `Administrator`             | All except `users:manage`, `contracts:approve`, `contracts:sign`, `finance:approve`                      | Cannot sign contracts or approve finances                                                             |
| `Content Editor` / `Editor` | `cms:read/write/publish`, `media:write`, `seo:write`, `rag:manage`                                       | No leads, CRM, email, contracts, users, audit                                                         |
| `Lead Manager`              | `cms:read`, `leads:*`, `crm:*` (no `crm:settings`), `email:read/write/send`, `proposals:read/write/send` | No `proposals:approve`, `contracts:*`, `users:*`                                                      |
| `Viewer`                    | `cms:read`, `leads:read`, `proposals:read`                                                               | Read-only; no `crm:view_values` (blocks PDF download)                                                 |

## Verified Controls

- **Dual-gate contract signing:** Requires RBAC permission **and** `is_authorized_signatory = true` (`src/lib/rbac.ts:132-138`).
- **Private files:** `/api/resumes/*`, `/api/email-attachments/*`, `/api/hiring-files/*`, `/api/proposals/:id/pdf`, `/api/contracts/:id/preview` enforce session cookie + RBAC + `Cache-Control: private, no-store` + `X-Content-Type-Options: nosniff` + basename/regex traversal guards.
- **SVG hardening:** `/api/media/*.svg` adds `Content-Security-Policy: sandbox; default-src 'none'; style-src 'unsafe-inline'`.
- **Webhook fail-closed:** `/api/webhooks/esign` returns `503` while disabled or `provider === "documenso"`, and verifies HMAC-SHA256 via `crypto.timingSafeEqual` when active.
- **Env redaction & prod guards:** `src/lib/env.server.ts` enforces `DATABASE_URL` and strong `UNITY_SESSION_SECRET` (`>= 24` chars) in production and redacts secret keys in structured logs.
- **Dependency Audit:** Production (`npm audit --omit=dev --audit-level=high`) = **`0` vulnerabilities** (`domutils` pinned to `4.1.2`). Full audit = `6` dev-only findings (`4` moderate `esbuild`/`drizzle-kit`, `2` high `parse5`/`jsdom`).

## Findings

- **Medium/Info:** `AUD-005` dev-only advisories; `AUD-002` live e-sign intentionally disabled.
- **Gap (Future Phase 3):** No customer/client portal auth realm yet; must remain strictly separate from `admin_users` / `unity_admin_session`.

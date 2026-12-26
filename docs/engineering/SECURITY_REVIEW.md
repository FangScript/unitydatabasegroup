# Security Review Summary

- **Production dependency audit:** `npm audit --omit=dev --audit-level=high` → **`0 vulnerabilities`** (`domutils` pinned to `4.1.2`).
- **Full dependency audit:** `6` dev-only findings (`4` moderate in `esbuild` via `drizzle-kit`, `2` high in `parse5` via `jsdom`); none shipped in production runtime.
- **Authorization & Data Protection:**
  - Explicit granular RBAC permissions enforced server-side (`cms:*`, `leads:*`, `crm:*`, `contracts:*`, `proposals:*`, `email:*`, `recruitment:*`).
  - Private PDF/preview routes (`/api/proposals/:id/pdf`, `/api/contracts/:id/preview`) enforce authentication, RBAC, and private cache headers (`security-guards.test.ts` **7/7 passing**).
  - Signatory pinning (`is_authorized_signatory`) preserved; electronic signing remains disabled pending approval.
  - `unity_intake()` PostgreSQL trigger strictly rejects unpublished or nonexistent vacancies.

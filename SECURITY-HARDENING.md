# Security Hardening Implemented — Unity Database Group, LLC

## 1. Application Hardening ([src/server.ts](file:///e:/unity%20database%20group/project/screenshot-perfect-main/src/server.ts))

- **SVG Sandbox & `nosniff`:** Added `X-Content-Type-Options: nosniff` to `/api/media/*` and `/api/resumes/*`; added `Content-Security-Policy: sandbox; default-src 'none'; style-src 'unsafe-inline'` for `.svg` responses.
- **RBAC Enforcement on Private Files:** Replaced boolean session check with `getAuthorizedSession()` and enforced `hasPermission(session.role, "leads:read")` on `/api/resumes/*` and `hasPermission(session.role, "email:read")` on `/api/email-attachments/*` (`401` unauthenticated, `403` unauthorized role).
- **Safe Header & URI Handling:** Added `sanitizeDispositionFilename()` (strips `\r`, `\n`, `"`, `\`, bounds length) and `safeDecodeURIComponent()` (returns `400 Bad Request` on malformed percent-encoding).
- **Public Read Separation:** `/api/public/cms-state` returns only published public records for anonymous callers (`Vary: Cookie`, `public, max-age=30`) and `private, no-store` for authenticated admins.

## 2. Nginx Hardening ([docker/nginx/unity.conf](file:///e:/unity%20database%20group/project/screenshot-perfect-main/docker/nginx/unity.conf))

- Added `Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()"`.
- Added `Content-Security-Policy-Report-Only` policy for non-breaking violation observation before enforcing strict CSP.
- Added `location ~ /\.(?!well-known) { deny all; }` to block hidden dotfiles (`.env`, `.git`, etc.) while keeping ACME HTTP-01 challenges working.
- Retained `Strict-Transport-Security`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Cross-Origin-Opener-Policy: same-origin`.

## 3. Supply-Chain Hardening ([.github/dependabot.yml](file:///e:/unity%20database%20group/project/screenshot-perfect-main/.github/dependabot.yml))

- Added weekly Dependabot update checks for both `npm` and `github-actions`.

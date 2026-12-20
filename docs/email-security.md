# Business Email Security Controls

- **Authentication & RBAC:** All `/admin/email` actions require an authenticated admin session (`unity_admin_session`) and role permissions (`email:read`, `email:write`, `email:send`, `email:settings`).
- **Stored XSS Prevention:** `sanitizeEmailHtml()` strips `<script>`, inline event handlers, `javascript:` URLs, and blocks remote tracking images by default.
- **Attachment Protection:** Stored outside webroot in `EMAIL_ATTACHMENT_DIR` with UUID keys, 15 MB size cap, blocked executable/HTML/SVG types, PDF magic-byte checks, path-traversal protection, and `Content-Disposition: attachment` behind `/api/email-attachments/:id` (`401` when unauthenticated).
- **SMTP Guardrails:** Rejects CRLF header injection, restricts `From` strictly to `info@` or `career@`, rate-limits outbound sends (20/min/admin), and logs all sends/syncs to `email_audit_logs` without storing or logging passwords.

# Business Email Management System — Implementation Plan

**Project:** Unity Database Group, LLC (`unitydatabasegroup.com`)  
**Mailboxes:** `info@unitydatabasegroup.com` (Business Inquiries), `career@unitydatabasegroup.com` (Careers & Recruitment)  
**Gmail Notification Destination:** `unitydatabasegroup@gmail.com`  
**Email Provider:** Namecheap Private Email (`mail.privateemail.com`, IMAPS `993`, SMTPS `465`)

---

## 1. Existing Architecture Audit

| Module                    | Current Implementation                                                                                                                          | Reuse Plan                                                                                                                                              |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Auth & RBAC**           | `src/db/repositories/auth.repository.ts` (`requireAdminSession`, HMAC HTTP-only cookie), `src/lib/rbac.ts`                                      | Extend `Permission` with `email:read`, `email:write`, `email:send`, `email:settings`                                                                    |
| **Database & Migrations** | PostgreSQL 16 + Drizzle ORM `0.45.4` (`src/db/schema.ts`, `src/db/migrations/0000–0004`)                                                        | Add `email_accounts`, `email_threads`, `email_messages`, `email_attachments`, `email_sync_state`, `email_audit_logs` (`0005` migration)                 |
| **Notifications**         | `src/db/repositories/notifications.repository.ts` (`admin_notifications`)                                                                       | Reuse `createNotification()` for in-app admin bell alerts                                                                                               |
| **Contact & Leads**       | `saveRecordFn` / `upsertRecord("leads", ...)` in `src/lib/cms.ts` + `src/db/repositories/cms.repository.ts`                                     | Send Gmail notification on website contact form submission; support Convert-to-Lead & Link-to-Lead from Business Inquiries                              |
| **Careers & Resumes**     | `submitJobApplicationFn` (`src/lib/cms.ts`), `RESUME_DIR` (`.data/private/resumes`), `/api/resumes/*` auth guard (`src/server.ts`)              | Send Gmail notification on website job application; connect `career@unitydatabasegroup.com` emails to Jobs/Applications with private attachment storage |
| **Admin UI**              | `src/components/unity/admin-shell.tsx`, `src/routes/admin.chatbot*.tsx`, `src/components/unity/rich-text-editor.tsx` (Tiptap), `src/styles.css` | Add **Email Management** section (`admin.email.tsx` + `src/components/unity/email-manager.tsx`) matching Unity's ivory-and-lavender admin theme         |
| **Docker Compose**        | `deploy/compose/compose.production.yml` (`postgres`, `web`, `nginx`)                                                                            | Add `email-worker` service reusing the existing image with PostgreSQL advisory lock coordination                                                        |

---

## 2. Implementation Phases

1. **Database Schema & Migration:** Add the 6 normalized `email_*` tables with foreign keys, unique `(account_id, folder, uidvalidity, provider_uid)` deduplication, and indexes.
2. **Server Email Module (`src/server/email/`):** `config.ts`, `email-security.ts`, `message-parser.ts`, `attachment-service.ts`, `threading-service.ts`, `email-repository.ts`, `imap-client.ts`, `smtp-client.ts`, `notification-service.ts`, `sync-service.ts`, `worker.ts`.
3. **Admin UI & APIs:** Server functions in `src/lib/email-admin.ts` + private attachment route `/api/email-attachments/:id` in `src/server.ts` + 3-pane inbox, Tiptap composer, Leads/Careers linking, and Email Settings in `/admin/email`.
4. **Testing & Docs:** Comprehensive mock-backed Vitest suite (`src/test/business-email.test.ts`), `.env.example`, and documentation under `docs/`.

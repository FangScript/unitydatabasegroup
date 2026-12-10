# Unity Database Group, LLC — CMS Documentation

## 1. Overview

Unity CMS is the server-backed Content Management System for **Unity Database Group, LLC**, built with **TanStack Start**, **Drizzle ORM**, and **PostgreSQL**.

- **Admin Portal URL:** `/admin` (e.g. `http://localhost:8080/admin`)
- **Database Tables:** Defined in [src/db/schema.ts](../src/db/schema.ts)
- **Server RPCs:** Defined in [src/lib/cms.ts](../src/lib/cms.ts)
- **Client State Bridge:** [src/components/unity/demo-context.tsx](../src/components/unity/demo-context.tsx)
- **Admin UI Components:** [admin-shell.tsx](../src/components/unity/admin-shell.tsx), [admin-dashboard.tsx](../src/components/unity/admin-dashboard.tsx), [admin-manager.tsx](../src/components/unity/admin-manager.tsx)

---

## 2. Authentication & Security

- **Password Storage:** Passwords in `admin_users` are hashed with `scrypt` + 16-byte random salt and verified with `crypto.timingSafeEqual` ([auth.repository.ts](../src/db/repositories/auth.repository.ts)).
- **Sessions:** Sign-in creates a revocable server-side row in `admin_sessions` (storing a SHA-256 hash of the token) and sets an HTTP-only `unity_admin_session` cookie (`SameSite=Lax`, `Secure` in production, 7-day TTL).
- **Rate Limiting & Audit Logging:** Failed logins are rate-limited (5 attempts per 15-minute window per email + IP) without revealing account existence. Auth events and CMS mutations are recorded in `audit_logs`.
- **Bootstrap Admin Account:** No default credentials are shipped in production code. Create or reset an admin account on the server with:
  ```sh
  BOOTSTRAP_ADMIN_EMAIL="admin@unitydatabasegroup.com" \
  BOOTSTRAP_ADMIN_PASSWORD="YOUR_STRONG_PASSWORD" \
  npm run db:bootstrap-admin
  ```

---

## 3. CMS Collections

All 10 collections map to normalized PostgreSQL tables and support search, status/category filtering, creation, editing, previewing, and deletion:

| Section (`/admin/$section`) | PostgreSQL Table        | Public Visibility | Notes                                                              |
| :-------------------------- | :---------------------- | :---------------- | :----------------------------------------------------------------- |
| `pages`                     | `pages`                 | `Published` only  | Core page metadata and slugs                                       |
| `services`                  | `services`              | `Published` only  | Syncs with `/services` & RAG corpus                                |
| `case-studies`              | `case_studies`          | `Published` only  | Syncs with `/case-studies` & RAG corpus                            |
| `blog-posts`                | `blog_posts`            | `Published` only  | Syncs with `/insights` & RAG corpus                                |
| `knowledge`                 | `knowledge_items`       | `Published` only  | Q&A entries powering the RAG assistant                             |
| `testimonials`              | `testimonials`          | `Published` only  | Client quotes shown on homepage                                    |
| `partners`                  | `partners`              | `Published` only  | Supported technology platform cards                                |
| `media`                     | `media_assets`          | `Published` only  | Media asset registry                                               |
| `leads`                     | `leads` + `lead_events` | **Admin only**    | Contact form inquiries (`New`, `Contacted`, `Qualified`, `Closed`) |
| `users`                     | `admin_users`           | **Admin only**    | CMS administrator accounts                                         |

---

## 4. Publishing & RAG Integration

- **Draft vs. Published:** Setting a record's status to `Draft` hides it immediately from public routes, `getCmsStateFn` unauthenticated responses, and the RAG corpus.
- **RAG Assistant Sync:** Every time a visitor asks a question in the chat widget, [chat.server.ts](../src/lib/chat.server.ts) queries [knowledge.repository.ts](../src/db/repositories/knowledge.repository.ts) for `Published` `services`, `case_studies`, `blog_posts`, and `knowledge_items`. Updates made in the CMS become searchable as soon as they are published.

---

## 5. Lead Management Workflow

1. Public visitors submit inquiries on `/contact`, which calls `submitLeadFn` ([cms.ts](../src/lib/cms.ts)).
2. [leads.repository.ts](../src/db/repositories/leads.repository.ts) validates the inquiry and runs a transaction inserting into `leads` and `lead_events`.
3. Signed-in administrators view, filter, and update lead statuses (`New` → `Contacted` → `Qualified` → `Closed`) in `/admin/leads`.

---

## 6. Server Functions & CLI Commands

### Server Functions (`src/lib/cms.ts`)

- `getCmsStateFn` — Returns collections + session status (filtering out `Draft`, `leads`, and `users` for unauthenticated callers).
- `loginAdminFn` / `logoutAdminFn` — Authenticates or revokes the server-side admin session.
- `saveCmsRecordFn` / `removeCmsRecordFn` — Admin-authenticated transactional upsert/delete.
- `submitLeadFn` — Public validated contact inquiry submission.
- `chatAssistantFn` — Phase 3 RAG retrieval + Gemini/OpenAI or local fallback response.

### Database CLI Commands (`package.json`)

- `npm run db:generate` — Generate Drizzle SQL migrations from `src/db/schema.ts`.
- `npm run db:migrate` — Apply pending SQL migrations to `DATABASE_URL`.
- `npm run db:import-json` — Back up `.data/cms-db.json` and import records idempotently into PostgreSQL.
- `npm run db:verify` — Compare JSON record counts against PostgreSQL tables.
- `npm run db:bootstrap-admin` — Create/update the initial `Super Admin` account.

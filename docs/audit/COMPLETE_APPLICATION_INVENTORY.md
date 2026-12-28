# Complete Application Inventory

**Baseline:** `main` @ `0a164cf` (`origin/main` matches `0a164cf`) · 227 source files in `src/`.

## Public Routes (20 files)

- `/` (`index.tsx`) — Enterprise homepage & hero carousel (CMS `homepage_config` backed).
- `/about` (`about.tsx`), `/how-we-work` (`how-we-work.tsx`), `/contact` (`contact.tsx`), `/privacy` (`privacy.tsx`), `/terms` (`terms.tsx`).
- `/services` (`services.tsx` / `services.index.tsx` / `services.$slug.tsx`) — 5-division catalog & detail pages.
- `/services/ai-business-automation` (`services.ai-business-automation.tsx` / `index.tsx` / `$aiSlug.tsx`) — 7 AI service pages.
- `/solutions` (`solutions.tsx` / `index.tsx` / `$slug.tsx`).
- `/case-studies` (`case-studies.tsx` / `index.tsx` / `$slug.tsx`).
- `/insights` (`insights.tsx` / `index.tsx` / `$slug.tsx`).
- `/careers` (`careers.tsx`), `/training` (`training.tsx`), `/verify/$code` (`verify.$code.tsx`).
- `/*` (`$.tsx`) — Dynamic CMS page renderer / 404 fallback.

## Admin Routes (14 files)

- `/admin` (`admin.tsx` / `admin.index.tsx`) — Authenticated workspace & executive dashboard.
- `/admin/$section` (`admin.$section.tsx`) — Consolidated manager for `pages`, `services`, `testimonials`, `partners`, `case-studies`, `blog-posts`, `careers`, `recruitment`, `people`, `trainings`, `certificates`, `media`, `knowledge`, `leads` (CRM + proposals tab), `users`, `audit`, `settings`.
- `/admin/pages/new` (`admin.pages.new.tsx`), `/admin/pages/$pageId/builder` (`admin.pages.$pageId.builder.tsx`) — Universal Visual Builder.
- `/admin/services` (`admin.services.tsx`) — Dedicated Services Catalog manager.
- `/admin/contracts` (`admin.contracts.tsx`) — Contracts & templates manager.
- `/admin/email` (`admin.email.tsx`) — Unified business/career mailbox inbox.
- `/admin/chatbot`, `/admin/chatbot/$tab` — RAG AI Studio.
- `/admin/website/{homepage,navigation,footer}` — **Redirect-only compatibility shims** (correctly consolidated into Pages & Universal Visual Builder).

## API Endpoints (`src/server.ts`)

- `GET /api/health/live`, `GET /api/health/ready`
- `GET /api/cms/events` (SSE stream with public/admin event scoping)
- `GET /api/public/cms-state`, `GET /api/public/page-tree`, `POST /api/public/page-view`
- `GET /api/public/certificates/:code` (404 JSON verified)
- `POST /api/webhooks/esign` (fail-closed `503` while disabled / Documenso pending approval)
- `GET /api/proposals/:id/pdf` (auth + `proposals:read` + `crm:view_values`)
- `GET /api/contracts/:id/preview` (auth + `contracts:read`)
- `GET /api/hiring-files/:app/:kind` (auth + `recruitment:manage` + `contracts:read` + SHA-256 verify)
- `GET /api/resumes/:name`, `GET /api/email-attachments/:id`, `GET /api/media/:name`, `GET /sitemap.xml`

## Database & Backend Footprint

- **13 Drizzle migrations** (`0000`–`0012`), **74 tables**, **17 repositories** (`src/db/repositories/`), **19 server modules** (`src/server/`), **41 lib modules** (`src/lib/`), **35 Unity components** (`src/components/unity/`), **22 test files**.

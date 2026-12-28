# Application Architecture Audit

## Confirmed Stack

- **Frontend/SSR:** React 19.2, TanStack Router 1.170, TanStack Start 1.168, Vite 8.1.7, Nitro 3.0-beta, Tailwind CSS v4.3, Radix UI, dnd-kit, TipTap v3, GSAP 3.15, Motion 15.
- **Backend/Data:** PostgreSQL 16, Drizzle ORM 0.45.4 (`pg` driver), Zod v4.6, `pdf-lib`, `imapflow`, `mailparser`, `nodemailer`, `sanitize-html`.
- **Architecture Pattern:** File-based TanStack routes -> Server functions (`src/lib/*-admin.ts`, `src/lib/cms.ts`) & HTTP handlers (`src/server.ts`) -> Repository layer (`src/db/repositories/*`) -> PostgreSQL 16.

## Strengths

- Clean consolidation of Homepage, Global Header/Navigation, and Global Footer into Pages + Universal Visual Builder (`admin.website.*` routes are thin redirect shims).
- Single authoritative source of truth in PostgreSQL with optimistic concurrency (`version` / `draftVersion`).
- Clear separation of internal admin auth (`unity_admin_session`) and public SSR DTO projections.

## Architectural Risks & Gaps

1. **Single-replica SSE:** `src/lib/cms-events.server.ts` uses in-process listeners rather than PostgreSQL `LISTEN/NOTIFY` or Redis pub/sub (`AUD-004`).
2. **Large UI monoliths:** `crm-workspace.tsx` (4,862 lines), `admin-manager.tsx` (3,223 lines), `visual-builder.tsx` (2,874 lines), `proposals-manager.tsx` (2,001 lines), `contracts-manager.tsx` (1,978 lines) increase maintenance friction and code-splitting overhead.
3. **Missing bounded contexts:** No Project/Task Management, Client Portal auth/isolation, Finance/Invoicing ledger, or Support Ticketing modules.

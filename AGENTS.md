## Unity frontend & Phase 2 architecture

- Keep actual public pages in file-based TanStack routes and shared presentation in `src/components/unity`; parent routes render Outlet so detail pages remain reachable.
- Phase 2 uses TanStack Start server functions (`src/lib/cms.ts`) backed by a file-persisted store (`.data/cms-db.json`) and signed HTTP-only admin session cookies, bridged to React via `src/components/unity/demo-context.tsx`.
- Keep seed records and pure validation/filtering rules in `src/lib/demo-data.ts`, with rule tests in `src/test`; public and admin screens share context so CMS edits are consistent.
- Keep branded colors, typography and responsive layouts in semantic tokens and styles in `src/styles.css`; media assets live in `public/assets/`.

## Permanent Full-Stack Implementation Rule

- Every public-facing business feature must be implemented vertically across all applicable layers: database schema & relationships, additive Drizzle migrations, repository layer, business logic & runtime validation, server functions/APIs, authentication & RBAC, CMS admin UI, media management, visual builder integration, SSR & public rendering, publication lifecycle, cache invalidation, navigation, SEO/sitemap, RAG knowledge sync (where applicable), audit history, and automated + browser tests.
- Never implement frontend-only mock features, duplicate sources of truth, or disconnected static arrays. PostgreSQL is the authoritative persistent source for managed business content.
- Keep additive, backward-compatible migrations only; never modify historical applied migrations.
- Preserve existing P0 fixes (role-scoped private data projections, responsive hero WebP rendering, awaited durable contact persistence, accurate legal copy, and atomic optimistic-concurrency draft saves).

## Permanent Architecture Consolidation Rule

- Before introducing any new administrative module, inspect whether an existing module already owns the corresponding business capability.
- Extend existing functionality where appropriate.
- Avoid duplicate administrative routes, competing editors, redundant database representations and fragmented workflows.
- Every new capability must have a clearly defined owner and integrate with the existing application architecture.

## Permanent Acceptance Rule

- A CMS feature is considered fully integrated only when an authorized user can edit it, save it, preview it, publish it and verify the exact published result on the actual anonymous public website.
- Database persistence, successful server-function responses, HTTP 200 responses, passing builds and visible admin controls alone do not establish complete frontend integration.
- Public rendering must be verified independently.

## Persistent Codex context

Start each session with docs/codex/00_PROJECT_CONTEXT.md, docs/codex/08_RESUME_CHECKPOINT.md, docs/codex/05_SECURITY_AND_CONSTRAINTS.md and docs/codex/10_CONTEXT_INDEX.md. Inspect the current working tree, load the assignment-specific context, continue the authorized task and update the resume checkpoint after meaningful work.

# Current architecture and inventory

Audit baseline — FangScript/unitydatabasegroup remote main 1e2765e, local codex/documenso-compat 561c939 plus pre-existing uncommitted Release 3 edits. These reports use repository-relative paths. Main and the working copy are distinct. Production revision, database contents, environment configuration and private screens were not attested. Live observations are anonymous Chrome samples, with no form submissions. No source edit, test migration, deployment or authenticated production test was performed. Tests below describe source coverage, not a new passing run.

## Request and publication paths

```mermaid
flowchart TD
  Visitor --> TLS[Nginx]
  Editor --> TLS
  TLS --> Start[Nitro / TanStack Start / src/server.ts]
  Start --> Router[File routes / __root / Outlet]
  Router --> Loader[Published tree loader on selected routes]
  Loader --> DB[(Unity PostgreSQL 16 via Drizzle)]
  Router --> Seed[React SSR with context defaults]
  Seed --> Browser[Hydration / public-shell / demo-context]
  Browser --> State[GET cms-state / refresh on events]
  Browser --> Home[Home only / GET page-tree / lazy replacement]
  Browser --> Admin[Admin shell and visual builder]
  Admin --> Functions[Server functions in src/lib/cms.ts]
  Functions --> Auth[Session and RBAC]
  Auth --> Repo[Repositories / JSON trees / revisions]
  Repo --> DB
  Repo --> Events[CMS event stream]
  Events --> State
  State --> Start
  Home --> Start
  Functions --> Files[Public uploads and private storage]
  Start --> Files
  Start --> Chat[RAG ingestion / retrieval / LLM]
  Start --> Leads[Leads / notifications]
  Leads --> DB
  Worker[Email worker] --> DB
  Worker --> Mail[IMAP / SMTP]
  Auth -. local hiring work .-> HR[Calendar / contract adapter / personnel]
```

## Verified stack and boundaries

- package.json declares React ^19.2, TanStack React Start 1.168.61, Vite 8.1.7, Nitro 3 beta, Tailwind 4, GSAP 3, dnd-kit 6, Drizzle ^0.45.4 and Zod 4. These are manifest versions. src/routes/__root.tsx supplies document, metadata and error UI. src/routeTree.gen.ts is generated. Index and parameter routes share parent Outlets. src/components/unity holds presentation, page overrides, editor, chat and admin modules. src/styles.css owns the theme and layout.
- src/server.ts handles health, public state, trees, certificates, sitemap, redirects and files alongside Start handlers. src/lib/cms.ts provides typed server functions. src/db/client.server.ts and repositories are the production persistence path. src/lib/demo-data.ts supplies seed records and presentation defaults. src/lib/dev-local-store.server.ts is a separate development fallback. Session verification, salted scrypt and expiring server sessions live in src/db/repositories/auth.repository.ts. Permissions in src/lib/rbac.ts cover Super Admin, Administrator, Content Editor, Lead Manager and Viewer.
- src/db/schema.ts groups pages, services, cases, posts, media, testimonials, partners, settings and redirects with blocks, documents, revisions, reusable blocks, templates and publications. Identity includes users, sessions, invitations, resets and audits. Operations include leads/events, notifications and page views. Chat includes settings, knowledge, documents/chunks, embeddings jobs, conversations/messages, citations, feedback, leads, prompt versions and evaluations. Email has accounts, threads, messages, attachments, sync and audit. Training, certificates, jobs and applications are separate records. Check actual migration journal before relying on schema parity.
- Local migrations 0007–0009 additionally cover clients, contract templates, versions, parties, approvals, signing requests/events, contract audits, candidates, hiring cases/history/mail and personnel. Local /admin/contracts, recruitment and people workflows are pending changes. The compat branch's build pipeline alone does not integrate or launch signing.
- Public inventory is in FRONTEND_AUDIT.md. Admin entry points are admin.tsx, admin.index.tsx, admin.$section.tsx, admin.pages.new.tsx, admin.pages.$pageId.builder.tsx, admin.chatbot.tsx, admin.chatbot.$tab.tsx and admin.email.tsx under src/routes. Dashboard, pages, services, partners, testimonials, studies, blog, jobs, training, certificates, media, knowledge, leads, user controls, audit, settings, chatbot and email are represented. Menu presence does not establish full CRUD or provider availability.
- Public images come from public/assets and uploaded media, with selected WebP variants in media.tsx. Private files have separate handlers. HeroMotion and Reveal use client effects, motion preferences and GSAP. HTML is server-rendered before effects run.

## Delivery and verification

Dockerfile and deploy/compose/compose.production.yml define the Unity runtime with PostgreSQL, web, email worker, persistent storage and proxy configuration under docker/nginx. .github/workflows contains ci, lighthouse, release and separate branch compatibility automation. release.yml reacts to main, version tags and manual requests. deploy/scripts/deploy-production.sh includes backup handling, readiness checks, Nginx validation and rollback. An image rollback does not reverse schema changes. No workflow was triggered for this audit.

src/test includes app-routing, demo-rules, cms-server, visual-builder, ai-services, business-email, rag-enterprise, rbac, db-postgres and deploy-script tests. Local contracts and hiring tests plus scripts/test-hiring.mjs extend that surface. Builder tests exercise nesting, transformations, templates, publication and validation. Add real-browser publication parity, two-session PostgreSQL races, denied-role response assertions, failed contact persistence and mobile keyboard checks. No line-coverage percentage, production uptime or provider delivery is inferred.

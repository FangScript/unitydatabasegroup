# Unity Database Group — Enterprise Architecture

## Stack

- **Frontend / SSR:** React 19, TypeScript, TanStack Start, TanStack Router, Nitro, Vite 8, Tailwind CSS v4, GSAP, Radix UI, dnd-kit.
- **Database:** PostgreSQL 16 + Drizzle ORM (13 additive migrations `0000`–`0012`, 74 tables).
- **Security:** Scrypt password hashes, HTTP-only signed sessions, centralized RBAC (`src/lib/rbac.ts`), explicit server-side permission checks and field-scoped projections.
- **Integrations:** Mock-safe Business Email (IMAP/SMTP), RAG AI Assistant, PDF generation (`pdf-lib`), Documenso compatibility (e-signing disabled until approved).

## Authoritative Data Ownership

- **Public Header & Footer:** `site_settings` (`site_*_config_draft` / `site_*_config_published`) via `__root.tsx` SSR loader.
- **Homepage:** `site_settings` (`homepage_config_draft` / `homepage_config_published`) via `EnterpriseHome`.
- **Standard & Custom Pages:** `pages` + `page_documents`.
- **Service Catalog:** `service_categories` + `services` (5 divisions, 7 AI services).
- **CRM & Sales:** `leads`, `lead_events`, `crm_organizations`, `crm_contacts`, `crm_opportunities`, `crm_opportunity_stage_history`, `crm_tasks`, `clients`.
- **Proposals & Contracts:** `proposals` (with immutable versioned snapshots + `proposal_ref_seq`), `contracts` (locked v1+ amendment drafts, signatory pinning).
- **Recruitment & HR:** `job_postings`, `job_applications` (enforced by `unity_intake()` trigger), `candidate_profiles`, `hiring_cases`, `personnel_profiles`.

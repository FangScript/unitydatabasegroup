# Unity Visual Builder Database & Migration Guide

- **Schema:** `src/db/schema.ts` (`page_documents`, `page_builder_revisions`, `page_templates`, `reusable_blocks`, `page_publications`) migrated via `src/db/migrations/0004_colorful_riptide.sql`.
- **Validation & Safety:** `validateBuilderDocument` (`src/db/repositories/builder.repository.ts`) enforces max depth (24), max nodes (500), unique node IDs, and blocks `javascript:`/`vbscript:` URLs. `CORE_PUBLIC_SLUGS` blocks publishing empty documents.
- **Upgrades:** `getOrInitPageDocument` initializes full public-parity documents (`buildPublicPageDocument`) and safely upgrades untouched v1 fallback rows.
- **Backup:** Pre-repair backup stored at `.data/backups/unity_database_pre_builder_repair.dump`.

# Unity Visual Builder Migration Report

- **Branch:** `feature/unity-visual-builder-complete`
- **Backup:** `.data/backups/unity_database_pre_builder_repair.dump` (`136,433` bytes)
- **Schema Migration:** `src/db/migrations/0004_colorful_riptide.sql` (`page_documents`, `page_builder_revisions`, `page_templates`, `reusable_blocks`, `page_publications`) applied to `unity_database` and `unity_database_test`.
- **Safe Page Upgrades:** `getOrInitPageDocument` (`src/db/repositories/builder.repository.ts`) initializes full public-parity trees (`buildPublicPageDocument`) and upgrades untouched v1 fallback/leaf rows (`draftVersion === 1 && publishedVersion <= 1`) to decomposed `group` (`variant: "service-card"`) trees without overwriting customized pages.
- **Validation & Safety:** `validateBuilderDocument` enforces max depth (`24`), max nodes (`500`), unique IDs, and blocks `javascript:`/`vbscript:` URLs. `CORE_PUBLIC_SLUGS` blocks publishing empty documents.

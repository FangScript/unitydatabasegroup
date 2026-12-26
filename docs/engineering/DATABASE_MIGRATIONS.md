# Database Migrations Summary (`0000`–`0012`)

- **Engine verified:** `PostgreSQL 16.16, compiled by Visual C++ build 1944, 64-bit`
- **Total migrations:** `13/13` applied cleanly via `npx drizzle-kit migrate`
- **Total tables:** `74` public tables
- **Recent additive migrations:**
  - `0010_plain_carmella_unuscione.sql` — Unified service catalog (`service_categories`, extended `services`).
  - `0011_enterprise_crm.sql` — CRM extensions on `leads`, plus `crm_organizations`, `crm_contacts`, `crm_opportunities`, `crm_opportunity_stage_history`, `crm_tasks`.
  - `0012_proposals_and_crm_extensions.sql` — Proposals, immutable snapshots, `proposal_ref_seq`, `crm_activities`, and `clients` extensions.
- **Safety:** All migrations are strictly additive and backward-compatible; historical applied migrations were never rewritten.

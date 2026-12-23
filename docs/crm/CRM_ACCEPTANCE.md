# CRM Acceptance Verification

Executed locally against a disposable **native PostgreSQL 16.16** cluster (12/12 migrations `0000`–`0011` applied) and the built production application (`.output/server/index.mjs`) using Chrome Playwright and synthetic business data only.

## Verification Scope

- Additive migration `0011_enterprise_crm.sql` clean install and schema verification.
- Consolidated `/admin/leads` CRM workspace tabs (Overview, Lead Inbox, Sales Pipeline, Companies & Contacts, Follow-ups, Clients).
- Lead qualification → opportunity creation → Kanban stage transition → concurrent stale-stage rejection.
- Organizations & linked contacts persistence.
- Follow-up scheduling, overdue detection, and completion toggle.
- Idempotent client conversion reusing existing `clients` table.
- Transaction rollback isolation.
- Restricted `Viewer` RBAC denial on `crm:opportunities` and `crm:convert_client`.
- Public website regression check (`/`, `/services`).

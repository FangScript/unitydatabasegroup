# Enterprise CRM Architecture

Extends the existing `Sales & Communication → Leads & Inquiries` route (`/admin/leads`) with zero duplicate sidebar modules or competing databases.

- **Presentation:** `src/components/unity/crm-workspace.tsx` (Overview, Lead Inbox, 9-stage Sales Pipeline Kanban, Companies & Contacts, Follow-ups, Clients) wrapping the existing `CollectionManager`.
- **Server Functions:** `src/lib/crm-admin.ts` with strict RBAC (`leads:read`, `leads:write`, `crm:read_all`, `crm:assign`, `crm:opportunities`, `crm:view_values`, `crm:convert_client`, `crm:settings`).
- **Repository:** `src/db/repositories/crm.repository.ts` — transactional operations with optimistic concurrency (`version`), `lead_events` activity timeline, and `audit_logs`.
- **Reused Entities:** `leads`, `lead_events`, `chatbot_leads`, `clients`, `contracts`, `admin_users`, `audit_logs`.

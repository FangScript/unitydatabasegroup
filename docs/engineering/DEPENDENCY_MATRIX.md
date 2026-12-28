# Dependency Matrix

- **Projects (`projects`, `project_members`, `project_milestones`, `project_tasks`, `project_deliverables`, `time_entries`)** → depends on `clients`, `crm_organizations`, `proposals`, `contracts`, `admin_users`, `personnel_profiles`.
- **Finance (`invoices`, `invoice_items`, `payments`, `expenses`)** → depends on `clients`, `crm_organizations`, `proposals`, `contracts`, `projects`, `admin_users`.
- **Support (`support_tickets`, `ticket_messages`)** → depends on `clients`, `projects`, `admin_users`.
- **Client Portal (`client_users`, `client_memberships`, `client_sessions`)** → depends on `clients`; reads tenant-scoped projections of `projects`, `project_deliverables` (`clientVisible = true`), `invoices` (non-Draft), `support_tickets`. Strictly isolated from `admin_users`.
- **HR Extensions (`leave_requests`, `attendance_records`, `employee_documents`)** → depends on `personnel_profiles`, `admin_users`.

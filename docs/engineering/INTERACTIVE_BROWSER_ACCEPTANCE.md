# Interactive browser evidence

Latest isolated PostgreSQL 16 browser run: 90/90 responsive captures passed at six viewports; no detected overflow, console, page, HTTP, or network errors. The linked browser journeys below passed against the local production build and synthetic records. Live signing remains disabled.

- `signed_pdf_tenant_isolation` — Two independent client users signed in to separate organizations. The owning organization downloaded the exact stored synthetic PDF bytes over HTTP (200); the other signed-in organization received an empty 404; an anonymous request received 401.
- `project_invoice_portal_payment` — Admin created a $100 project and client-linked draft invoice. Portal hid the draft, displayed it after approval and Sent transition, and showed a $50 partial payment after reload. Database links, integer cents, and status were checked.
- `portal_deliverable_approval` — Client administrator approved a project deliverable with feedback; database and refreshed portal matched.
- `client_support_lifecycle` — Client created a project-linked ticket; staff assigned, recorded a private note, sent a public reply, and resolved it. Client could see only the public reply and reopened the ticket by responding; status was verified in PostgreSQL.

[Gallery](../acceptance/final-release/index.html). All 90 captures passed with zero detected overflow, HTTP, console, page or network errors. Other linked journeys in A through H still require browser verification.

- admin_login — Authenticated via /admin login form and loaded dashboard.
- projects_create_ui — Created project "Playwright Interactive Project my5k0m5t-832c90" in /admin/projects UI.
- finance_pdf_download — Downloaded the selected synthetic invoice and parsed the resulting PDF.
- finance_workspace_reports — Verified seeded invoice and switched to Finance Reports tab.
- support_ai_triage_ui — Opened ticket detail and ran AI Triage & Draft Reply in /admin/support.
- hr_workspace_ui — Verified HR employee directory rendered live personnel record.
- bi_ai_briefing_ui — Generated Executive AI Briefing in /admin/bi.
- portal_admin_ui — Verified provisioned portal user listed in /admin/portal.
- client_portal_login_and_tabs — Authenticated on /portal and verified Overview, Projects & Deliverables, Invoices, and Tickets tabs.

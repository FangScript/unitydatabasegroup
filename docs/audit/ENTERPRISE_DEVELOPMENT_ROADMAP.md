# Enterprise Development Roadmap

Dependency-aware sequence preserving all existing working modules (no rewrites):

| Phase       | Scope                                                                                                                                | Reuses                                                         | Est. Effort | Workstreams |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ----------- | ----------: |
| **Phase 0** | Stabilize existing release: commit/push CI #61 fix, pass GitHub CI, verify staging, fix `AUD-003` dashboard sparklines               | `release.yml`, `business-email.test.ts`, `admin-dashboard.tsx` | 1–2 days    |           2 |
| **Phase 1** | Complete commercial readiness: Documenso signing activation (after approval), signatory pinning, client onboarding/offboarding views | `clients`, `contracts`, `proposals`, `crm_*`                   | 1–2 weeks   |           2 |
| **Phase 2** | **Project & Task Management**: projects, milestones, Kanban tasks, time tracking, deliverable approvals                              | `clients`, `contracts`, `personnel_profiles`                   | 3–5 weeks   |           3 |
| **Phase 3** | **Client Portal**: isolated customer auth realm, project visibility, proposals/contracts/docs access                                 | `clients`, `projects`, `proposals`, `contracts`                | 2–4 weeks   |           2 |
| **Phase 4** | **Financial Management & Invoicing**: invoices, recurring billing, payments, expenses, revenue ledger (`bigint` cents)               | `clients`, `proposals`, `contracts`, `projects`                | 3–5 weeks   |           3 |
| **Phase 5** | **HR & Workforce Management**: leave, attendance, reviews, allocation, employee docs                                                 | `personnel_profiles`, `hiring_cases`                           | 2–4 weeks   |           2 |
| **Phase 6** | **Customer Support & Service Ops**: tickets, SLA tracking, email-to-ticket, client portal link                                       | `clients`, `email_*`, Client Portal                            | 2–3 weeks   |           2 |
| **Phase 7** | **AI Business Automation**: internal copilot, workflow automation, proposal assist, cost monitoring                                  | `chatbot_*`, RAG pipeline                                      | 2–4 weeks   |           2 |
| **Phase 8** | **Executive BI**: unified revenue vs pipeline vs cash vs delivery vs HR dashboards + exports                                         | All domain tables                                              | 2–3 weeks   |           2 |
| **Phase 9** | **Production Hardening & HA**: `LISTEN/NOTIFY` SSE, staging load benchmark, PITR restore drills, monitoring                          | `cms-events.server.ts`, `deploy/scripts/`                      | 1–2 weeks   |           2 |

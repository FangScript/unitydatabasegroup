# 50 Acceptance Scenarios Matrix

Evidence sources: `src/test/enterprise-vertical.test.ts`, `src/test/enterprise-operations.test.ts`, `src/test/enterprise-challenger.test.ts`, `src/test/cms-events-pg-pubsub.test.ts`, and `docs/acceptance/enterprise/index.html`.

## Projects (`PRJ01`–`PRJ10`)

| ID    | Scenario                                                    | Status   | Evidence                                                         |
| ----- | ----------------------------------------------------------- | -------- | ---------------------------------------------------------------- |
| PRJ01 | Create project with unique `PRJ-` ref & client link         | **PASS** | `enterprise-operations.test.ts`                                  |
| PRJ02 | Update project status with optimistic `version` check       | **PASS** | `enterprise-operations.test.ts`, `enterprise-challenger.test.ts` |
| PRJ03 | Reject stale concurrent project update                      | **PASS** | `enterprise-challenger.test.ts` #1                               |
| PRJ04 | Add/manage project members                                  | **PASS** | `enterprise-vertical.test.ts`                                    |
| PRJ05 | Create & track milestones                                   | **PASS** | `enterprise-operations.test.ts`                                  |
| PRJ06 | Create/update tasks & `Done` transition                     | **PASS** | `enterprise-operations.test.ts`, `enterprise-vertical.test.ts`   |
| PRJ07 | Reject stale concurrent task update                         | **PASS** | `enterprise-challenger.test.ts` #1                               |
| PRJ08 | Log billable/non-billable time & roll up `actualMinutes`    | **PASS** | `enterprise-operations.test.ts`                                  |
| PRJ09 | Submit & approve time entries / deliverables                | **PASS** | `enterprise-vertical.test.ts`                                    |
| PRJ10 | Render `/admin/projects` across 3 viewports (`0` overflows) | **PASS** | `docs/acceptance/enterprise/ent-projects-*.png`                  |

## Finance (`FIN01`–`FIN10`)

| ID    | Scenario                                                   | Status   | Evidence                                                       |
| ----- | ---------------------------------------------------------- | -------- | -------------------------------------------------------------- |
| FIN01 | Exact integer-cent subtotal, discount, tax bps & total     | **PASS** | `enterprise-operations.test.ts`                                |
| FIN02 | Create invoice with unique `INV-` ref & line items         | **PASS** | `enterprise-operations.test.ts`                                |
| FIN03 | Enforce invoice state machine transitions                  | **PASS** | `enterprise-challenger.test.ts` #2d                            |
| FIN04 | Record partial payment -> `Partially Paid`                 | **PASS** | `enterprise-operations.test.ts`                                |
| FIN05 | Reject overpayment exceeding outstanding balance           | **PASS** | `enterprise-operations.test.ts`                                |
| FIN06 | Reject stale concurrent invoice update                     | **PASS** | `enterprise-challenger.test.ts` #1                             |
| FIN07 | Record & review project expenses                           | **PASS** | `enterprise-operations.test.ts`, `enterprise-vertical.test.ts` |
| FIN08 | Separate currencies in finance summaries                   | **PASS** | `finance.repository.ts` `getFinanceSummary(currency)`          |
| FIN09 | Finance reporting aggregates real DB rows                  | **PASS** | `enterprise-vertical.test.ts`                                  |
| FIN10 | Render `/admin/finance` across 3 viewports (`0` overflows) | **PASS** | `docs/acceptance/enterprise/ent-finance-*.png`                 |

## Client Portal (`CPT01`–`CPT10`)

| ID    | Scenario                                             | Status   | Evidence                                                             |
| ----- | ---------------------------------------------------- | -------- | -------------------------------------------------------------------- |
| CPT01 | Create client portal user & org membership           | **PASS** | `enterprise-operations.test.ts`                                      |
| CPT02 | Reject invalid client password                       | **PASS** | `enterprise-operations.test.ts`                                      |
| CPT03 | Brute-force rate limit & cookie realm isolation      | **PASS** | `enterprise-challenger.test.ts` #2a                                  |
| CPT04 | Cross-tenant isolation (Org A cannot see Org B)      | **PASS** | `enterprise-operations.test.ts`, `enterprise-challenger.test.ts` #2b |
| CPT05 | Hide `Draft` invoices from client portal             | **PASS** | `enterprise-operations.test.ts`                                      |
| CPT06 | Hide `clientVisible = false` deliverables            | **PASS** | `enterprise-operations.test.ts`                                      |
| CPT07 | Switch organization membership & revoke on removal   | **PASS** | `enterprise-vertical.test.ts`, `enterprise-challenger.test.ts` #2b   |
| CPT08 | Client portal ticket reply & rate limit              | **PASS** | `enterprise-vertical.test.ts`, `enterprise-challenger.test.ts` #2f   |
| CPT09 | Admin `/admin/portal` management renders cleanly     | **PASS** | `docs/acceptance/enterprise/ent-portal-admin-*.png`                  |
| CPT10 | `/portal` renders across 3 viewports (`0` overflows) | **PASS** | `docs/acceptance/enterprise/ent-client-portal-*.png`                 |

## Customer Support (`SUP01`–`SUP05`)

| ID    | Scenario                                                    | Status   | Evidence                                       |
| ----- | ----------------------------------------------------------- | -------- | ---------------------------------------------- |
| SUP01 | Create ticket with unique `TKT-` ref & client/project link  | **PASS** | `enterprise-operations.test.ts`                |
| SUP02 | Reject cross-client project linkage on tickets              | **PASS** | `enterprise-challenger.test.ts` #2f            |
| SUP03 | Hide internal notes from client view                        | **PASS** | `enterprise-operations.test.ts`                |
| SUP04 | Optimistic concurrency on ticket status update              | **PASS** | `enterprise-challenger.test.ts` #1             |
| SUP05 | `/admin/support` renders across 3 viewports (`0` overflows) | **PASS** | `docs/acceptance/enterprise/ent-support-*.png` |

## HR & Workforce (`HR01`–`HR05`)

| ID   | Scenario                                                   | Status   | Evidence                                  |
| ---- | ---------------------------------------------------------- | -------- | ----------------------------------------- |
| HR01 | Reuse `personnel_profiles` & list employees                | **PASS** | `enterprise-vertical.test.ts`             |
| HR02 | Leave request creation & approval/rejection                | **PASS** | `enterprise-vertical.test.ts`             |
| HR03 | Attendance upsert & date validation guards                 | **PASS** | `enterprise-challenger.test.ts` #2f       |
| HR04 | Private employee docs block path traversal/null bytes/MIME | **PASS** | `enterprise-challenger.test.ts` #2c       |
| HR05 | `/admin/hr` renders across 3 viewports (`0` overflows)     | **PASS** | `docs/acceptance/enterprise/ent-hr-*.png` |

## Cross-Module Integration (`INT01`–`INT10`)

| ID    | Scenario                                                        | Status   | Evidence                                                     |
| ----- | --------------------------------------------------------------- | -------- | ------------------------------------------------------------ |
| INT01 | Lead → Opportunity → Proposal → Approved PDF                    | **PASS** | `crm.test.ts` (8/8), `proposals.test.ts` (8/8)               |
| INT02 | Internal contract approval & e-sign fail-closed gate            | **PASS** | `contracts.test.ts` (8/8); live signing disabled (`AUD-002`) |
| INT03 | RBAC matrix across BI, Calendar & My Tasks (Viewer leak fixed)  | **PASS** | `enterprise-challenger.test.ts` #2e                          |
| INT04 | `AUD-004` cross-connection PG `LISTEN/NOTIFY` SSE pub/sub       | **PASS** | `cms-events-pg-pubsub.test.ts` (2/2)                         |
| INT05 | Recruitment `validate_intake` trigger & email thread conversion | **PASS** | `business-email.test.ts` (11/11), `hiring.test.ts` (4/4)     |
| INT06 | CMS edit → draft → publish → SSE → public render                | **PASS** | `visual-builder.test.ts` (8/8), `slice3-sync.test.ts` (6/6)  |
| INT07 | `pg_dump` → `psql` full 92-table backup/restore drill           | **PASS** | `docs/acceptance/enterprise/results.json`                    |
| INT08 | `/admin/my-tasks` renders across 3 viewports (`0` overflows)    | **PASS** | `docs/acceptance/enterprise/ent-my-tasks-*.png`              |
| INT09 | `/admin/calendar` renders across 3 viewports (`0` overflows)    | **PASS** | `docs/acceptance/enterprise/ent-calendar-*.png`              |
| INT10 | `/admin/bi` renders across 3 viewports (`0` overflows)          | **PASS** | `docs/acceptance/enterprise/ent-bi-*.png`                    |

**Summary:** `50/50` scenarios **PASS** (with live e-signing intentionally disabled under `AUD-002`).

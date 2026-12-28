# Cross-Module Workflows

| Workflow                                                      | Status   | Verified Path                                                                                    |
| ------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------ |
| A — Inquiry → CRM → Proposal → PDF                            | **PASS** | `crm.test.ts` + `proposals.test.ts` + `security-guards.test.ts`                                  |
| B — Won Opportunity → Client → Contract Draft → Project       | **PASS** | Internal approval verified; live e-signing disabled (`AUD-002`)                                  |
| C — Project → Team → Tasks → Time → Milestones → Deliverables | **PASS** | `enterprise-operations.test.ts` + `enterprise-vertical.test.ts`                                  |
| D — Client Portal Login → Project → Deliverable Visibility    | **PASS** | `enterprise-operations.test.ts` + `enterprise-challenger.test.ts`                                |
| E — Project → Invoice → Portal Visibility → Partial Payment   | **PASS** | `enterprise-operations.test.ts` (`Draft` hidden, `Partially Paid` visible, overpayment rejected) |
| F — Portal → Support Ticket → Internal Note → Public Reply    | **PASS** | `enterprise-operations.test.ts` + `enterprise-challenger.test.ts`                                |
| G — Published Vacancy → Candidate → Hiring → Personnel → HR   | **PASS** | `hiring.test.ts` + `business-email.test.ts` + `enterprise-vertical.test.ts`                      |
| H — Live DB Metrics → Dashboard → Executive BI                | **PASS** | `admin-dashboard.tsx` (`AUD-003` fixed) + `enterprise-challenger.test.ts` #2e                    |

# CRM Workflows

1. **Lead Intake:** Website form, AI chatbot, email conversion, and manual entries flow into `leads` with unique partial `receipt_id` preventing duplicate ingestion.
2. **Qualification → Opportunity:** Transactional `createOpportunityFromLead` creates a `crm_opportunities` record, updates `leads.status = 'Qualified'`, writes `crm_opportunity_stage_history`, `lead_events`, and `audit_logs`.
3. **Pipeline Stage Movement:** `transitionOpportunityStage` uses atomic `WHERE id = $1 AND version = $2` optimistic concurrency across all 9 stages (`New Inquiry` → `Closed Won` / `Closed Lost`).
4. **Follow-ups:** `crm_tasks` tracks `due_at`, computes overdue status dynamically, and logs completions to `audit_logs`.
5. **Client Conversion:** `convertLeadToClient` reuses existing `clients` (lookup by `convertedClientId` or `email` inside a transaction) so repeated conversions are strictly idempotent and link cleanly with `contracts`.

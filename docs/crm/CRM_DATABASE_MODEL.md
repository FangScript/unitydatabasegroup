# CRM Database Model (Migration `0011_enterprise_crm.sql`)

Strictly additive, backward-compatible migration extending existing tables:

## Extended Columns on `leads`

`job_title`, `country`, `website`, `service_division`, `estimated_budget_cents`, `currency`, `tags`, `next_follow_up_at`, `last_activity_at`, `version`, `archived_at`, `converted_client_id → clients.id`, `receipt_id` (unique partial index).

## New Normalized Tables

- `crm_organizations` — legal/trading accounts linked optionally to `clients`.
- `crm_contacts` — multiple contacts per organization with optional `lead_id`.
- `crm_opportunities` — 9-stage pipeline deals with `value_cents` (integer cents), explicit `currency`, `service_division`, `service_ids`, `probability`, `owner_user_id`, `lost_reason`, and optimistic-concurrency `version`.
- `crm_opportunity_stage_history` — immutable transition audit (`from_stage`, `to_stage`, `actor_user_id`, `reason`).
- `crm_tasks` — follow-up tasks linked to leads, opportunities, or organizations with `due_at`, `timezone`, `priority`, and `completed_at`.

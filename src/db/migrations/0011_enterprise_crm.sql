ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "job_title" text DEFAULT '' NOT NULL;
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "country" text DEFAULT '' NOT NULL;
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "website" text DEFAULT '' NOT NULL;
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "service_division" text DEFAULT '' NOT NULL;
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "estimated_budget_cents" bigint;
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "currency" varchar(8) DEFAULT 'USD' NOT NULL;
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "tags" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "next_follow_up_at" timestamp with time zone;
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "last_activity_at" timestamp with time zone;
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone;
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "converted_client_id" text REFERENCES "clients"("id") ON DELETE SET NULL;
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "receipt_id" text;

CREATE UNIQUE INDEX IF NOT EXISTS "leads_receipt_id_unique" ON "leads" ("receipt_id") WHERE "receipt_id" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "leads_archived_at_idx" ON "leads" ("archived_at");

CREATE TABLE IF NOT EXISTS "crm_organizations" (
  "id" text PRIMARY KEY NOT NULL,
  "legal_name" text NOT NULL,
  "website" text DEFAULT '' NOT NULL,
  "industry" text DEFAULT '' NOT NULL,
  "company_size" varchar(64) DEFAULT '' NOT NULL,
  "country" varchar(64) DEFAULT '' NOT NULL,
  "address" text DEFAULT '' NOT NULL,
  "owner_user_id" text REFERENCES "admin_users"("id") ON DELETE SET NULL,
  "client_id" text REFERENCES "clients"("id") ON DELETE SET NULL,
  "notes" text DEFAULT '' NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "archived_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "crm_orgs_name_idx" ON "crm_organizations" ("legal_name");
CREATE INDEX IF NOT EXISTS "crm_orgs_owner_idx" ON "crm_organizations" ("owner_user_id");

CREATE TABLE IF NOT EXISTS "crm_contacts" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text REFERENCES "crm_organizations"("id") ON DELETE SET NULL,
  "lead_id" text REFERENCES "leads"("id") ON DELETE SET NULL,
  "full_name" text NOT NULL,
  "job_title" text DEFAULT '' NOT NULL,
  "email" text DEFAULT '' NOT NULL,
  "phone" text DEFAULT '' NOT NULL,
  "preferred_channel" varchar(32) DEFAULT 'Email' NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "archived_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "crm_contacts_org_idx" ON "crm_contacts" ("organization_id");
CREATE INDEX IF NOT EXISTS "crm_contacts_email_idx" ON "crm_contacts" ("email");

CREATE TABLE IF NOT EXISTS "crm_opportunities" (
  "id" text PRIMARY KEY NOT NULL,
  "title" text NOT NULL,
  "lead_id" text REFERENCES "leads"("id") ON DELETE SET NULL,
  "organization_id" text REFERENCES "crm_organizations"("id") ON DELETE SET NULL,
  "contact_id" text REFERENCES "crm_contacts"("id") ON DELETE SET NULL,
  "client_id" text REFERENCES "clients"("id") ON DELETE SET NULL,
  "service_division" text DEFAULT '' NOT NULL,
  "service_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "stage" varchar(48) DEFAULT 'New Inquiry' NOT NULL,
  "value_cents" bigint,
  "currency" varchar(8) DEFAULT 'USD' NOT NULL,
  "probability" integer DEFAULT 10 NOT NULL,
  "expected_close_date" varchar(32) DEFAULT '' NOT NULL,
  "owner_user_id" text REFERENCES "admin_users"("id") ON DELETE SET NULL,
  "lost_reason" text DEFAULT '' NOT NULL,
  "stage_entered_at" timestamp with time zone DEFAULT now() NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "archived_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "crm_opps_stage_idx" ON "crm_opportunities" ("stage");
CREATE INDEX IF NOT EXISTS "crm_opps_owner_idx" ON "crm_opportunities" ("owner_user_id");
CREATE INDEX IF NOT EXISTS "crm_opps_lead_idx" ON "crm_opportunities" ("lead_id");

CREATE TABLE IF NOT EXISTS "crm_opportunity_stage_history" (
  "id" uuid DEFAULT gen_random_uuid() PRIMARY KEY NOT NULL,
  "opportunity_id" text NOT NULL REFERENCES "crm_opportunities"("id") ON DELETE CASCADE,
  "from_stage" varchar(48) NOT NULL,
  "to_stage" varchar(48) NOT NULL,
  "actor_user_id" text REFERENCES "admin_users"("id") ON DELETE SET NULL,
  "reason" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "crm_opp_hist_opp_idx" ON "crm_opportunity_stage_history" ("opportunity_id");

CREATE TABLE IF NOT EXISTS "crm_tasks" (
  "id" text PRIMARY KEY NOT NULL,
  "title" text NOT NULL,
  "task_type" varchar(32) DEFAULT 'Follow-up' NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "lead_id" text REFERENCES "leads"("id") ON DELETE SET NULL,
  "opportunity_id" text REFERENCES "crm_opportunities"("id") ON DELETE SET NULL,
  "organization_id" text REFERENCES "crm_organizations"("id") ON DELETE SET NULL,
  "assigned_user_id" text REFERENCES "admin_users"("id") ON DELETE SET NULL,
  "due_at" timestamp with time zone,
  "timezone" varchar(64) DEFAULT 'America/New_York' NOT NULL,
  "priority" varchar(16) DEFAULT 'Medium' NOT NULL,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "crm_tasks_assigned_idx" ON "crm_tasks" ("assigned_user_id");
CREATE INDEX IF NOT EXISTS "crm_tasks_due_idx" ON "crm_tasks" ("due_at");

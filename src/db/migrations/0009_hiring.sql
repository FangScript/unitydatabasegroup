CREATE TABLE "candidate_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	CONSTRAINT "candidate_profiles_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "hiring_cases" (
	"application" text PRIMARY KEY NOT NULL,
	"candidate" uuid NOT NULL,
	"job" text NOT NULL,
	"recruiter" text,
	"contract" text,
	"revision" integer DEFAULT 0 NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "hiring_cases_contract_unique" UNIQUE("contract")
);
--> statement-breakpoint
CREATE TABLE "hiring_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application" text NOT NULL,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hiring_mail" (
	"id" text PRIMARY KEY NOT NULL,
	"application" text NOT NULL,
	"recipient" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"due" timestamp with time zone DEFAULT now() NOT NULL,
	"state" text DEFAULT 'Queued' NOT NULL,
	"receipt" text,
	"attempts" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "personnel_profiles" (
	"application" text PRIMARY KEY NOT NULL,
	"contract" text NOT NULL,
	"manager" text NOT NULL,
	"start_date" text NOT NULL,
	"expiration" text,
	"engagement" text NOT NULL,
	"tasks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'Onboarding' NOT NULL,
	CONSTRAINT "personnel_profiles_contract_unique" UNIQUE("contract")
);
--> statement-breakpoint
ALTER TABLE "hiring_cases" ADD CONSTRAINT "hiring_cases_application_job_applications_id_fk" FOREIGN KEY ("application") REFERENCES "public"."job_applications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hiring_cases" ADD CONSTRAINT "hiring_cases_candidate_candidate_profiles_id_fk" FOREIGN KEY ("candidate") REFERENCES "public"."candidate_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hiring_cases" ADD CONSTRAINT "hiring_cases_job_job_postings_id_fk" FOREIGN KEY ("job") REFERENCES "public"."job_postings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hiring_cases" ADD CONSTRAINT "hiring_cases_recruiter_admin_users_id_fk" FOREIGN KEY ("recruiter") REFERENCES "public"."admin_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hiring_cases" ADD CONSTRAINT "hiring_cases_contract_contracts_id_fk" FOREIGN KEY ("contract") REFERENCES "public"."contracts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hiring_events" ADD CONSTRAINT "hiring_events_application_hiring_cases_application_fk" FOREIGN KEY ("application") REFERENCES "public"."hiring_cases"("application") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hiring_mail" ADD CONSTRAINT "hiring_mail_application_hiring_cases_application_fk" FOREIGN KEY ("application") REFERENCES "public"."hiring_cases"("application") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personnel_profiles" ADD CONSTRAINT "personnel_profiles_application_hiring_cases_application_fk" FOREIGN KEY ("application") REFERENCES "public"."hiring_cases"("application") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personnel_profiles" ADD CONSTRAINT "personnel_profiles_contract_contracts_id_fk" FOREIGN KEY ("contract") REFERENCES "public"."contracts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "candidate_job_once" ON "hiring_cases" USING btree ("candidate","job");--> statement-breakpoint
CREATE INDEX "hiring_job" ON "hiring_cases" USING btree ("job");--> statement-breakpoint
CREATE INDEX "hiring_history" ON "hiring_events" USING btree ("application","at");--> statement-breakpoint
CREATE INDEX "hiring_due" ON "hiring_mail" USING btree ("state","due");
--> statement-breakpoint
-- Preserve unmatched historical rows for explicit reconciliation.
INSERT INTO candidate_profiles(email)
SELECT DISTINCT lower(trim(candidate_email)) FROM job_applications WHERE trim(candidate_email)<>'';
--> statement-breakpoint
INSERT INTO hiring_cases(application,candidate,job)
SELECT a.id,c.id,j.id FROM job_applications a JOIN candidate_profiles c ON c.email=lower(trim(a.candidate_email))
JOIN job_postings j ON j.id=a.job_id ORDER BY a.created_at,a.id ON CONFLICT DO NOTHING;
--> statement-breakpoint
CREATE FUNCTION unity_intake() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE profile uuid;
BEGIN
 IF NEW.status NOT IN ('New','Under Review') OR trim(NEW.candidate_email)='' THEN RAISE EXCEPTION 'Invalid intake'; END IF;
 SELECT title INTO NEW.job_title FROM job_postings WHERE id=NEW.job_id AND status='Published' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Select a published job'; END IF;
 NEW.candidate_email:=lower(trim(NEW.candidate_email));
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER validate_intake BEFORE INSERT ON job_applications FOR EACH ROW EXECUTE FUNCTION unity_intake();
--> statement-breakpoint
CREATE FUNCTION unity_link_candidate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE profile uuid;
BEGIN
 INSERT INTO candidate_profiles(email) VALUES(NEW.candidate_email) ON CONFLICT(email) DO UPDATE SET email=excluded.email RETURNING id INTO profile;
 INSERT INTO hiring_cases(application,candidate,job) VALUES(NEW.id,profile,NEW.job_id);
 INSERT INTO hiring_events(application,actor,action,details) VALUES(NEW.id,'intake',NEW.status,jsonb_build_object('source',CASE WHEN NEW.status='New' THEN 'website' ELSE 'email' END,'websiteConsent',NEW.status='New'));
 IF NEW.status='New' THEN
 INSERT INTO hiring_mail(id,application,recipient,subject,body) VALUES(NEW.id||':received',NEW.id,NEW.candidate_email,'Application received','Thank you for applying for '||NEW.job_title||'. Your reference is '||NEW.id);
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER link_candidate AFTER INSERT ON job_applications FOR EACH ROW EXECUTE FUNCTION unity_link_candidate();

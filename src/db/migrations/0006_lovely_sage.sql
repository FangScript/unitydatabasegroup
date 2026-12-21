CREATE TABLE "certificates" (
	"id" text PRIMARY KEY NOT NULL,
	"certificate_code" text NOT NULL,
	"recipient_name" text NOT NULL,
	"recipient_email" text DEFAULT '' NOT NULL,
	"course_id" text DEFAULT '' NOT NULL,
	"course_title" text DEFAULT '' NOT NULL,
	"status" varchar(32) DEFAULT 'Pending' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"display_date" text DEFAULT '' NOT NULL,
	"issued_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_reason" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "certificates_certificate_code_unique" UNIQUE("certificate_code")
);
--> statement-breakpoint
CREATE TABLE "job_applications" (
	"id" text PRIMARY KEY NOT NULL,
	"job_id" text DEFAULT '' NOT NULL,
	"job_title" text DEFAULT '' NOT NULL,
	"candidate_name" text NOT NULL,
	"candidate_email" text NOT NULL,
	"phone_or_role" text DEFAULT '' NOT NULL,
	"resume_filename" text DEFAULT '' NOT NULL,
	"resume_url" text DEFAULT '' NOT NULL,
	"cover_note" text DEFAULT '' NOT NULL,
	"status" varchar(32) DEFAULT 'New' NOT NULL,
	"ai_score" integer,
	"ai_reason" text DEFAULT '' NOT NULL,
	"display_date" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_postings" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"subtitle" text DEFAULT '' NOT NULL,
	"category" text DEFAULT '' NOT NULL,
	"status" varchar(32) DEFAULT 'Published' NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"image" text DEFAULT '' NOT NULL,
	"display_date" text DEFAULT '' NOT NULL,
	"role_type" text DEFAULT '' NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "training_courses" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text DEFAULT '' NOT NULL,
	"title" text NOT NULL,
	"subtitle" text DEFAULT '' NOT NULL,
	"category" text DEFAULT 'Training' NOT NULL,
	"status" varchar(32) DEFAULT 'Published' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"image" text DEFAULT '' NOT NULL,
	"display_date" text DEFAULT '' NOT NULL,
	"duration" text DEFAULT '' NOT NULL,
	"delivery_method" text DEFAULT '' NOT NULL,
	"price_usd" integer,
	"certificate_eligible" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "certificates_status_idx" ON "certificates" USING btree ("status");--> statement-breakpoint
CREATE INDEX "certificates_code_idx" ON "certificates" USING btree ("certificate_code");--> statement-breakpoint
CREATE INDEX "job_applications_status_idx" ON "job_applications" USING btree ("status");--> statement-breakpoint
CREATE INDEX "job_applications_job_idx" ON "job_applications" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "job_postings_status_idx" ON "job_postings" USING btree ("status");--> statement-breakpoint
CREATE INDEX "training_courses_status_idx" ON "training_courses" USING btree ("status");
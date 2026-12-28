ALTER TABLE "employee_documents" ADD COLUMN "original_filename" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "employee_documents" ADD COLUMN "byte_size" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "employee_documents" ADD COLUMN "sha256" varchar(64) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "employee_documents" ADD COLUMN "archived_at" timestamp with time zone;
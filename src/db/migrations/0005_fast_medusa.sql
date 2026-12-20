CREATE TABLE "email_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"email_address" text NOT NULL,
	"display_name" text NOT NULL,
	"provider" varchar(32) DEFAULT 'namecheap' NOT NULL,
	"account_type" varchar(24) DEFAULT 'business' NOT NULL,
	"status" varchar(32) DEFAULT 'Disconnected' NOT NULL,
	"last_sync_at" timestamp with time zone,
	"last_sync_error" text DEFAULT '' NOT NULL,
	"smtp_status" varchar(32) DEFAULT 'Unknown' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_accounts_email_address_unique" UNIQUE("email_address")
);
--> statement-breakpoint
CREATE TABLE "email_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"original_filename" text NOT NULL,
	"storage_key" text NOT NULL,
	"mime_type" varchar(160) NOT NULL,
	"size_bytes" integer DEFAULT 0 NOT NULL,
	"sha256" varchar(64) DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_user_id" text,
	"action" varchar(64) NOT NULL,
	"message_ref" text DEFAULT '' NOT NULL,
	"result" varchar(24) DEFAULT 'success' NOT NULL,
	"details" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"folder" varchar(64) DEFAULT 'INBOX' NOT NULL,
	"uid_validity" text DEFAULT '0' NOT NULL,
	"provider_uid" integer DEFAULT 0 NOT NULL,
	"internet_message_id" text DEFAULT '' NOT NULL,
	"in_reply_to" text DEFAULT '' NOT NULL,
	"references_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sender_name" text DEFAULT '' NOT NULL,
	"sender_email" text DEFAULT '' NOT NULL,
	"recipients_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cc_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"subject" text DEFAULT '(No Subject)' NOT NULL,
	"text_body" text DEFAULT '' NOT NULL,
	"sanitized_html_body" text DEFAULT '' NOT NULL,
	"snippet" text DEFAULT '' NOT NULL,
	"received_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"direction" varchar(16) DEFAULT 'incoming' NOT NULL,
	"is_read" boolean DEFAULT false NOT NULL,
	"delivery_status" varchar(24) DEFAULT 'received' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_sync_state" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" text NOT NULL,
	"folder" varchar(64) DEFAULT 'INBOX' NOT NULL,
	"uid_validity" text DEFAULT '0' NOT NULL,
	"last_processed_uid" integer DEFAULT 0 NOT NULL,
	"last_success_at" timestamp with time zone,
	"error_status" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" text NOT NULL,
	"mailbox_key" varchar(32) DEFAULT 'info' NOT NULL,
	"subject" text DEFAULT '(No Subject)' NOT NULL,
	"normalized_subject" text DEFAULT '' NOT NULL,
	"latest_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"assigned_admin_id" text,
	"status" varchar(24) DEFAULT 'Open' NOT NULL,
	"priority" varchar(24) DEFAULT 'Normal' NOT NULL,
	"category" varchar(48) DEFAULT 'Business Inquiry' NOT NULL,
	"starred" boolean DEFAULT false NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"unread_count" integer DEFAULT 0 NOT NULL,
	"linked_lead_id" text,
	"linked_job_id" text DEFAULT '' NOT NULL,
	"linked_application_id" text DEFAULT '' NOT NULL,
	"internal_notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "email_attachments" ADD CONSTRAINT "email_attachments_message_id_email_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."email_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_audit_logs" ADD CONSTRAINT "email_audit_logs_admin_user_id_admin_users_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_thread_id_email_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."email_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_account_id_email_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."email_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_sync_state" ADD CONSTRAINT "email_sync_state_account_id_email_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."email_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_threads" ADD CONSTRAINT "email_threads_account_id_email_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."email_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_threads" ADD CONSTRAINT "email_threads_assigned_admin_id_admin_users_id_fk" FOREIGN KEY ("assigned_admin_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_threads" ADD CONSTRAINT "email_threads_linked_lead_id_leads_id_fk" FOREIGN KEY ("linked_lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_attachments_msg_idx" ON "email_attachments" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "email_audit_logs_created_idx" ON "email_audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "email_messages_imap_uid_idx" ON "email_messages" USING btree ("account_id","folder","uid_validity","provider_uid");--> statement-breakpoint
CREATE INDEX "email_messages_thread_idx" ON "email_messages" USING btree ("thread_id","created_at");--> statement-breakpoint
CREATE INDEX "email_messages_internet_id_idx" ON "email_messages" USING btree ("internet_message_id");--> statement-breakpoint
CREATE UNIQUE INDEX "email_sync_state_acc_folder_idx" ON "email_sync_state" USING btree ("account_id","folder");--> statement-breakpoint
CREATE INDEX "email_threads_account_latest_idx" ON "email_threads" USING btree ("account_id","latest_message_at");--> statement-breakpoint
CREATE INDEX "email_threads_category_archived_idx" ON "email_threads" USING btree ("category","archived");
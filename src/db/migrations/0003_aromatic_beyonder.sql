CREATE TABLE "chatbot_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" text NOT NULL,
	"source_type" varchar(32) NOT NULL,
	"source_title" text NOT NULL,
	"canonical_url" text DEFAULT '' NOT NULL,
	"chunk_index" integer DEFAULT 0 NOT NULL,
	"content" text NOT NULL,
	"content_hash" text NOT NULL,
	"status" varchar(32) DEFAULT 'Published' NOT NULL,
	"embedding_model" text DEFAULT 'unity-lexical-hash-v1' NOT NULL,
	"embedding_dimensions" integer DEFAULT 128 NOT NULL,
	"embedding_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chatbot_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visitor_id" text DEFAULT '' NOT NULL,
	"title" text DEFAULT 'New conversation' NOT NULL,
	"model_used" text DEFAULT 'local' NOT NULL,
	"lead_status" varchar(32) DEFAULT 'None' NOT NULL,
	"escalated" boolean DEFAULT false NOT NULL,
	"flagged" boolean DEFAULT false NOT NULL,
	"is_playground" boolean DEFAULT false NOT NULL,
	"message_count" integer DEFAULT 0 NOT NULL,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chatbot_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" text NOT NULL,
	"filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"file_size" integer DEFAULT 0 NOT NULL,
	"storage_path" text DEFAULT '' NOT NULL,
	"extracted_text" text DEFAULT '' NOT NULL,
	"status" varchar(32) DEFAULT 'Uploaded' NOT NULL,
	"chunk_count" integer DEFAULT 0 NOT NULL,
	"error_message" text DEFAULT '' NOT NULL,
	"uploaded_by" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chatbot_embedding_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" text NOT NULL,
	"job_type" varchar(32) DEFAULT 'reindex' NOT NULL,
	"status" varchar(32) DEFAULT 'Pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"total_chunks" integer DEFAULT 0 NOT NULL,
	"processed_chunks" integer DEFAULT 0 NOT NULL,
	"error_message" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chatbot_evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"question" text NOT NULL,
	"expected_source" text DEFAULT '' NOT NULL,
	"expected_facts" text DEFAULT '' NOT NULL,
	"should_escalate" boolean DEFAULT false NOT NULL,
	"last_answer" text DEFAULT '' NOT NULL,
	"last_score" double precision DEFAULT 0 NOT NULL,
	"passed" boolean DEFAULT false NOT NULL,
	"last_run_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chatbot_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"rating" varchar(16) NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chatbot_knowledge_sources" (
	"id" text PRIMARY KEY NOT NULL,
	"source_type" varchar(32) NOT NULL,
	"title" text NOT NULL,
	"url" text DEFAULT '' NOT NULL,
	"status" varchar(32) DEFAULT 'Published' NOT NULL,
	"sync_mode" varchar(32) DEFAULT 'auto' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"content_hash" text DEFAULT '' NOT NULL,
	"last_indexed_at" timestamp with time zone,
	"error_message" text DEFAULT '' NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chatbot_leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid,
	"lead_id" text NOT NULL,
	"service_interest" text DEFAULT '' NOT NULL,
	"consent_given" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chatbot_message_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"chunk_id" text DEFAULT '' NOT NULL,
	"source_title" text NOT NULL,
	"source_url" text NOT NULL,
	"score" double precision DEFAULT 0 NOT NULL,
	"excerpt" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chatbot_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"role" varchar(16) NOT NULL,
	"content" text NOT NULL,
	"model" text DEFAULT 'local' NOT NULL,
	"latency_ms" integer DEFAULT 0 NOT NULL,
	"prompt_tokens" integer DEFAULT 0 NOT NULL,
	"completion_tokens" integer DEFAULT 0 NOT NULL,
	"fallback_used" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chatbot_prompt_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version" integer NOT NULL,
	"status" varchar(32) DEFAULT 'Draft' NOT NULL,
	"assistant_name" text DEFAULT 'Unity AI Assistant' NOT NULL,
	"welcome_message" text DEFAULT 'Hello! Welcome to Unity. How can I help you with your database and cloud challenges today?' NOT NULL,
	"communication_style" text DEFAULT 'Professional, clear, consultative, and concise' NOT NULL,
	"supported_languages" text DEFAULT 'English' NOT NULL,
	"response_length" varchar(32) DEFAULT 'concise' NOT NULL,
	"suggested_questions" jsonb DEFAULT '["What services does Unity offer?","Which database platforms do you support?","Do you provide ongoing DBA support?","How can I request a consultation?"]'::jsonb NOT NULL,
	"escalation_wording" text DEFAULT 'Would you like to share your contact details or visit our Contact page so a Unity specialist can follow up?' NOT NULL,
	"business_instructions" text DEFAULT 'Focus on Unity Database Group''s database performance, data security, cloud readiness, reporting & insights, and ongoing DBA support capabilities.' NOT NULL,
	"created_by" text DEFAULT 'admin' NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chatbot_settings" (
	"id" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"display_name" text DEFAULT 'Unity AI Assistant' NOT NULL,
	"default_language" varchar(32) DEFAULT 'en' NOT NULL,
	"welcome_message" text DEFAULT 'Hello! Welcome to Unity. How can I help you with your database and cloud challenges today?' NOT NULL,
	"availability_message" text DEFAULT 'Here to help you move forward' NOT NULL,
	"ai_provider" varchar(32) DEFAULT 'gemini' NOT NULL,
	"ai_model" text DEFAULT 'gemini-2.5-flash' NOT NULL,
	"fallback_provider" varchar(32) DEFAULT 'local' NOT NULL,
	"temperature" double precision DEFAULT 0.3 NOT NULL,
	"max_output_tokens" integer DEFAULT 450 NOT NULL,
	"timeout_ms" integer DEFAULT 15000 NOT NULL,
	"streaming_enabled" boolean DEFAULT true NOT NULL,
	"embedding_provider" varchar(32) DEFAULT 'local' NOT NULL,
	"embedding_model" text DEFAULT 'unity-lexical-hash-v1' NOT NULL,
	"embedding_dimensions" integer DEFAULT 128 NOT NULL,
	"embedding_batch_size" integer DEFAULT 16 NOT NULL,
	"search_mode" varchar(32) DEFAULT 'hybrid' NOT NULL,
	"top_k" integer DEFAULT 5 NOT NULL,
	"vector_weight" double precision DEFAULT 0.6 NOT NULL,
	"keyword_weight" double precision DEFAULT 0.4 NOT NULL,
	"rerank_enabled" boolean DEFAULT true NOT NULL,
	"context_token_budget" integer DEFAULT 2400 NOT NULL,
	"grounding_policy" varchar(32) DEFAULT 'strict' NOT NULL,
	"history_length" integer DEFAULT 8 NOT NULL,
	"retention_days" integer DEFAULT 90 NOT NULL,
	"store_transcripts" boolean DEFAULT true NOT NULL,
	"collect_feedback" boolean DEFAULT true NOT NULL,
	"lead_capture_enabled" boolean DEFAULT true NOT NULL,
	"lead_require_phone" boolean DEFAULT false NOT NULL,
	"lead_escalation_message" text DEFAULT 'Would you like to share your contact details so a Unity database specialist can follow up?' NOT NULL,
	"rate_limit_per_minute" integer DEFAULT 30 NOT NULL,
	"max_message_length" integer DEFAULT 1000 NOT NULL,
	"allowed_origins" text DEFAULT '*' NOT NULL,
	"appearance" jsonb DEFAULT '{"primaryColor":"#5a287f","secondaryColor":"#f3ebfb","headerBg":"linear-gradient(135deg, #4b1d70, #7c3aed)","position":"bottom-right","desktopWidth":380,"showCitations":true,"showFeedback":true,"showLeadForm":true,"autoGreeting":true,"suggestedQuestions":["What services does Unity offer?","Which database platforms do you support?","Do you provide ongoing DBA support?","How can I request a consultation?"]}'::jsonb NOT NULL,
	"monitoring" jsonb DEFAULT '{"errorAlertsEnabled":true,"dailyTokenLimit":500000,"costAlertUsd":25}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chatbot_chunks" ADD CONSTRAINT "chatbot_chunks_source_id_chatbot_knowledge_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."chatbot_knowledge_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatbot_documents" ADD CONSTRAINT "chatbot_documents_source_id_chatbot_knowledge_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."chatbot_knowledge_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatbot_feedback" ADD CONSTRAINT "chatbot_feedback_conversation_id_chatbot_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."chatbot_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatbot_feedback" ADD CONSTRAINT "chatbot_feedback_message_id_chatbot_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."chatbot_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatbot_leads" ADD CONSTRAINT "chatbot_leads_conversation_id_chatbot_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."chatbot_conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatbot_leads" ADD CONSTRAINT "chatbot_leads_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatbot_message_sources" ADD CONSTRAINT "chatbot_message_sources_message_id_chatbot_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."chatbot_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatbot_messages" ADD CONSTRAINT "chatbot_messages_conversation_id_chatbot_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."chatbot_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chatbot_chunks_source_idx" ON "chatbot_chunks" USING btree ("source_id","chunk_index");--> statement-breakpoint
CREATE INDEX "chatbot_chunks_status_model_idx" ON "chatbot_chunks" USING btree ("status","embedding_model");--> statement-breakpoint
CREATE INDEX "chatbot_conv_activity_idx" ON "chatbot_conversations" USING btree ("last_activity_at");--> statement-breakpoint
CREATE INDEX "chatbot_conv_playground_idx" ON "chatbot_conversations" USING btree ("is_playground");--> statement-breakpoint
CREATE INDEX "chatbot_docs_source_idx" ON "chatbot_documents" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "chatbot_docs_status_idx" ON "chatbot_documents" USING btree ("status");--> statement-breakpoint
CREATE INDEX "chatbot_jobs_status_idx" ON "chatbot_embedding_jobs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "chatbot_jobs_source_idx" ON "chatbot_embedding_jobs" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "chatbot_evals_created_idx" ON "chatbot_evaluations" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "chatbot_feedback_conv_idx" ON "chatbot_feedback" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "chatbot_sources_type_status_idx" ON "chatbot_knowledge_sources" USING btree ("source_type","status");--> statement-breakpoint
CREATE INDEX "chatbot_sources_enabled_idx" ON "chatbot_knowledge_sources" USING btree ("enabled");--> statement-breakpoint
CREATE INDEX "chatbot_leads_lead_idx" ON "chatbot_leads" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "chatbot_msg_sources_msg_idx" ON "chatbot_message_sources" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "chatbot_msgs_conv_created_idx" ON "chatbot_messages" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE INDEX "chatbot_prompts_status_idx" ON "chatbot_prompt_versions" USING btree ("status","version");

--> statement-breakpoint
ALTER TABLE "chatbot_chunks" ADD COLUMN IF NOT EXISTS "search_tsv" tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce("source_title", '') || ' ' || "content")) STORED;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chatbot_chunks_search_tsv_idx" ON "chatbot_chunks" USING GIN ("search_tsv");

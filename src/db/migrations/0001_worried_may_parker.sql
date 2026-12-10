CREATE TABLE "page_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"path" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_settings" (
	"id" text PRIMARY KEY NOT NULL,
	"company_name" text DEFAULT 'Unity Database Group, LLC' NOT NULL,
	"tagline" text DEFAULT 'Unified Data. Unlimited Possibilities.' NOT NULL,
	"contact_email" text DEFAULT 'hello@unity.example' NOT NULL,
	"phone" text DEFAULT 'Contact details to be confirmed' NOT NULL,
	"address" text DEFAULT '2004 State Room Dr., Stafford, VA 22554' NOT NULL,
	"seo_title" text DEFAULT 'Database & Cloud Consulting | Unity Database Group, LLC' NOT NULL,
	"seo_description" text DEFAULT 'Expert database and cloud consulting for a stronger, future-ready business.' NOT NULL,
	"chatbot_greeting" text DEFAULT 'Hello! Welcome to Unity. How can I help you with your database and cloud challenges today?' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "page_views_created_at_idx" ON "page_views" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "page_views_path_idx" ON "page_views" USING btree ("path");
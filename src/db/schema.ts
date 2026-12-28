import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type { BuilderDocument, BuilderNode } from "../lib/builder/types";

export const pages = pgTable(
  "pages",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    status: varchar("status", { length: 32 }).notNull().default("Published"),
    content: text("content").notNull().default(""),
    image: text("image").notNull().default(""),
    displayDate: text("display_date").notNull().default(""),
    seoTitle: text("seo_title").notNull().default(""),
    seoDescription: text("seo_description").notNull().default(""),
    canonicalUrl: text("canonical_url").notNull().default(""),
    ogTitle: text("og_title").notNull().default(""),
    ogDescription: text("og_description").notNull().default(""),
    ogImage: text("og_image").notNull().default(""),
    robots: varchar("robots", { length: 64 }).notNull().default("index, follow"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    updatedBy: text("updated_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("pages_status_idx").on(table.status),
    index("pages_scheduled_at_idx").on(table.scheduledAt),
  ],
);

export type ServiceHeroConfig = {
  headline?: string;
  highlightedText?: string;
  supportingDescription?: string;
  heroImage?: string;
  mobileImage?: string;
  primaryCtaLabel?: string;
  primaryCtaHref?: string;
  secondaryCtaLabel?: string;
  secondaryCtaHref?: string;
};

export type ServiceContentConfig = {
  overview?: string;
  businessProblems?: string[];
  proposedSolutions?: string[];
  coreCapabilities?: string[];
  benefits?: string[];
  deliverables?: string[];
  engagementModels?: string[];
  faqs?: { question: string; answer: string }[];
  useCases?: { title: string; description: string }[];
};

export type ServiceTechnicalConfig = {
  architectureDiagram?: string;
  workflowSteps?: { title: string; detail: string }[];
  integrations?: string[];
  technologyStack?: string[];
  methodology?: string;
  limitations?: string[];
};

export type ServiceMediaConfig = {
  heroIllustration?: string;
  cardIllustration?: string;
  serviceIcon?: string;
  supportingImages?: string[];
  workflowDiagrams?: string[];
  mobileVariant?: string;
  socialImage?: string;
  altText?: string;
};

export type ServiceRelationshipsConfig = {
  relatedServiceIds?: string[];
  relatedTechnologies?: string[];
  relatedIndustries?: string[];
  relatedSolutions?: string[];
  relatedCaseStudyIds?: string[];
  relatedInsightIds?: string[];
};

export const serviceCategories = pgTable(
  "service_categories",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    headline: text("headline").notNull().default(""),
    description: text("description").notNull().default(""),
    icon: text("icon").notNull().default("layers"),
    illustration: text("illustration").notNull().default(""),
    heroImage: text("hero_image").notNull().default(""),
    displayOrder: integer("display_order").notNull().default(0),
    showInNav: boolean("show_in_nav").notNull().default(true),
    showOnHomepage: boolean("show_on_homepage").notNull().default(true),
    status: varchar("status", { length: 32 }).notNull().default("Published"),
    seoTitle: text("seo_title").notNull().default(""),
    seoDescription: text("seo_description").notNull().default(""),
    canonicalUrl: text("canonical_url").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("service_categories_status_idx").on(table.status),
    index("service_categories_order_idx").on(table.displayOrder),
  ],
);

export const services = pgTable(
  "services",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    subtitle: text("subtitle").notNull().default(""),
    category: text("category").notNull().default(""),
    categoryId: text("category_id").references(() => serviceCategories.id, {
      onDelete: "set null",
    }),
    sourceKey: text("source_key").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Published"),
    description: text("description").notNull().default(""),
    image: text("image").notNull().default(""),
    displayDate: text("display_date").notNull().default(""),
    displayOrder: integer("display_order").notNull().default(0),
    featured: boolean("featured").notNull().default(false),
    showOnHomepage: boolean("show_on_homepage").notNull().default(true),
    showInNav: boolean("show_in_nav").notNull().default(true),
    heroConfig: jsonb("hero_config").$type<ServiceHeroConfig>(),
    contentConfig: jsonb("content_config").$type<ServiceContentConfig>(),
    technicalConfig: jsonb("technical_config").$type<ServiceTechnicalConfig>(),
    mediaConfig: jsonb("media_config").$type<ServiceMediaConfig>(),
    relationshipsConfig: jsonb("relationships_config").$type<ServiceRelationshipsConfig>(),
    seoTitle: text("seo_title").notNull().default(""),
    seoDescription: text("seo_description").notNull().default(""),
    canonicalUrl: text("canonical_url").notNull().default(""),
    ogTitle: text("og_title").notNull().default(""),
    ogDescription: text("og_description").notNull().default(""),
    ogImage: text("og_image").notNull().default(""),
    robots: varchar("robots", { length: 64 }).notNull().default("index, follow"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    updatedBy: text("updated_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("services_status_idx").on(table.status),
    index("services_category_id_idx").on(table.categoryId),
    index("services_order_idx").on(table.displayOrder),
  ],
);

export const caseStudies = pgTable(
  "case_studies",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    subtitle: text("subtitle").notNull().default(""),
    category: text("category").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Published"),
    content: text("content").notNull().default(""),
    image: text("image").notNull().default(""),
    displayDate: text("display_date").notNull().default(""),
    seoTitle: text("seo_title").notNull().default(""),
    seoDescription: text("seo_description").notNull().default(""),
    canonicalUrl: text("canonical_url").notNull().default(""),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    updatedBy: text("updated_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("case_studies_status_idx").on(table.status),
    index("case_studies_created_at_idx").on(table.createdAt),
  ],
);

export const blogPosts = pgTable(
  "blog_posts",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    subtitle: text("subtitle").notNull().default(""),
    category: text("category").notNull().default(""),
    author: text("author").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Published"),
    content: text("content").notNull().default(""),
    image: text("image").notNull().default(""),
    displayDate: text("display_date").notNull().default(""),
    seoTitle: text("seo_title").notNull().default(""),
    seoDescription: text("seo_description").notNull().default(""),
    canonicalUrl: text("canonical_url").notNull().default(""),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    updatedBy: text("updated_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("blog_posts_status_idx").on(table.status),
    index("blog_posts_created_at_idx").on(table.createdAt),
  ],
);

export const knowledgeItems = pgTable(
  "knowledge_items",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    question: text("question").notNull(),
    answer: text("answer").notNull().default(""),
    category: text("category").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Published"),
    displayDate: text("display_date").notNull().default(""),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    updatedBy: text("updated_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("knowledge_items_status_idx").on(table.status)],
);

export const testimonials = pgTable(
  "testimonials",
  {
    id: text("id").primaryKey(),
    authorName: text("author_name").notNull(),
    authorTitle: text("author_title").notNull().default(""),
    company: text("company").notNull().default(""),
    quote: text("quote").notNull().default(""),
    avatar: text("avatar").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Published"),
    displayDate: text("display_date").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("testimonials_status_idx").on(table.status)],
);

export const partners = pgTable(
  "partners",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    category: text("category").notNull().default(""),
    description: text("description").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Published"),
    displayDate: text("display_date").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("partners_status_idx").on(table.status)],
);

export const mediaAssets = pgTable(
  "media_assets",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    filename: text("filename").notNull().default(""),
    category: text("category").notNull().default("Image"),
    urlOrKey: text("url_or_key").notNull().default(""),
    altText: text("alt_text").notNull().default(""),
    folder: text("folder").notNull().default("General"),
    mimeType: text("mime_type").notNull().default(""),
    fileSize: integer("file_size").notNull().default(0),
    width: integer("width"),
    height: integer("height"),
    status: varchar("status", { length: 32 }).notNull().default("Published"),
    displayDate: text("display_date").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("media_assets_folder_idx").on(table.folder)],
);

export const adminUsers = pgTable(
  "admin_users",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    role: varchar("role", { length: 64 }).notNull().default("Editor"),
    department: text("department").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Active"),
    isAuthorizedSignatory: boolean("is_authorized_signatory").notNull().default(false),
    passwordHash: text("password_hash"),
    displayDate: text("display_date").notNull().default(""),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("admin_users_status_idx").on(table.status)],
);

export const leads = pgTable(
  "leads",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    company: text("company").notNull().default(""),
    serviceInterest: text("service_interest").notNull().default(""),
    email: text("email").notNull(),
    phoneOrRole: text("phone_or_role").notNull().default(""),
    source: text("source").notNull().default("Website Form"),
    status: varchar("status", { length: 32 }).notNull().default("New"),
    priority: varchar("priority", { length: 16 }).notNull().default("Medium"),
    assignedUserId: text("assigned_user_id").references(() => adminUsers.id, {
      onDelete: "set null",
    }),
    message: text("message").notNull().default(""),
    displayDate: text("display_date").notNull().default(""),
    jobTitle: text("job_title").notNull().default(""),
    country: text("country").notNull().default(""),
    website: text("website").notNull().default(""),
    serviceDivision: text("service_division").notNull().default(""),
    estimatedBudgetCents: bigint("estimated_budget_cents", { mode: "number" }),
    currency: varchar("currency", { length: 8 }).notNull().default("USD"),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    nextFollowUpAt: timestamp("next_follow_up_at", { withTimezone: true }),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    convertedClientId: text("converted_client_id").references((): AnyPgColumn => clients.id, {
      onDelete: "set null",
    }),
    receiptId: text("receipt_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("leads_status_idx").on(table.status),
    index("leads_created_at_idx").on(table.createdAt),
    index("leads_email_idx").on(table.email),
    index("leads_assigned_user_idx").on(table.assignedUserId),
    index("leads_archived_at_idx").on(table.archivedAt),
    uniqueIndex("leads_receipt_id_unique")
      .on(table.receiptId)
      .where(sql`${table.receiptId} IS NOT NULL`),
    index("leads_archived_created_idx").on(table.archivedAt, table.createdAt.desc()),
  ],
);

export const leadEvents = pgTable(
  "lead_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    eventType: varchar("event_type", { length: 64 }).notNull(),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("lead_events_lead_id_idx").on(table.leadId)],
);

export const adminSessions = pgTable(
  "admin_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    ipAddress: text("ip_address").notNull().default(""),
    userAgent: text("user_agent").notNull().default(""),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("admin_sessions_user_id_idx").on(table.userId),
    index("admin_sessions_expires_at_idx").on(table.expiresAt),
  ],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: text("actor_user_id").references(() => adminUsers.id, { onDelete: "set null" }),
    action: varchar("action", { length: 64 }).notNull(),
    entityType: varchar("entity_type", { length: 64 }).notNull(),
    entityId: text("entity_id").notNull().default(""),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("audit_logs_action_idx").on(table.action),
    index("audit_logs_created_at_idx").on(table.createdAt),
  ],
);

export const siteSettings = pgTable("site_settings", {
  id: text("id").primaryKey(),
  companyName: text("company_name").notNull().default("Unity Database Group, LLC"),
  tagline: text("tagline").notNull().default("Unified Data. Unlimited Possibilities."),
  contactEmail: text("contact_email").notNull().default("hello@unity.example"),
  phone: text("phone").notNull().default("Contact details to be confirmed"),
  address: text("address").notNull().default("2004 State Room Dr., Stafford, VA 22554"),
  seoTitle: text("seo_title")
    .notNull()
    .default("Database & Cloud Consulting | Unity Database Group, LLC"),
  seoDescription: text("seo_description")
    .notNull()
    .default("Expert database and cloud consulting for a stronger, future-ready business."),
  chatbotGreeting: text("chatbot_greeting")
    .notNull()
    .default(
      "Hello! Welcome to Unity. How can I help you with your database and cloud challenges today?",
    ),
  chatbotFallback: text("chatbot_fallback")
    .notNull()
    .default(
      "I can help with our services, supported platforms, DBA support, and requesting a consultation.",
    ),
  ctaTitle: text("cta_title").notNull().default("Let's Solve Your Data Challenges"),
  ctaDescription: text("cta_description")
    .notNull()
    .default(
      "Talk to our experts and discover how Unity Database Group can help your business perform, secure and grow.",
    ),
  ctaButtonText: text("cta_button_text").notNull().default("Get in Touch"),
  socialLinks: jsonb("social_links").$type<{ label: string; url: string }[]>().default([]),
  navItems: jsonb("nav_items").$type<{ label: string; to: string }[]>().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const pageViews = pgTable(
  "page_views",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    path: text("path").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("page_views_created_at_idx").on(table.createdAt),
    index("page_views_path_idx").on(table.path),
  ],
);

export const contentRevisions = pgTable(
  "content_revisions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    collection: varchar("collection", { length: 32 }).notNull(),
    recordId: text("record_id").notNull(),
    version: integer("version").notNull(),
    snapshot: jsonb("snapshot").notNull(),
    createdBy: text("created_by").references(() => adminUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("content_revisions_lookup_idx").on(table.collection, table.recordId)],
);

export const pageBlocks = pgTable(
  "page_blocks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    pageSlug: text("page_slug").notNull(),
    blockType: varchar("block_type", { length: 48 }).notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    visible: boolean("visible").notNull().default(true),
    config: jsonb("config")
      .$type<Record<string, string | number | boolean | null>>()
      .notNull()
      .default({}),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("page_blocks_slug_order_idx").on(table.pageSlug, table.sortOrder)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    category: varchar("category", { length: 48 }).notNull(),
    title: text("title").notNull(),
    message: text("message").notNull(),
    linkUrl: text("link_url").notNull().default(""),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("notifications_read_created_idx").on(table.readAt, table.createdAt)],
);

export const redirects = pgTable("redirects", {
  id: uuid("id").defaultRandom().primaryKey(),
  fromPath: text("from_path").notNull().unique(),
  toPath: text("to_path").notNull(),
  statusCode: integer("status_code").notNull().default(301),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userInvitations = pgTable(
  "user_invitations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email").notNull(),
    role: varchar("role", { length: 64 }).notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    invitedBy: text("invited_by").references(() => adminUsers.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("user_invitations_email_idx").on(table.email)],
);

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("password_reset_tokens_user_idx").on(table.userId)],
);

export const chatLogs = pgTable(
  "chat_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    query: text("query").notNull(),
    mode: varchar("mode", { length: 32 }).notNull(),
    provider: varchar("provider", { length: 32 }).notNull().default("local"),
    sourcesCount: integer("sources_count").notNull().default(0),
    errorMessage: text("error_message").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("chat_logs_created_at_idx").on(table.createdAt)],
);

export type ChatbotAppearance = {
  primaryColor: string;
  secondaryColor: string;
  headerBg: string;
  position: "bottom-right" | "bottom-left";
  desktopWidth: number;
  showCitations: boolean;
  showFeedback: boolean;
  showLeadForm: boolean;
  autoGreeting: boolean;
  suggestedQuestions: string[];
};

export type ChatbotMonitoring = {
  errorAlertsEnabled: boolean;
  dailyTokenLimit: number;
  costAlertUsd: number;
};

export const chatbotSettings = pgTable("chatbot_settings", {
  id: text("id").primaryKey(),
  enabled: boolean("enabled").notNull().default(true),
  displayName: text("display_name").notNull().default("Unity AI Assistant"),
  defaultLanguage: varchar("default_language", { length: 32 }).notNull().default("en"),
  welcomeMessage: text("welcome_message")
    .notNull()
    .default(
      "Hello! Welcome to Unity. How can I help you with your database and cloud challenges today?",
    ),
  availabilityMessage: text("availability_message")
    .notNull()
    .default("Here to help you move forward"),
  aiProvider: varchar("ai_provider", { length: 32 }).notNull().default("gemini"),
  aiModel: text("ai_model").notNull().default("gemini-2.5-flash"),
  fallbackProvider: varchar("fallback_provider", { length: 32 }).notNull().default("local"),
  temperature: doublePrecision("temperature").notNull().default(0.3),
  maxOutputTokens: integer("max_output_tokens").notNull().default(450),
  timeoutMs: integer("timeout_ms").notNull().default(15000),
  streamingEnabled: boolean("streaming_enabled").notNull().default(true),
  embeddingProvider: varchar("embedding_provider", { length: 32 }).notNull().default("local"),
  embeddingModel: text("embedding_model").notNull().default("unity-lexical-hash-v1"),
  embeddingDimensions: integer("embedding_dimensions").notNull().default(128),
  embeddingBatchSize: integer("embedding_batch_size").notNull().default(16),
  searchMode: varchar("search_mode", { length: 32 }).notNull().default("hybrid"),
  topK: integer("top_k").notNull().default(5),
  vectorWeight: doublePrecision("vector_weight").notNull().default(0.6),
  keywordWeight: doublePrecision("keyword_weight").notNull().default(0.4),
  rerankEnabled: boolean("rerank_enabled").notNull().default(true),
  contextTokenBudget: integer("context_token_budget").notNull().default(2400),
  groundingPolicy: varchar("grounding_policy", { length: 32 }).notNull().default("strict"),
  historyLength: integer("history_length").notNull().default(8),
  retentionDays: integer("retention_days").notNull().default(90),
  storeTranscripts: boolean("store_transcripts").notNull().default(true),
  collectFeedback: boolean("collect_feedback").notNull().default(true),
  leadCaptureEnabled: boolean("lead_capture_enabled").notNull().default(true),
  leadRequirePhone: boolean("lead_require_phone").notNull().default(false),
  leadEscalationMessage: text("lead_escalation_message")
    .notNull()
    .default(
      "Would you like to share your contact details so a Unity database specialist can follow up?",
    ),
  rateLimitPerMinute: integer("rate_limit_per_minute").notNull().default(30),
  maxMessageLength: integer("max_message_length").notNull().default(1000),
  allowedOrigins: text("allowed_origins").notNull().default("*"),
  appearance: jsonb("appearance")
    .$type<ChatbotAppearance>()
    .notNull()
    .default({
      primaryColor: "#5a287f",
      secondaryColor: "#f3ebfb",
      headerBg: "linear-gradient(135deg, #4b1d70, #7c3aed)",
      position: "bottom-right",
      desktopWidth: 380,
      showCitations: true,
      showFeedback: true,
      showLeadForm: true,
      autoGreeting: true,
      suggestedQuestions: [
        "What services does Unity offer?",
        "Which database platforms do you support?",
        "Do you provide ongoing DBA support?",
        "How can I request a consultation?",
      ],
    }),
  monitoring: jsonb("monitoring").$type<ChatbotMonitoring>().notNull().default({
    errorAlertsEnabled: true,
    dailyTokenLimit: 500000,
    costAlertUsd: 25,
  }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const chatbotKnowledgeSources = pgTable(
  "chatbot_knowledge_sources",
  {
    id: text("id").primaryKey(),
    sourceType: varchar("source_type", { length: 32 }).notNull(),
    title: text("title").notNull(),
    url: text("url").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Published"),
    syncMode: varchar("sync_mode", { length: 32 }).notNull().default("auto"),
    enabled: boolean("enabled").notNull().default(true),
    contentHash: text("content_hash").notNull().default(""),
    lastIndexedAt: timestamp("last_indexed_at", { withTimezone: true }),
    errorMessage: text("error_message").notNull().default(""),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("chatbot_sources_type_status_idx").on(table.sourceType, table.status),
    index("chatbot_sources_enabled_idx").on(table.enabled),
  ],
);

export const chatbotDocuments = pgTable(
  "chatbot_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sourceId: text("source_id")
      .notNull()
      .references(() => chatbotKnowledgeSources.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    fileSize: integer("file_size").notNull().default(0),
    storagePath: text("storage_path").notNull().default(""),
    extractedText: text("extracted_text").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Uploaded"),
    chunkCount: integer("chunk_count").notNull().default(0),
    errorMessage: text("error_message").notNull().default(""),
    uploadedBy: text("uploaded_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("chatbot_docs_source_idx").on(table.sourceId),
    index("chatbot_docs_status_idx").on(table.status),
  ],
);

export const chatbotChunks = pgTable(
  "chatbot_chunks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sourceId: text("source_id")
      .notNull()
      .references(() => chatbotKnowledgeSources.id, { onDelete: "cascade" }),
    sourceType: varchar("source_type", { length: 32 }).notNull(),
    sourceTitle: text("source_title").notNull(),
    canonicalUrl: text("canonical_url").notNull().default(""),
    chunkIndex: integer("chunk_index").notNull().default(0),
    content: text("content").notNull(),
    contentHash: text("content_hash").notNull(),
    status: varchar("status", { length: 32 }).notNull().default("Published"),
    embeddingModel: text("embedding_model").notNull().default("unity-lexical-hash-v1"),
    embeddingDimensions: integer("embedding_dimensions").notNull().default(128),
    embeddingJson: jsonb("embedding_json").$type<number[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("chatbot_chunks_source_idx").on(table.sourceId, table.chunkIndex),
    index("chatbot_chunks_status_model_idx").on(table.status, table.embeddingModel),
  ],
);

export const chatbotEmbeddingJobs = pgTable(
  "chatbot_embedding_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sourceId: text("source_id").notNull(),
    jobType: varchar("job_type", { length: 32 }).notNull().default("reindex"),
    status: varchar("status", { length: 32 }).notNull().default("Pending"),
    attempts: integer("attempts").notNull().default(0),
    totalChunks: integer("total_chunks").notNull().default(0),
    processedChunks: integer("processed_chunks").notNull().default(0),
    errorMessage: text("error_message").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("chatbot_jobs_status_idx").on(table.status),
    index("chatbot_jobs_source_idx").on(table.sourceId),
  ],
);

export const chatbotConversations = pgTable(
  "chatbot_conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    visitorId: text("visitor_id").notNull().default(""),
    title: text("title").notNull().default("New conversation"),
    modelUsed: text("model_used").notNull().default("local"),
    leadStatus: varchar("lead_status", { length: 32 }).notNull().default("None"),
    escalated: boolean("escalated").notNull().default(false),
    flagged: boolean("flagged").notNull().default(false),
    isPlayground: boolean("is_playground").notNull().default(false),
    messageCount: integer("message_count").notNull().default(0),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("chatbot_conv_activity_idx").on(table.lastActivityAt),
    index("chatbot_conv_playground_idx").on(table.isPlayground),
  ],
);

export const chatbotMessages = pgTable(
  "chatbot_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => chatbotConversations.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 16 }).notNull(),
    content: text("content").notNull(),
    model: text("model").notNull().default("local"),
    latencyMs: integer("latency_ms").notNull().default(0),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    fallbackUsed: boolean("fallback_used").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("chatbot_msgs_conv_created_idx").on(table.conversationId, table.createdAt)],
);

export const chatbotMessageSources = pgTable(
  "chatbot_message_sources",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => chatbotMessages.id, { onDelete: "cascade" }),
    chunkId: text("chunk_id").notNull().default(""),
    sourceTitle: text("source_title").notNull(),
    sourceUrl: text("source_url").notNull(),
    score: doublePrecision("score").notNull().default(0),
    excerpt: text("excerpt").notNull().default(""),
  },
  (table) => [index("chatbot_msg_sources_msg_idx").on(table.messageId)],
);

export const chatbotFeedback = pgTable(
  "chatbot_feedback",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => chatbotConversations.id, { onDelete: "cascade" }),
    messageId: uuid("message_id")
      .notNull()
      .references(() => chatbotMessages.id, { onDelete: "cascade" }),
    rating: varchar("rating", { length: 16 }).notNull(),
    comment: text("comment").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("chatbot_feedback_conv_idx").on(table.conversationId)],
);

export const chatbotLeads = pgTable(
  "chatbot_leads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id").references(() => chatbotConversations.id, {
      onDelete: "set null",
    }),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    serviceInterest: text("service_interest").notNull().default(""),
    consentGiven: boolean("consent_given").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("chatbot_leads_lead_idx").on(table.leadId)],
);

export const chatbotPromptVersions = pgTable(
  "chatbot_prompt_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    version: integer("version").notNull(),
    status: varchar("status", { length: 32 }).notNull().default("Draft"),
    assistantName: text("assistant_name").notNull().default("Unity AI Assistant"),
    welcomeMessage: text("welcome_message")
      .notNull()
      .default(
        "Hello! Welcome to Unity. How can I help you with your database and cloud challenges today?",
      ),
    communicationStyle: text("communication_style")
      .notNull()
      .default("Professional, clear, consultative, and concise"),
    supportedLanguages: text("supported_languages").notNull().default("English"),
    responseLength: varchar("response_length", { length: 32 }).notNull().default("concise"),
    suggestedQuestions: jsonb("suggested_questions")
      .$type<string[]>()
      .notNull()
      .default([
        "What services does Unity offer?",
        "Which database platforms do you support?",
        "Do you provide ongoing DBA support?",
        "How can I request a consultation?",
      ]),
    escalationWording: text("escalation_wording")
      .notNull()
      .default(
        "Would you like to share your contact details or visit our Contact page so a Unity specialist can follow up?",
      ),
    businessInstructions: text("business_instructions")
      .notNull()
      .default(
        "Focus on Unity Database Group's database performance, data security, cloud readiness, reporting & insights, and ongoing DBA support capabilities.",
      ),
    createdBy: text("created_by").notNull().default("admin"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("chatbot_prompts_status_idx").on(table.status, table.version)],
);

export const chatbotEvaluations = pgTable(
  "chatbot_evaluations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    question: text("question").notNull(),
    expectedSource: text("expected_source").notNull().default(""),
    expectedFacts: text("expected_facts").notNull().default(""),
    shouldEscalate: boolean("should_escalate").notNull().default(false),
    lastAnswer: text("last_answer").notNull().default(""),
    lastScore: doublePrecision("last_score").notNull().default(0),
    passed: boolean("passed").notNull().default(false),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("chatbot_evals_created_idx").on(table.createdAt)],
);

export const pageDocuments = pgTable("page_documents", {
  pageId: text("page_id")
    .primaryKey()
    .references(() => pages.id, { onDelete: "cascade" }),
  draftTree: jsonb("draft_tree").$type<BuilderDocument>().notNull(),
  publishedTree: jsonb("published_tree").$type<BuilderDocument | null>(),
  draftVersion: integer("draft_version").notNull().default(1),
  publishedVersion: integer("published_version").notNull().default(0),
  lastEditedBy: text("last_edited_by").notNull().default(""),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const pageBuilderRevisions = pgTable(
  "page_builder_revisions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    label: text("label").notNull().default(""),
    tree: jsonb("tree").$type<BuilderDocument>().notNull(),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("page_builder_revisions_page_idx").on(table.pageId, table.version)],
);

export const pageTemplates = pgTable("page_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  category: varchar("category", { length: 64 }).notNull().default("Custom"),
  description: text("description").notNull().default(""),
  isSystem: boolean("is_system").notNull().default(false),
  tree: jsonb("tree").$type<BuilderDocument>().notNull(),
  createdBy: text("created_by").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reusableBlocks = pgTable("reusable_blocks", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  category: varchar("category", { length: 64 }).notNull().default("Section"),
  tree: jsonb("tree").$type<BuilderNode>().notNull(),
  createdBy: text("created_by").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const pagePublications = pgTable(
  "page_publications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    publishedBy: text("published_by").notNull().default(""),
    notes: text("notes").notNull().default(""),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("page_publications_page_idx").on(table.pageId, table.publishedAt)],
);

// ============================================================================
// Enterprise Business Email Management
// ============================================================================

export const emailAccounts = pgTable("email_accounts", {
  id: text("id").primaryKey(),
  emailAddress: text("email_address").notNull().unique(),
  displayName: text("display_name").notNull(),
  provider: varchar("provider", { length: 32 }).notNull().default("namecheap"),
  accountType: varchar("account_type", { length: 24 }).notNull().default("business"),
  status: varchar("status", { length: 32 }).notNull().default("Disconnected"),
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  lastSyncError: text("last_sync_error").notNull().default(""),
  smtpStatus: varchar("smtp_status", { length: 32 }).notNull().default("Unknown"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const emailThreads = pgTable(
  "email_threads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    accountId: text("account_id")
      .notNull()
      .references(() => emailAccounts.id, { onDelete: "cascade" }),
    mailboxKey: varchar("mailbox_key", { length: 32 }).notNull().default("info"),
    subject: text("subject").notNull().default("(No Subject)"),
    normalizedSubject: text("normalized_subject").notNull().default(""),
    latestMessageAt: timestamp("latest_message_at", { withTimezone: true }).notNull().defaultNow(),
    assignedAdminId: text("assigned_admin_id").references(() => adminUsers.id, {
      onDelete: "set null",
    }),
    status: varchar("status", { length: 24 }).notNull().default("Open"),
    priority: varchar("priority", { length: 24 }).notNull().default("Normal"),
    category: varchar("category", { length: 48 }).notNull().default("Business Inquiry"),
    starred: boolean("starred").notNull().default(false),
    archived: boolean("archived").notNull().default(false),
    unreadCount: integer("unread_count").notNull().default(0),
    linkedLeadId: text("linked_lead_id").references(() => leads.id, { onDelete: "set null" }),
    linkedJobId: text("linked_job_id").notNull().default(""),
    linkedApplicationId: text("linked_application_id").notNull().default(""),
    internalNotes: text("internal_notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("email_threads_account_latest_idx").on(table.accountId, table.latestMessageAt),
    index("email_threads_category_archived_idx").on(table.category, table.archived),
  ],
);

export const emailMessages = pgTable(
  "email_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => emailThreads.id, { onDelete: "cascade" }),
    accountId: text("account_id")
      .notNull()
      .references(() => emailAccounts.id, { onDelete: "cascade" }),
    folder: varchar("folder", { length: 64 }).notNull().default("INBOX"),
    uidValidity: text("uid_validity").notNull().default("0"),
    providerUid: integer("provider_uid").notNull().default(0),
    internetMessageId: text("internet_message_id").notNull().default(""),
    inReplyTo: text("in_reply_to").notNull().default(""),
    referencesJson: jsonb("references_json").$type<string[]>().notNull().default([]),
    senderName: text("sender_name").notNull().default(""),
    senderEmail: text("sender_email").notNull().default(""),
    recipientsJson: jsonb("recipients_json").$type<string[]>().notNull().default([]),
    ccJson: jsonb("cc_json").$type<string[]>().notNull().default([]),
    subject: text("subject").notNull().default("(No Subject)"),
    textBody: text("text_body").notNull().default(""),
    sanitizedHtmlBody: text("sanitized_html_body").notNull().default(""),
    snippet: text("snippet").notNull().default(""),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    direction: varchar("direction", { length: 16 }).notNull().default("incoming"),
    isRead: boolean("is_read").notNull().default(false),
    deliveryStatus: varchar("delivery_status", { length: 24 }).notNull().default("received"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("email_messages_imap_uid_idx").on(
      table.accountId,
      table.folder,
      table.uidValidity,
      table.providerUid,
    ),
    index("email_messages_thread_idx").on(table.threadId, table.createdAt),
    index("email_messages_internet_id_idx").on(table.internetMessageId),
  ],
);

export const emailAttachments = pgTable(
  "email_attachments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => emailMessages.id, { onDelete: "cascade" }),
    originalFilename: text("original_filename").notNull(),
    storageKey: text("storage_key").notNull(),
    mimeType: varchar("mime_type", { length: 160 }).notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    sha256: varchar("sha256", { length: 64 }).notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("email_attachments_msg_idx").on(table.messageId)],
);

export const emailSyncState = pgTable(
  "email_sync_state",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    accountId: text("account_id")
      .notNull()
      .references(() => emailAccounts.id, { onDelete: "cascade" }),
    folder: varchar("folder", { length: 64 }).notNull().default("INBOX"),
    uidValidity: text("uid_validity").notNull().default("0"),
    lastProcessedUid: integer("last_processed_uid").notNull().default(0),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    errorStatus: text("error_status").notNull().default(""),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("email_sync_state_acc_folder_idx").on(table.accountId, table.folder)],
);

export const emailAuditLogs = pgTable(
  "email_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    adminUserId: text("admin_user_id").references(() => adminUsers.id, { onDelete: "set null" }),
    action: varchar("action", { length: 64 }).notNull(),
    messageRef: text("message_ref").notNull().default(""),
    result: varchar("result", { length: 24 }).notNull().default("success"),
    details: text("details").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("email_audit_logs_created_idx").on(table.createdAt)],
);

// ============================================================================
// Training, Certificates & Relational Careers/Applications
// ============================================================================

export const trainingCourses = pgTable(
  "training_courses",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().default(""),
    title: text("title").notNull(),
    subtitle: text("subtitle").notNull().default(""),
    category: text("category").notNull().default("Training"),
    status: varchar("status", { length: 32 }).notNull().default("Published"),
    description: text("description").notNull().default(""),
    image: text("image").notNull().default(""),
    displayDate: text("display_date").notNull().default(""),
    duration: text("duration").notNull().default(""),
    deliveryMethod: text("delivery_method").notNull().default(""),
    priceUsd: integer("price_usd"),
    certificateEligible: boolean("certificate_eligible").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("training_courses_status_idx").on(table.status)],
);

export const certificates = pgTable(
  "certificates",
  {
    id: text("id").primaryKey(),
    certificateCode: text("certificate_code").notNull().unique(),
    recipientName: text("recipient_name").notNull(),
    recipientEmail: text("recipient_email").notNull().default(""),
    courseId: text("course_id").notNull().default(""),
    courseTitle: text("course_title").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Pending"),
    notes: text("notes").notNull().default(""),
    displayDate: text("display_date").notNull().default(""),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedReason: text("revoked_reason").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("certificates_status_idx").on(table.status),
    index("certificates_code_idx").on(table.certificateCode),
  ],
);

export const jobPostings = pgTable(
  "job_postings",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    subtitle: text("subtitle").notNull().default(""),
    category: text("category").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Published"),
    content: text("content").notNull().default(""),
    image: text("image").notNull().default(""),
    displayDate: text("display_date").notNull().default(""),
    roleType: text("role_type").notNull().default(""),
    location: text("location").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("job_postings_status_idx").on(table.status)],
);

export const jobApplications = pgTable(
  "job_applications",
  {
    id: text("id").primaryKey(),
    jobId: text("job_id").notNull().default(""),
    jobTitle: text("job_title").notNull().default(""),
    candidateName: text("candidate_name").notNull(),
    candidateEmail: text("candidate_email").notNull(),
    phoneOrRole: text("phone_or_role").notNull().default(""),
    resumeFilename: text("resume_filename").notNull().default(""),
    resumeUrl: text("resume_url").notNull().default(""),
    coverNote: text("cover_note").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("New"),
    aiScore: integer("ai_score"),
    aiReason: text("ai_reason").notNull().default(""),
    displayDate: text("display_date").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("job_applications_status_idx").on(table.status),
    index("job_applications_job_idx").on(table.jobId),
  ],
);

// ============================================================================
// Release 2: Clients, Contract Lifecycle Management & E-Sign Evidence
// ============================================================================

export const clients = pgTable(
  "clients",
  {
    id: text("id").primaryKey(),
    companyName: text("company_name").notNull(),
    contactName: text("contact_name").notNull().default(""),
    email: text("email").notNull(),
    phone: text("phone").notNull().default(""),
    website: text("website").notNull().default(""),
    industry: text("industry").notNull().default(""),
    country: varchar("country", { length: 64 }).notNull().default("United States"),
    address: text("address").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Active"),
    linkedLeadId: text("linked_lead_id").references(() => leads.id, { onDelete: "set null" }),
    organizationId: text("organization_id").references((): AnyPgColumn => crmOrganizations.id, {
      onDelete: "set null",
    }),
    notes: text("notes").notNull().default(""),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("clients_email_idx").on(table.email),
    index("clients_status_idx").on(table.status),
  ],
);

export const contractTemplates = pgTable(
  "contract_templates",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    category: varchar("category", { length: 48 }).notNull(),
    description: text("description").notNull().default(""),
    version: integer("version").notNull().default(1),
    bodyText: text("body_text").notNull(),
    placeholdersJson: jsonb("placeholders_json").$type<string[]>().notNull().default([]),
    approvalStatus: varchar("approval_status", { length: 32 }).notNull().default("Draft"),
    createdBy: text("created_by").notNull().default(""),
    updatedBy: text("updated_by").notNull().default(""),
    lastApprovedBy: text("last_approved_by").notNull().default(""),
    lastApprovedAt: timestamp("last_approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("contract_templates_cat_idx").on(table.category),
    index("contract_templates_status_idx").on(table.approvalStatus),
  ],
);

export const contracts = pgTable(
  "contracts",
  {
    id: text("id").primaryKey(),
    templateId: text("template_id").references(() => contractTemplates.id, {
      onDelete: "set null",
    }),
    clientId: text("client_id").references(() => clients.id, { onDelete: "set null" }),
    linkedLeadId: text("linked_lead_id").references(() => leads.id, { onDelete: "set null" }),
    category: varchar("category", { length: 48 }).notNull(),
    title: text("title").notNull(),
    status: varchar("status", { length: 32 }).notNull().default("Draft"),
    currentVersion: integer("current_version").notNull().default(1),
    contractAmountUsd: integer("contract_amount_usd"),
    currency: varchar("currency", { length: 8 }).notNull().default("USD"),
    paymentTerms: text("payment_terms").notNull().default(""),
    startDate: text("start_date").notNull().default(""),
    provider: varchar("provider", { length: 32 }).notNull().default("none"),
    providerEnvelopeId: text("provider_envelope_id").notNull().default(""),
    signedPdfStorageKey: text("signed_pdf_storage_key").notNull().default(""),
    createdBy: text("created_by").references(() => adminUsers.id, { onDelete: "set null" }),
    approvedBy: text("approved_by").references(() => adminUsers.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    signedAt: timestamp("signed_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("contracts_status_idx").on(table.status),
    index("contracts_category_idx").on(table.category),
    index("contracts_client_idx").on(table.clientId),
    index("contracts_lead_idx").on(table.linkedLeadId),
  ],
);

export const contractVersions = pgTable(
  "contract_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    contractId: text("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    renderedText: text("rendered_text").notNull(),
    placeholderValuesJson: jsonb("placeholder_values_json")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    sha256Hash: varchar("sha256_hash", { length: 64 }).notNull(),
    status: varchar("status", { length: 32 }).notNull().default("Draft"),
    isLocked: boolean("is_locked").notNull().default(false),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("contract_versions_contract_ver_idx").on(table.contractId, table.versionNumber),
  ],
);

export const contractParties = pgTable(
  "contract_parties",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    contractId: text("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 32 }).notNull().default("Client"),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    organization: text("organization").notNull().default(""),
    signingOrder: integer("signing_order").notNull().default(1),
    verificationMethod: varchar("verification_method", { length: 32 })
      .notNull()
      .default("email_otp"),
    status: varchar("status", { length: 32 }).notNull().default("Pending"),
    consentedAt: timestamp("consented_at", { withTimezone: true }),
    signedAt: timestamp("signed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("contract_parties_contract_idx").on(table.contractId, table.signingOrder)],
);

export const contractApprovals = pgTable(
  "contract_approvals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    contractId: text("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    decision: varchar("decision", { length: 24 }).notNull(),
    actorUserId: text("actor_user_id").references(() => adminUsers.id, { onDelete: "set null" }),
    actorRole: varchar("actor_role", { length: 64 }).notNull().default(""),
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("contract_approvals_contract_idx").on(table.contractId)],
);

export const signingRequests = pgTable(
  "signing_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    contractId: text("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    partyId: uuid("party_id")
      .notNull()
      .references(() => contractParties.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    provider: varchar("provider", { length: 32 }).notNull().default("none"),
    providerTransactionId: text("provider_transaction_id").notNull().default(""),
    verificationMethod: varchar("verification_method", { length: 32 })
      .notNull()
      .default("email_otp"),
    status: varchar("status", { length: 32 }).notNull().default("Pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("signing_requests_contract_idx").on(table.contractId)],
);

export const signatureEvents = pgTable(
  "signature_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    contractId: text("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 32 }).notNull(),
    providerEventId: text("provider_event_id").notNull().unique(),
    eventType: varchar("event_type", { length: 64 }).notNull(),
    payloadHash: varchar("payload_hash", { length: 64 }).notNull().default(""),
    verified: boolean("verified").notNull().default(false),
    metadata: jsonb("metadata").$type<Record<string, string | number | boolean | null>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("signature_events_contract_idx").on(table.contractId)],
);

export const contractAuditLogs = pgTable(
  "contract_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    contractId: text("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id").references(() => adminUsers.id, { onDelete: "set null" }),
    action: varchar("action", { length: 64 }).notNull(),
    fromStatus: varchar("from_status", { length: 32 }).notNull().default(""),
    toStatus: varchar("to_status", { length: 32 }).notNull().default(""),
    details: text("details").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("contract_audit_logs_contract_idx").on(table.contractId, table.createdAt)],
);

export const candidates = pgTable("candidate_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
});
export const hiringCases = pgTable(
  "hiring_cases",
  {
    application: text("application")
      .primaryKey()
      .references(() => jobApplications.id),
    candidate: uuid("candidate")
      .notNull()
      .references(() => candidates.id),
    job: text("job")
      .notNull()
      .references(() => jobPostings.id),
    recruiter: text("recruiter").references(() => adminUsers.id),
    contract: text("contract")
      .unique()
      .references(() => contracts.id),
    revision: integer("revision").notNull().default(0),
    details: jsonb("details").notNull().default({}),
  },
  (t) => [uniqueIndex("candidate_job_once").on(t.candidate, t.job), index("hiring_job").on(t.job)],
);
export const hiringEvents = pgTable(
  "hiring_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    application: text("application")
      .notNull()
      .references(() => hiringCases.application),
    actor: text("actor").notNull(),
    action: text("action").notNull(),
    details: jsonb("details").notNull().default({}),
    at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("hiring_history").on(t.application, t.at)],
);
export const hiringMail = pgTable(
  "hiring_mail",
  {
    id: text("id").primaryKey(),
    application: text("application")
      .notNull()
      .references(() => hiringCases.application),
    recipient: text("recipient").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    due: timestamp("due", { withTimezone: true }).notNull().defaultNow(),
    state: text("state").notNull().default("Queued"),
    receipt: text("receipt"),
    attempts: integer("attempts").notNull().default(0),
  },
  (t) => [index("hiring_due").on(t.state, t.due)],
);
export const personnel = pgTable("personnel_profiles", {
  application: text("application")
    .primaryKey()
    .references(() => hiringCases.application),
  contract: text("contract")
    .notNull()
    .unique()
    .references(() => contracts.id),
  manager: text("manager").notNull(),
  start: text("start_date").notNull(),
  expiration: text("expiration"),
  engagement: text("engagement").notNull(),
  tasks: jsonb("tasks").notNull().default([]),
  status: text("status").notNull().default("Onboarding"),
});

// ======================== ENTERPRISE CRM TABLES (0011) ========================

export const crmOrganizations = pgTable(
  "crm_organizations",
  {
    id: text("id").primaryKey(),
    legalName: text("legal_name").notNull(),
    website: text("website").notNull().default(""),
    industry: text("industry").notNull().default(""),
    companySize: varchar("company_size", { length: 64 }).notNull().default(""),
    country: varchar("country", { length: 64 }).notNull().default(""),
    address: text("address").notNull().default(""),
    ownerUserId: text("owner_user_id").references(() => adminUsers.id, { onDelete: "set null" }),
    clientId: text("client_id").references(() => clients.id, { onDelete: "set null" }),
    notes: text("notes").notNull().default(""),
    version: integer("version").notNull().default(1),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("crm_orgs_name_idx").on(t.legalName),
    index("crm_orgs_owner_idx").on(t.ownerUserId),
  ],
);

export const crmContacts = pgTable(
  "crm_contacts",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").references(() => crmOrganizations.id, {
      onDelete: "set null",
    }),
    leadId: text("lead_id").references(() => leads.id, { onDelete: "set null" }),
    fullName: text("full_name").notNull(),
    jobTitle: text("job_title").notNull().default(""),
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    preferredChannel: varchar("preferred_channel", { length: 32 }).notNull().default("Email"),
    notes: text("notes").notNull().default(""),
    version: integer("version").notNull().default(1),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("crm_contacts_org_idx").on(t.organizationId),
    index("crm_contacts_email_idx").on(t.email),
  ],
);

export const crmOpportunities = pgTable(
  "crm_opportunities",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    leadId: text("lead_id").references(() => leads.id, { onDelete: "set null" }),
    organizationId: text("organization_id").references(() => crmOrganizations.id, {
      onDelete: "set null",
    }),
    contactId: text("contact_id").references(() => crmContacts.id, { onDelete: "set null" }),
    clientId: text("client_id").references(() => clients.id, { onDelete: "set null" }),
    serviceDivision: text("service_division").notNull().default(""),
    serviceIds: jsonb("service_ids").$type<string[]>().notNull().default([]),
    stage: varchar("stage", { length: 48 }).notNull().default("New Inquiry"),
    valueCents: bigint("value_cents", { mode: "number" }),
    currency: varchar("currency", { length: 8 }).notNull().default("USD"),
    probability: integer("probability").notNull().default(10),
    expectedCloseDate: varchar("expected_close_date", { length: 32 }).notNull().default(""),
    ownerUserId: text("owner_user_id").references(() => adminUsers.id, { onDelete: "set null" }),
    lostReason: text("lost_reason").notNull().default(""),
    stageEnteredAt: timestamp("stage_entered_at", { withTimezone: true }).notNull().defaultNow(),
    version: integer("version").notNull().default(1),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("crm_opps_stage_idx").on(t.stage),
    index("crm_opps_owner_idx").on(t.ownerUserId),
    index("crm_opps_lead_idx").on(t.leadId),
    index("crm_opps_archived_stage_idx").on(t.archivedAt, t.stage, t.updatedAt.desc()),
  ],
);

export const crmOpportunityStageHistory = pgTable(
  "crm_opportunity_stage_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    opportunityId: text("opportunity_id")
      .notNull()
      .references(() => crmOpportunities.id, { onDelete: "cascade" }),
    fromStage: varchar("from_stage", { length: 48 }).notNull(),
    toStage: varchar("to_stage", { length: 48 }).notNull(),
    actorUserId: text("actor_user_id").references(() => adminUsers.id, { onDelete: "set null" }),
    reason: text("reason").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("crm_opp_hist_opp_idx").on(t.opportunityId)],
);

export const crmTasks = pgTable(
  "crm_tasks",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    taskType: varchar("task_type", { length: 32 }).notNull().default("Follow-up"),
    description: text("description").notNull().default(""),
    leadId: text("lead_id").references(() => leads.id, { onDelete: "set null" }),
    opportunityId: text("opportunity_id").references(() => crmOpportunities.id, {
      onDelete: "set null",
    }),
    organizationId: text("organization_id").references(() => crmOrganizations.id, {
      onDelete: "set null",
    }),
    assignedUserId: text("assigned_user_id").references(() => adminUsers.id, {
      onDelete: "set null",
    }),
    dueAt: timestamp("due_at", { withTimezone: true }),
    timezone: varchar("timezone", { length: 64 }).notNull().default("America/New_York"),
    priority: varchar("priority", { length: 16 }).notNull().default("Medium"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("crm_tasks_assigned_idx").on(t.assignedUserId),
    index("crm_tasks_due_idx").on(t.dueAt),
    index("crm_tasks_open_due_idx").on(t.completedAt, t.dueAt),
  ],
);

// ======================== CRM ACTIVITIES & PROPOSALS (0012) ========================

export const crmActivities = pgTable(
  "crm_activities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    entityType: varchar("entity_type", { length: 32 }).notNull(),
    entityId: text("entity_id").notNull(),
    activityType: varchar("activity_type", { length: 32 }).notNull(),
    summary: text("summary").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    actorUserId: text("actor_user_id").references(() => adminUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("crm_activities_entity_idx").on(t.entityType, t.entityId, t.createdAt.desc())],
);

export const proposalRefSeq = pgSequence("proposal_ref_seq", { startWith: 1001 });

export type ProposalMilestone = {
  title: string;
  targetDate?: string;
  percentage?: number;
  amountCents?: number;
  description?: string;
  [key: string]: unknown;
};

export const proposals = pgTable(
  "proposals",
  {
    id: text("id").primaryKey(),
    referenceCode: text("reference_code").notNull().unique(),
    title: text("title").notNull(),
    clientId: text("client_id").references(() => clients.id, { onDelete: "set null" }),
    opportunityId: text("opportunity_id").references(() => crmOpportunities.id, {
      onDelete: "set null",
    }),
    organizationId: text("organization_id").references(() => crmOrganizations.id, {
      onDelete: "set null",
    }),
    contactId: text("contact_id").references(() => crmContacts.id, { onDelete: "set null" }),
    status: varchar("status", { length: 32 }).notNull().default("Draft"),
    currentVersion: integer("current_version").notNull().default(1),
    currency: varchar("currency", { length: 8 }).notNull().default("USD"),
    subtotalCents: bigint("subtotal_cents", { mode: "number" }).notNull().default(0),
    discountCents: bigint("discount_cents", { mode: "number" }).notNull().default(0),
    taxRateBps: integer("tax_rate_bps").notNull().default(0),
    taxCents: bigint("tax_cents", { mode: "number" }).notNull().default(0),
    totalCents: bigint("total_cents", { mode: "number" }).notNull().default(0),
    validUntil: varchar("valid_until", { length: 32 }).notNull().default(""),
    paymentSchedule: text("payment_schedule").notNull().default(""),
    scopeSummary: text("scope_summary").notNull().default(""),
    deliverablesJson: jsonb("deliverables_json").$type<string[]>().notNull().default([]),
    exclusionsJson: jsonb("exclusions_json").$type<string[]>().notNull().default([]),
    assumptionsJson: jsonb("assumptions_json").$type<string[]>().notNull().default([]),
    milestonesJson: jsonb("milestones_json").$type<ProposalMilestone[]>().notNull().default([]),
    notes: text("notes").notNull().default(""),
    serviceIds: jsonb("service_ids").$type<string[]>().notNull().default([]),
    pdfStorageKey: text("pdf_storage_key").notNull().default(""),
    pdfSha256: varchar("pdf_sha256", { length: 64 }).notNull().default(""),
    ownerUserId: text("owner_user_id").references(() => adminUsers.id, { onDelete: "set null" }),
    approvedBy: text("approved_by").references(() => adminUsers.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("proposals_status_idx").on(t.status),
    index("proposals_client_idx").on(t.clientId),
    index("proposals_opp_idx").on(t.opportunityId),
  ],
);

export const proposalLineItems = pgTable(
  "proposal_line_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    proposalId: text("proposal_id")
      .notNull()
      .references(() => proposals.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    serviceId: text("service_id").references(() => services.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    isOptional: boolean("is_optional").notNull().default(false),
    isSelected: boolean("is_selected").notNull().default(true),
    quantity: integer("quantity").notNull().default(1),
    unitPriceCents: bigint("unit_price_cents", { mode: "number" }).notNull().default(0),
    lineTotalCents: bigint("line_total_cents", { mode: "number" }).notNull().default(0),
  },
  (t) => [index("proposal_line_items_proposal_idx").on(t.proposalId, t.sortOrder)],
);

export const proposalRevisions = pgTable(
  "proposal_revisions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    proposalId: text("proposal_id")
      .notNull()
      .references(() => proposals.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    snapshotJson: jsonb("snapshot_json").$type<Record<string, unknown>>().notNull(),
    sha256Hash: varchar("sha256_hash", { length: 64 }).notNull(),
    isLocked: boolean("is_locked").notNull().default(false),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("proposal_revisions_proposal_ver_idx").on(t.proposalId, t.versionNumber)],
);

export const proposalAuditLogs = pgTable(
  "proposal_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    proposalId: text("proposal_id")
      .notNull()
      .references(() => proposals.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id").references(() => adminUsers.id, { onDelete: "set null" }),
    action: varchar("action", { length: 64 }).notNull(),
    fromStatus: varchar("from_status", { length: 32 }).notNull().default(""),
    toStatus: varchar("to_status", { length: 32 }).notNull().default(""),
    details: text("details").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("proposal_audit_logs_proposal_idx").on(t.proposalId, t.createdAt)],
);

// ======================== ENTERPRISE OPERATIONS (0013) ========================

export const projectRefSeq = pgSequence("project_ref_seq", { startWith: 1001 });
export const invoiceRefSeq = pgSequence("invoice_ref_seq", { startWith: 1001 });
export const ticketRefSeq = pgSequence("ticket_ref_seq", { startWith: 1001 });

// --- Projects, Tasks, Milestones, Deliverables & Time Tracking ---

export const projects = pgTable(
  "projects",
  {
    id: text("id").primaryKey(),
    referenceCode: text("reference_code").notNull().unique(),
    name: text("name").notNull(),
    clientId: text("client_id").references(() => clients.id, { onDelete: "set null" }),
    organizationId: text("organization_id").references(() => crmOrganizations.id, {
      onDelete: "set null",
    }),
    proposalId: text("proposal_id").references(() => proposals.id, { onDelete: "set null" }),
    contractId: text("contract_id").references(() => contracts.id, { onDelete: "set null" }),
    managerUserId: text("manager_user_id").references(() => adminUsers.id, {
      onDelete: "set null",
    }),
    serviceDivision: varchar("service_division", { length: 64 }).notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Planning"),
    priority: varchar("priority", { length: 16 }).notNull().default("Medium"),
    health: varchar("health", { length: 16 }).notNull().default("On Track"),
    description: text("description").notNull().default(""),
    scope: text("scope").notNull().default(""),
    currency: varchar("currency", { length: 8 }).notNull().default("USD"),
    budgetCents: bigint("budget_cents", { mode: "number" }).notNull().default(0),
    startDate: varchar("start_date", { length: 32 }).notNull().default(""),
    targetDate: varchar("target_date", { length: 32 }).notNull().default(""),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("projects_status_idx").on(t.status),
    index("projects_client_idx").on(t.clientId),
    index("projects_manager_idx").on(t.managerUserId),
  ],
);

export const projectMembers = pgTable(
  "project_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    adminUserId: text("admin_user_id").references(() => adminUsers.id, { onDelete: "set null" }),
    personnelId: text("personnel_id").references(() => personnel.application, {
      onDelete: "set null",
    }),
    memberRole: varchar("member_role", { length: 32 }).notNull().default("Contributor"),
    allocationPct: integer("allocation_pct").notNull().default(100),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("project_members_project_idx").on(t.projectId)],
);

export const projectMilestones = pgTable(
  "project_milestones",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    dueDate: varchar("due_date", { length: 32 }).notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Pending"),
    sortOrder: integer("sort_order").notNull().default(0),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("project_milestones_project_idx").on(t.projectId, t.sortOrder)],
);

export const projectTasks = pgTable(
  "project_tasks",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    milestoneId: text("milestone_id").references(() => projectMilestones.id, {
      onDelete: "set null",
    }),
    parentTaskId: text("parent_task_id"),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("To Do"),
    priority: varchar("priority", { length: 16 }).notNull().default("Medium"),
    assignedUserId: text("assigned_user_id").references(() => adminUsers.id, {
      onDelete: "set null",
    }),
    dueDate: varchar("due_date", { length: 32 }).notNull().default(""),
    estimatedMinutes: integer("estimated_minutes").notNull().default(0),
    actualMinutes: integer("actual_minutes").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("project_tasks_project_idx").on(t.projectId, t.status, t.sortOrder),
    index("project_tasks_assignee_idx").on(t.assignedUserId),
  ],
);

export const projectDeliverables = pgTable(
  "project_deliverables",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    milestoneId: text("milestone_id").references(() => projectMilestones.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    versionLabel: varchar("version_label", { length: 32 }).notNull().default("v1.0"),
    status: varchar("status", { length: 32 }).notNull().default("Draft"),
    clientVisible: boolean("client_visible").notNull().default(false),
    submittedBy: text("submitted_by").references(() => adminUsers.id, { onDelete: "set null" }),
    approvedBy: text("approved_by").notNull().default(""),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    feedback: text("feedback").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("project_deliverables_project_idx").on(t.projectId)],
);

export const timeEntries = pgTable(
  "time_entries",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    taskId: text("task_id").references(() => projectTasks.id, { onDelete: "set null" }),
    adminUserId: text("admin_user_id").references(() => adminUsers.id, { onDelete: "set null" }),
    workDate: varchar("work_date", { length: 32 }).notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    isBillable: boolean("is_billable").notNull().default(true),
    description: text("description").notNull().default(""),
    status: varchar("status", { length: 24 }).notNull().default("Logged"),
    approvedBy: text("approved_by").references(() => adminUsers.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("time_entries_project_idx").on(t.projectId, t.workDate),
    index("time_entries_user_idx").on(t.adminUserId, t.workDate),
  ],
);

// --- Finance & Invoicing (integer minor units / cents) ---

export const invoices = pgTable(
  "invoices",
  {
    id: text("id").primaryKey(),
    referenceCode: text("reference_code").notNull().unique(),
    clientId: text("client_id").references(() => clients.id, { onDelete: "set null" }),
    organizationId: text("organization_id").references(() => crmOrganizations.id, {
      onDelete: "set null",
    }),
    proposalId: text("proposal_id").references(() => proposals.id, { onDelete: "set null" }),
    contractId: text("contract_id").references(() => contracts.id, { onDelete: "set null" }),
    projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    status: varchar("status", { length: 32 }).notNull().default("Draft"),
    currency: varchar("currency", { length: 8 }).notNull().default("USD"),
    subtotalCents: bigint("subtotal_cents", { mode: "number" }).notNull().default(0),
    discountCents: bigint("discount_cents", { mode: "number" }).notNull().default(0),
    taxRateBps: integer("tax_rate_bps").notNull().default(0),
    taxCents: bigint("tax_cents", { mode: "number" }).notNull().default(0),
    totalCents: bigint("total_cents", { mode: "number" }).notNull().default(0),
    paidCents: bigint("paid_cents", { mode: "number" }).notNull().default(0),
    issueDate: varchar("issue_date", { length: 32 }).notNull().default(""),
    dueDate: varchar("due_date", { length: 32 }).notNull().default(""),
    paymentTerms: text("payment_terms").notNull().default("Net 30"),
    notes: text("notes").notNull().default(""),
    approvedBy: text("approved_by").references(() => adminUsers.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("invoices_status_idx").on(t.status),
    index("invoices_client_idx").on(t.clientId),
    index("invoices_project_idx").on(t.projectId),
  ],
);

export const invoiceItems = pgTable(
  "invoice_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    invoiceId: text("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    description: text("description").notNull(),
    quantity: integer("quantity").notNull().default(1),
    unitPriceCents: bigint("unit_price_cents", { mode: "number" }).notNull().default(0),
    lineTotalCents: bigint("line_total_cents", { mode: "number" }).notNull().default(0),
  },
  (t) => [index("invoice_items_invoice_idx").on(t.invoiceId, t.sortOrder)],
);

export const payments = pgTable(
  "payments",
  {
    id: text("id").primaryKey(),
    invoiceId: text("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "restrict" }),
    referenceCode: text("reference_code").notNull().default(""),
    currency: varchar("currency", { length: 8 }).notNull().default("USD"),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    method: varchar("method", { length: 32 }).notNull().default("Bank Transfer"),
    status: varchar("status", { length: 24 }).notNull().default("Recorded"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    notes: text("notes").notNull().default(""),
    recordedBy: text("recorded_by").references(() => adminUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payments_invoice_idx").on(t.invoiceId)],
);

export const expenses = pgTable(
  "expenses",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
    category: varchar("category", { length: 48 }).notNull().default("General"),
    vendor: text("vendor").notNull().default(""),
    description: text("description").notNull(),
    currency: varchar("currency", { length: 8 }).notNull().default("USD"),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    incurredDate: varchar("incurred_date", { length: 32 }).notNull(),
    status: varchar("status", { length: 24 }).notNull().default("Pending"),
    submittedBy: text("submitted_by").references(() => adminUsers.id, { onDelete: "set null" }),
    approvedBy: text("approved_by").references(() => adminUsers.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("expenses_project_idx").on(t.projectId), index("expenses_status_idx").on(t.status)],
);

// --- Customer Support Tickets ---

export const supportTickets = pgTable(
  "support_tickets",
  {
    id: text("id").primaryKey(),
    referenceCode: text("reference_code").notNull().unique(),
    clientId: text("client_id").references(() => clients.id, { onDelete: "set null" }),
    projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
    subject: text("subject").notNull(),
    description: text("description").notNull().default(""),
    category: varchar("category", { length: 48 }).notNull().default("General"),
    priority: varchar("priority", { length: 16 }).notNull().default("Medium"),
    status: varchar("status", { length: 32 }).notNull().default("Open"),
    assignedUserId: text("assigned_user_id").references(() => adminUsers.id, {
      onDelete: "set null",
    }),
    slaDueAt: timestamp("sla_due_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("support_tickets_status_idx").on(t.status),
    index("support_tickets_client_idx").on(t.clientId),
    index("support_tickets_assignee_idx").on(t.assignedUserId),
  ],
);

export const ticketMessages = pgTable(
  "ticket_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => supportTickets.id, { onDelete: "cascade" }),
    authorType: varchar("author_type", { length: 16 }).notNull().default("staff"),
    authorId: text("author_id").notNull().default(""),
    authorName: text("author_name").notNull().default(""),
    body: text("body").notNull(),
    isInternalNote: boolean("is_internal_note").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ticket_messages_ticket_idx").on(t.ticketId, t.createdAt)],
);

// --- Client Portal (strictly isolated customer auth realm) ---

export const clientUsers = pgTable(
  "client_users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull().unique(),
    fullName: text("full_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    status: varchar("status", { length: 24 }).notNull().default("Invited"),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("client_users_email_idx").on(t.email)],
);

export const clientMemberships = pgTable(
  "client_memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clientUserId: text("client_user_id")
      .notNull()
      .references(() => clientUsers.id, { onDelete: "cascade" }),
    clientId: text("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 32 }).notNull().default("Client User"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("client_memberships_user_client_idx").on(t.clientUserId, t.clientId),
    index("client_memberships_client_idx").on(t.clientId),
  ],
);

export const clientSessions = pgTable(
  "client_sessions",
  {
    tokenHash: varchar("token_hash", { length: 64 }).primaryKey(),
    clientUserId: text("client_user_id")
      .notNull()
      .references(() => clientUsers.id, { onDelete: "cascade" }),
    activeClientId: text("active_client_id").references(() => clients.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("client_sessions_user_idx").on(t.clientUserId)],
);

// --- HR & Workforce Extensions ---

export const leaveRequests = pgTable(
  "leave_requests",
  {
    id: text("id").primaryKey(),
    personnelId: text("personnel_id")
      .notNull()
      .references(() => personnel.application, { onDelete: "cascade" }),
    category: varchar("category", { length: 32 }).notNull().default("Annual"),
    startDate: varchar("start_date", { length: 32 }).notNull(),
    endDate: varchar("end_date", { length: 32 }).notNull(),
    daysRequested: integer("days_requested").notNull().default(1),
    reason: text("reason").notNull().default(""),
    status: varchar("status", { length: 24 }).notNull().default("Pending"),
    reviewedBy: text("reviewed_by").references(() => adminUsers.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("leave_requests_personnel_idx").on(t.personnelId),
    index("leave_requests_status_idx").on(t.status),
  ],
);

export const attendanceRecords = pgTable(
  "attendance_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    personnelId: text("personnel_id")
      .notNull()
      .references(() => personnel.application, { onDelete: "cascade" }),
    workDate: varchar("work_date", { length: 32 }).notNull(),
    status: varchar("status", { length: 24 }).notNull().default("Present"),
    minutesWorked: integer("minutes_worked").notNull().default(0),
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("attendance_personnel_date_idx").on(t.personnelId, t.workDate)],
);

export const employeeDocuments = pgTable(
  "employee_documents",
  {
    id: text("id").primaryKey(),
    personnelId: text("personnel_id")
      .notNull()
      .references(() => personnel.application, { onDelete: "cascade" }),
    title: text("title").notNull(),
    category: varchar("category", { length: 32 }).notNull().default("General"),
    storageKey: text("storage_key").notNull(),
    mimeType: varchar("mime_type", { length: 128 }).notNull().default("application/pdf"),
    originalFilename: text("original_filename").notNull().default(""),
    byteSize: integer("byte_size").notNull().default(0),
    sha256: varchar("sha256", { length: 64 }).notNull().default(""),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    uploadedBy: text("uploaded_by").references(() => adminUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("employee_documents_personnel_idx").on(t.personnelId)],
);

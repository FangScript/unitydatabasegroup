import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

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

export const services = pgTable(
  "services",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    subtitle: text("subtitle").notNull().default(""),
    category: text("category").notNull().default(""),
    status: varchar("status", { length: 32 }).notNull().default("Published"),
    description: text("description").notNull().default(""),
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
  (table) => [index("services_status_idx").on(table.status)],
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("leads_status_idx").on(table.status),
    index("leads_created_at_idx").on(table.createdAt),
    index("leads_email_idx").on(table.email),
    index("leads_assigned_user_idx").on(table.assignedUserId),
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

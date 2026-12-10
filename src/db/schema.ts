import { index, jsonb, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("pages_status_idx").on(table.status)],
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

export const mediaAssets = pgTable("media_assets", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  filename: text("filename").notNull().default(""),
  category: text("category").notNull().default("Image"),
  urlOrKey: text("url_or_key").notNull().default(""),
  status: varchar("status", { length: 32 }).notNull().default("Published"),
  displayDate: text("display_date").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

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
    message: text("message").notNull().default(""),
    displayDate: text("display_date").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("leads_status_idx").on(table.status),
    index("leads_created_at_idx").on(table.createdAt),
    index("leads_email_idx").on(table.email),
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

import crypto from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  adminUsers,
  auditLogs,
  chatbotLeads,
  clients,
  contracts,
  crmActivities,
  crmContacts,
  crmOpportunities,
  crmTasks,
  emailThreads,
  leadEvents,
  leads,
} from "../schema";
import type { DemoRecord } from "@/lib/demo-data";
import type { CrmLeadDto, PaginatedResult } from "@/lib/crm-types";
import { notifyCrmLeadAssigned } from "./notifications.repository";

export type LeadEventItem = {
  id: string;
  leadId: string;
  eventType: string;
  note: string;
  createdAt: string;
};

export type LeadPageFilters = {
  page?: number | undefined;
  pageSize?: number | undefined;
  query?: string | undefined;
  status?: string | undefined;
  source?: string | undefined;
  priority?: string | undefined;
  assignedUserId?: string | undefined;
  serviceDivision?: string | undefined;
  tag?: string | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
  includeArchived?: boolean | undefined;
  scopedUserId?: string | undefined;
};

function newLeadId(): string {
  return `lead-${crypto.randomBytes(6).toString("hex")}`;
}

function mapLeadRow(r: typeof leads.$inferSelect, userNameMap: Map<string, string>): CrmLeadDto {
  return {
    id: r.id,
    name: r.name,
    company: r.company,
    serviceInterest: r.serviceInterest,
    email: r.email,
    phoneOrRole: r.phoneOrRole,
    source: r.source,
    status: r.status,
    priority: r.priority,
    assignedUserId: r.assignedUserId ?? null,
    assignedUserName: r.assignedUserId ? (userNameMap.get(r.assignedUserId) ?? null) : null,
    message: r.message,
    displayDate: r.displayDate,
    jobTitle: r.jobTitle,
    country: r.country,
    website: r.website,
    serviceDivision: r.serviceDivision,
    estimatedBudgetCents: r.estimatedBudgetCents ?? null,
    currency: r.currency,
    tags: Array.isArray(r.tags) ? r.tags : [],
    nextFollowUpAt: r.nextFollowUpAt?.toISOString() ?? null,
    lastActivityAt: r.lastActivityAt?.toISOString() ?? null,
    version: r.version,
    archivedAt: r.archivedAt?.toISOString() ?? null,
    convertedClientId: r.convertedClientId ?? null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function buildLeadConditions(filters: LeadPageFilters): SQL[] {
  const conditions: SQL[] = [];
  if (!filters.includeArchived) {
    conditions.push(isNull(leads.archivedAt));
  }
  if (filters.scopedUserId) {
    conditions.push(eq(leads.assignedUserId, filters.scopedUserId));
  }
  if (filters.status && filters.status !== "All") {
    conditions.push(eq(leads.status, filters.status));
  }
  if (filters.source && filters.source !== "All") {
    conditions.push(eq(leads.source, filters.source));
  }
  if (filters.priority && filters.priority !== "All") {
    conditions.push(eq(leads.priority, filters.priority));
  }
  if (filters.assignedUserId === "__unassigned__") {
    conditions.push(isNull(leads.assignedUserId));
  } else if (filters.assignedUserId && filters.assignedUserId !== "All") {
    conditions.push(eq(leads.assignedUserId, filters.assignedUserId));
  }
  if (filters.serviceDivision && filters.serviceDivision !== "All") {
    conditions.push(eq(leads.serviceDivision, filters.serviceDivision));
  }
  if (filters.tag?.trim()) {
    const tagVal = filters.tag.trim();
    conditions.push(sql`${leads.tags} ? ${tagVal}`);
  }
  if (filters.dateFrom?.trim()) {
    const d = new Date(filters.dateFrom);
    if (!Number.isNaN(d.getTime())) {
      conditions.push(gte(leads.createdAt, d));
    }
  }
  if (filters.dateTo?.trim()) {
    const d = new Date(filters.dateTo);
    if (!Number.isNaN(d.getTime())) {
      d.setUTCHours(23, 59, 59, 999);
      conditions.push(lte(leads.createdAt, d));
    }
  }
  if (filters.query?.trim()) {
    const q = `%${filters.query.trim()}%`;
    conditions.push(
      or(
        ilike(leads.name, q),
        ilike(leads.email, q),
        ilike(leads.company, q),
        ilike(leads.serviceInterest, q),
        ilike(leads.message, q),
      )!,
    );
  }
  return conditions;
}

/** Persist a public contact form submission with an initial lead event in a transaction. */
export async function submitPublicLead(item: DemoRecord, db: UnityDb = getDb()): Promise<void> {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(leads).values({
      id: item.id,
      name: item.title,
      company: item.subtitle,
      serviceInterest: item.category,
      email: item.email.trim().toLowerCase(),
      phoneOrRole: item.role,
      source: item.source || "Website Form",
      status: "New",
      message: item.content,
      displayDate: item.date,
      lastActivityAt: now,
    });

    await tx.insert(leadEvents).values({
      leadId: item.id,
      eventType: "submitted",
      note: `Public submission via ${item.source || "Website Form"}`,
    });

    await tx.insert(crmActivities).values({
      entityType: "lead",
      entityId: item.id,
      activityType: "note",
      summary: `Public inquiry submitted via ${item.source || "Website Form"}`,
      metadata: { source: item.source || "Website Form", serviceInterest: item.category },
    });
  });
}

/** Retrieve all active leads (bounded legacy helper for CSV/compat callers). */
export async function listAllLeads(db: UnityDb = getDb()): Promise<DemoRecord[]> {
  const rows = await db
    .select()
    .from(leads)
    .where(isNull(leads.archivedAt))
    .orderBy(desc(leads.createdAt))
    .limit(5000);
  return rows.map((r) => ({
    id: r.id,
    title: r.name,
    subtitle: r.company,
    category: r.serviceInterest,
    status: r.status,
    content: r.message,
    date: r.displayDate,
    image: "",
    email: r.email,
    role: r.phoneOrRole,
    source: r.source,
  }));
}

/** Scale-safe SQL-paginated leads query using COUNT(*), indexed filters, and LIMIT/OFFSET. */
export async function listLeadsPage(
  filters: LeadPageFilters = {},
  db: UnityDb = getDb(),
): Promise<PaginatedResult<CrmLeadDto>> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(filters.pageSize ?? 25)));
  const offset = (page - 1) * pageSize;

  const conditions = buildLeadConditions(filters);
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [[countRow], rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(leads)
      .where(whereClause),
    db
      .select()
      .from(leads)
      .where(whereClause)
      .orderBy(desc(leads.createdAt), desc(leads.id))
      .limit(pageSize)
      .offset(offset),
  ]);

  const userIds = Array.from(
    new Set(rows.map((r) => r.assignedUserId).filter((id): id is string => Boolean(id))),
  );
  const userNameMap = new Map<string, string>();
  if (userIds.length > 0) {
    const users = await db
      .select({ id: adminUsers.id, name: adminUsers.name })
      .from(adminUsers)
      .where(inArray(adminUsers.id, userIds));
    for (const u of users) userNameMap.set(u.id, u.name);
  }

  const total = countRow?.total ?? 0;
  return {
    items: rows.map((r) => mapLeadRow(r, userNameMap)),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/** Filtered leads query for CSV export (bounded at 10,000 rows). */
export async function listLeadsForExport(
  filters: LeadPageFilters = {},
  db: UnityDb = getDb(),
): Promise<CrmLeadDto[]> {
  const conditions = buildLeadConditions(filters);
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const rows = await db
    .select()
    .from(leads)
    .where(whereClause)
    .orderBy(desc(leads.createdAt), desc(leads.id))
    .limit(10000);

  const userIds = Array.from(
    new Set(rows.map((r) => r.assignedUserId).filter((id): id is string => Boolean(id))),
  );
  const userNameMap = new Map<string, string>();
  if (userIds.length > 0) {
    const users = await db
      .select({ id: adminUsers.id, name: adminUsers.name })
      .from(adminUsers)
      .where(inArray(adminUsers.id, userIds));
    for (const u of users) userNameMap.set(u.id, u.name);
  }

  return rows.map((r) => mapLeadRow(r, userNameMap));
}

/** Create a lead manually inside CRM with event, activity, audit log, and optional assignment notification. */
export async function createCrmLead(
  input: {
    name: string;
    email: string;
    company?: string | undefined;
    phoneOrRole?: string | undefined;
    serviceInterest?: string | undefined;
    serviceDivision?: string | undefined;
    source?: string | undefined;
    status?: string | undefined;
    priority?: string | undefined;
    assignedUserId?: string | null | undefined;
    jobTitle?: string | undefined;
    country?: string | undefined;
    website?: string | undefined;
    estimatedBudgetCents?: number | null | undefined;
    currency?: string | undefined;
    tags?: string[] | undefined;
    nextFollowUpAt?: string | null | undefined;
    message?: string | undefined;
    actorUserId: string;
    actorEmail?: string | undefined;
  },
  db: UnityDb = getDb(),
): Promise<CrmLeadDto> {
  const now = new Date();
  const id = newLeadId();
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanTags = Array.from(
    new Set((input.tags ?? []).map((t) => t.trim()).filter(Boolean)),
  ).slice(0, 20);
  const followUp = input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : null;

  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(leads)
      .values({
        id,
        name: input.name.trim(),
        email: cleanEmail,
        company: input.company?.trim() ?? "",
        phoneOrRole: input.phoneOrRole?.trim() ?? "",
        serviceInterest: input.serviceInterest?.trim() ?? "",
        serviceDivision: input.serviceDivision?.trim() ?? "",
        source: input.source?.trim() || "Manual CRM",
        status: input.status?.trim() || "New",
        priority: input.priority?.trim() || "Medium",
        assignedUserId: input.assignedUserId ?? null,
        jobTitle: input.jobTitle?.trim() ?? "",
        country: input.country?.trim() ?? "",
        website: input.website?.trim() ?? "",
        estimatedBudgetCents:
          typeof input.estimatedBudgetCents === "number" ? input.estimatedBudgetCents : null,
        currency: input.currency?.trim() || "USD",
        tags: cleanTags,
        nextFollowUpAt: followUp && !Number.isNaN(followUp.getTime()) ? followUp : null,
        lastActivityAt: now,
        message: input.message?.trim() ?? "",
        displayDate: now.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
      })
      .returning();

    await tx.insert(leadEvents).values({
      leadId: id,
      eventType: "lead.created",
      note: `Lead created in CRM (${input.source?.trim() || "Manual CRM"})`,
    });

    await tx.insert(crmActivities).values({
      entityType: "lead",
      entityId: id,
      activityType: "note",
      summary: `Created lead "${input.name.trim()}"`,
      metadata: { source: input.source?.trim() || "Manual CRM" },
      actorUserId: input.actorUserId,
    });

    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: "crm.lead.create",
      entityType: "leads",
      entityId: id,
      metadata: { email: cleanEmail },
    });

    if (input.assignedUserId) {
      const [assignee] = await tx
        .select({ name: adminUsers.name })
        .from(adminUsers)
        .where(eq(adminUsers.id, input.assignedUserId))
        .limit(1);
      await notifyCrmLeadAssigned(
        {
          leadId: id,
          leadName: input.name.trim(),
          assignedUserId: input.assignedUserId,
          ...(assignee?.name ? { assignedUserName: assignee.name } : {}),
          ...(input.actorEmail ? { actorEmail: input.actorEmail } : {}),
        },
        tx as unknown as UnityDb,
      );
    }

    return row!;
  });

  const userNameMap = new Map<string, string>();
  if (created.assignedUserId) {
    const [u] = await db
      .select({ id: adminUsers.id, name: adminUsers.name })
      .from(adminUsers)
      .where(eq(adminUsers.id, created.assignedUserId))
      .limit(1);
    if (u) userNameMap.set(u.id, u.name);
  }

  return mapLeadRow(created, userNameMap);
}

/** Update lead attributes, tags, assignment, or status with optional optimistic concurrency. */
export async function updateCrmLead(
  input: {
    leadId: string;
    expectedVersion?: number | undefined;
    name?: string | undefined;
    company?: string | undefined;
    email?: string | undefined;
    phoneOrRole?: string | undefined;
    serviceInterest?: string | undefined;
    serviceDivision?: string | undefined;
    status?: string | undefined;
    priority?: string | undefined;
    assignedUserId?: string | null | undefined;
    jobTitle?: string | undefined;
    country?: string | undefined;
    website?: string | undefined;
    estimatedBudgetCents?: number | null | undefined;
    currency?: string | undefined;
    tags?: string[] | undefined;
    nextFollowUpAt?: string | null | undefined;
    message?: string | undefined;
    archived?: boolean | undefined;
    actorUserId: string;
    actorEmail?: string | undefined;
  },
  db: UnityDb = getDb(),
): Promise<CrmLeadDto> {
  const now = new Date();
  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(leads).where(eq(leads.id, input.leadId)).limit(1);
    if (!existing) throw new Error("Lead not found");

    if (typeof input.expectedVersion === "number" && existing.version !== input.expectedVersion) {
      throw new Error(
        `Concurrent lead conflict: expected v${input.expectedVersion}, found v${existing.version}. Reload before saving.`,
      );
    }

    const patch: Partial<typeof leads.$inferInsert> = {
      updatedAt: now,
      lastActivityAt: now,
    };
    if (typeof input.name === "string") patch.name = input.name.trim();
    if (typeof input.company === "string") patch.company = input.company.trim();
    if (typeof input.email === "string") patch.email = input.email.trim().toLowerCase();
    if (typeof input.phoneOrRole === "string") patch.phoneOrRole = input.phoneOrRole.trim();
    if (typeof input.serviceInterest === "string")
      patch.serviceInterest = input.serviceInterest.trim();
    if (typeof input.serviceDivision === "string")
      patch.serviceDivision = input.serviceDivision.trim();
    if (typeof input.status === "string") patch.status = input.status.trim();
    if (typeof input.priority === "string") patch.priority = input.priority.trim();
    if (input.assignedUserId !== undefined) patch.assignedUserId = input.assignedUserId;
    if (typeof input.jobTitle === "string") patch.jobTitle = input.jobTitle.trim();
    if (typeof input.country === "string") patch.country = input.country.trim();
    if (typeof input.website === "string") patch.website = input.website.trim();
    if (input.estimatedBudgetCents !== undefined)
      patch.estimatedBudgetCents = input.estimatedBudgetCents;
    if (typeof input.currency === "string") patch.currency = input.currency.trim();
    if (Array.isArray(input.tags)) {
      patch.tags = Array.from(new Set(input.tags.map((t) => t.trim()).filter(Boolean))).slice(
        0,
        20,
      );
    }
    if (input.nextFollowUpAt !== undefined) {
      if (!input.nextFollowUpAt) {
        patch.nextFollowUpAt = null;
      } else {
        const d = new Date(input.nextFollowUpAt);
        patch.nextFollowUpAt = !Number.isNaN(d.getTime()) ? d : null;
      }
    }
    if (typeof input.message === "string") patch.message = input.message.trim();
    if (typeof input.archived === "boolean") {
      patch.archivedAt = input.archived ? now : null;
    }

    const whereCond =
      typeof input.expectedVersion === "number"
        ? and(eq(leads.id, input.leadId), eq(leads.version, input.expectedVersion))
        : eq(leads.id, input.leadId);

    const [saved] = await tx
      .update(leads)
      .set({
        ...patch,
        version: sql`${leads.version} + 1`,
      })
      .where(whereCond)
      .returning();

    if (!saved) {
      throw new Error(
        `Concurrent lead conflict: expected v${input.expectedVersion}, found stale state. Reload before saving.`,
      );
    }

    if (input.status && input.status !== existing.status) {
      await tx.insert(leadEvents).values({
        leadId: saved.id,
        eventType: "status_changed",
        note: `Status: ${existing.status} → ${input.status}`,
      });
      await tx.insert(crmActivities).values({
        entityType: "lead",
        entityId: saved.id,
        activityType: "status_change",
        summary: `Lead status changed: ${existing.status} → ${input.status}`,
        metadata: { from: existing.status, to: input.status },
        actorUserId: input.actorUserId,
      });
    }

    if (input.assignedUserId !== undefined && input.assignedUserId !== existing.assignedUserId) {
      let assigneeName = "Unassigned";
      if (input.assignedUserId) {
        const [u] = await tx
          .select({ name: adminUsers.name })
          .from(adminUsers)
          .where(eq(adminUsers.id, input.assignedUserId))
          .limit(1);
        assigneeName = u?.name || input.assignedUserId;
        await notifyCrmLeadAssigned(
          {
            leadId: saved.id,
            leadName: saved.name,
            assignedUserId: input.assignedUserId,
            assignedUserName: assigneeName,
            ...(input.actorEmail ? { actorEmail: input.actorEmail } : {}),
          },
          tx as unknown as UnityDb,
        );
      }
      await tx.insert(leadEvents).values({
        leadId: saved.id,
        eventType: "lead.assigned",
        note: `Owner updated to ${assigneeName}`,
      });
      await tx.insert(crmActivities).values({
        entityType: "lead",
        entityId: saved.id,
        activityType: "status_change",
        summary: `Lead assigned to ${assigneeName}`,
        metadata: { assignedUserId: input.assignedUserId },
        actorUserId: input.actorUserId,
      });
    }

    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: "crm.lead.update",
      entityType: "leads",
      entityId: saved.id,
      metadata: { version: saved.version },
    });

    return saved;
  });

  const userNameMap = new Map<string, string>();
  if (updated.assignedUserId) {
    const [u] = await db
      .select({ id: adminUsers.id, name: adminUsers.name })
      .from(adminUsers)
      .where(eq(adminUsers.id, updated.assignedUserId))
      .limit(1);
    if (u) userNameMap.set(u.id, u.name);
  }

  return mapLeadRow(updated, userNameMap);
}

/** Bulk status / owner / archive / tag update for selected leads. */
export async function bulkUpdateLeads(
  input: {
    leadIds: string[];
    action: "status" | "assign" | "archive" | "unarchive" | "add_tag";
    status?: string | undefined;
    assignedUserId?: string | null | undefined;
    tag?: string | undefined;
    actorUserId: string;
    actorEmail?: string | undefined;
  },
  db: UnityDb = getDb(),
): Promise<{ updatedCount: number }> {
  const uniqueIds = Array.from(new Set(input.leadIds.map((id) => id.trim()).filter(Boolean))).slice(
    0,
    200,
  );
  if (uniqueIds.length === 0) return { updatedCount: 0 };
  const now = new Date();

  return db.transaction(async (tx) => {
    const targets = await tx.select().from(leads).where(inArray(leads.id, uniqueIds));
    if (targets.length === 0) return { updatedCount: 0 };

    if (input.action === "status" && input.status) {
      await tx
        .update(leads)
        .set({
          status: input.status,
          lastActivityAt: now,
          updatedAt: now,
          version: sql`${leads.version} + 1`,
        })
        .where(inArray(leads.id, uniqueIds));

      await tx.insert(leadEvents).values(
        targets.map((t) => ({
          leadId: t.id,
          eventType: "status_changed",
          note: `Bulk status update: ${t.status} → ${input.status}`,
        })),
      );
      await tx.insert(crmActivities).values(
        targets.map((t) => ({
          entityType: "lead",
          entityId: t.id,
          activityType: "status_change",
          summary: `Bulk status update: ${t.status} → ${input.status}`,
          metadata: { bulk: true, to: input.status },
          actorUserId: input.actorUserId,
        })),
      );
    } else if (input.action === "assign") {
      await tx
        .update(leads)
        .set({
          assignedUserId: input.assignedUserId ?? null,
          lastActivityAt: now,
          updatedAt: now,
          version: sql`${leads.version} + 1`,
        })
        .where(inArray(leads.id, uniqueIds));

      let assigneeName = "Unassigned";
      if (input.assignedUserId) {
        const [u] = await tx
          .select({ name: adminUsers.name })
          .from(adminUsers)
          .where(eq(adminUsers.id, input.assignedUserId))
          .limit(1);
        assigneeName = u?.name || input.assignedUserId;
      }

      await tx.insert(leadEvents).values(
        targets.map((t) => ({
          leadId: t.id,
          eventType: "lead.assigned",
          note: `Bulk assigned to ${assigneeName}`,
        })),
      );
      await tx.insert(crmActivities).values(
        targets.map((t) => ({
          entityType: "lead",
          entityId: t.id,
          activityType: "status_change",
          summary: `Bulk assigned to ${assigneeName}`,
          metadata: { bulk: true, assignedUserId: input.assignedUserId ?? null },
          actorUserId: input.actorUserId,
        })),
      );
    } else if (input.action === "archive" || input.action === "unarchive") {
      const archivedAt = input.action === "archive" ? now : null;
      await tx
        .update(leads)
        .set({
          archivedAt,
          updatedAt: now,
          version: sql`${leads.version} + 1`,
        })
        .where(inArray(leads.id, uniqueIds));

      await tx.insert(crmActivities).values(
        targets.map((t) => ({
          entityType: "lead",
          entityId: t.id,
          activityType: "status_change",
          summary: input.action === "archive" ? "Lead archived" : "Lead restored from archive",
          metadata: { bulk: true, action: input.action },
          actorUserId: input.actorUserId,
        })),
      );
    } else if (input.action === "add_tag" && input.tag?.trim()) {
      const cleanTag = input.tag.trim();
      for (const t of targets) {
        const nextTags = Array.from(new Set([...(t.tags ?? []), cleanTag])).slice(0, 20);
        await tx
          .update(leads)
          .set({
            tags: nextTags,
            updatedAt: now,
            version: sql`${leads.version} + 1`,
          })
          .where(eq(leads.id, t.id));
      }
    }

    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: `crm.lead.bulk_${input.action}`,
      entityType: "leads",
      entityId: uniqueIds[0]!,
      metadata: { count: targets.length, leadIds: uniqueIds },
    });

    return { updatedCount: targets.length };
  });
}

/** Find potential duplicate active leads by normalized email or name+company. */
export async function findDuplicateLeads(
  params: {
    leadId?: string | undefined;
    scopedUserId?: string | undefined;
    limit?: number | undefined;
  } = {},
  db: UnityDb = getDb(),
): Promise<Array<{ matchReason: string; lead: CrmLeadDto; candidates: CrmLeadDto[] }>> {
  const userRows = await db.select({ id: adminUsers.id, name: adminUsers.name }).from(adminUsers);
  const userNameMap = new Map(userRows.map((u) => [u.id, u.name]));

  if (params.leadId) {
    const [anchor] = await db
      .select()
      .from(leads)
      .where(and(eq(leads.id, params.leadId), isNull(leads.archivedAt)))
      .limit(1);
    if (!anchor) return [];

    const emailLower = anchor.email.trim().toLowerCase();
    const nameLower = anchor.name.trim().toLowerCase();
    const companyLower = anchor.company.trim().toLowerCase();

    const matchPredicates: SQL[] = [sql`lower(${leads.email}) = ${emailLower}`];
    if (nameLower && companyLower) {
      matchPredicates.push(
        and(
          sql`lower(${leads.name}) = ${nameLower}`,
          sql`lower(${leads.company}) = ${companyLower}`,
        )!,
      );
    }

    const conds: SQL[] = [
      isNull(leads.archivedAt),
      ne(leads.id, anchor.id),
      or(...matchPredicates)!,
    ];
    if (params.scopedUserId) conds.push(eq(leads.assignedUserId, params.scopedUserId));

    const candidates = await db
      .select()
      .from(leads)
      .where(and(...conds))
      .orderBy(desc(leads.createdAt))
      .limit(20);

    if (candidates.length === 0) return [];
    return [
      {
        matchReason: candidates.some((c) => c.email.trim().toLowerCase() === emailLower)
          ? "Matching email address"
          : "Matching name & company",
        lead: mapLeadRow(anchor, userNameMap),
        candidates: candidates.map((c) => mapLeadRow(c, userNameMap)),
      },
    ];
  }

  // Group duplicate emails across active leads
  const dupEmailRows = await db.execute(sql`
    SELECT lower(email) AS norm_email
    FROM leads
    WHERE archived_at IS NULL
      AND email <> ''
      ${params.scopedUserId ? sql`AND assigned_user_id = ${params.scopedUserId}` : sql``}
    GROUP BY lower(email)
    HAVING count(*) > 1
    ORDER BY max(created_at) DESC
    LIMIT ${Math.min(50, Math.max(1, params.limit ?? 20))}
  `);

  const normEmails = dupEmailRows.rows
    .map((r) => (r as { norm_email?: string }).norm_email)
    .filter((v): v is string => Boolean(v));
  if (normEmails.length === 0) return [];

  const matchedRows = await db
    .select()
    .from(leads)
    .where(and(isNull(leads.archivedAt), inArray(sql`lower(${leads.email})`, normEmails)))
    .orderBy(asc(leads.createdAt));

  const grouped = new Map<string, CrmLeadDto[]>();
  for (const row of matchedRows) {
    const key = row.email.trim().toLowerCase();
    const list = grouped.get(key) ?? [];
    list.push(mapLeadRow(row, userNameMap));
    grouped.set(key, list);
  }

  const results: Array<{ matchReason: string; lead: CrmLeadDto; candidates: CrmLeadDto[] }> = [];
  for (const [, group] of grouped.entries()) {
    if (group.length < 2) continue;
    const [primary, ...rest] = group;
    if (primary) {
      results.push({
        matchReason: "Duplicate email address",
        lead: primary,
        candidates: rest,
      });
    }
  }
  return results;
}

/**
 * Transactional duplicate lead merge with SELECT ... FOR UPDATE locking.
 * Re-parents all FKs from sourceLeadId -> targetLeadId, merges tags/notes,
 * soft-archives sourceLeadId, and logs crm_activities (merge) + audit_logs.
 */
export async function mergeDuplicateLeads(
  input: {
    sourceLeadId: string;
    targetLeadId: string;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  if (!input.sourceLeadId || !input.targetLeadId) {
    throw new Error("Both source and target lead IDs are required.");
  }
  if (input.sourceLeadId === input.targetLeadId) {
    throw new Error("Source and target leads must be different.");
  }

  const now = new Date();
  const orderedIds = [input.sourceLeadId, input.targetLeadId].sort();

  return db.transaction(async (tx) => {
    // Deterministic row-level FOR UPDATE lock to prevent deadlocks and concurrent edits
    const locked = await tx
      .select()
      .from(leads)
      .where(inArray(leads.id, orderedIds))
      .orderBy(asc(leads.id))
      .for("update");

    const source = locked.find((l) => l.id === input.sourceLeadId);
    const target = locked.find((l) => l.id === input.targetLeadId);

    if (!source) throw new Error("Source lead not found");
    if (!target) throw new Error("Target lead not found");
    if (source.archivedAt) throw new Error("Source lead is already archived");
    if (target.archivedAt) throw new Error("Target lead is archived and cannot receive merges");

    // Re-parent all 8 foreign-key tables + crm_activities sequentially inside the transaction
    const movedEvents = await tx
      .update(leadEvents)
      .set({ leadId: target.id })
      .where(eq(leadEvents.leadId, source.id))
      .returning({ id: leadEvents.id });
    const movedOpps = await tx
      .update(crmOpportunities)
      .set({ leadId: target.id, updatedAt: now })
      .where(eq(crmOpportunities.leadId, source.id))
      .returning({ id: crmOpportunities.id });
    const movedContacts = await tx
      .update(crmContacts)
      .set({ leadId: target.id, updatedAt: now })
      .where(eq(crmContacts.leadId, source.id))
      .returning({ id: crmContacts.id });
    const movedTasks = await tx
      .update(crmTasks)
      .set({ leadId: target.id, updatedAt: now })
      .where(eq(crmTasks.leadId, source.id))
      .returning({ id: crmTasks.id });
    const movedContracts = await tx
      .update(contracts)
      .set({ linkedLeadId: target.id, updatedAt: now })
      .where(eq(contracts.linkedLeadId, source.id))
      .returning({ id: contracts.id });
    const movedClients = await tx
      .update(clients)
      .set({ linkedLeadId: target.id, updatedAt: now })
      .where(eq(clients.linkedLeadId, source.id))
      .returning({ id: clients.id });
    const movedThreads = await tx
      .update(emailThreads)
      .set({ linkedLeadId: target.id, updatedAt: now })
      .where(eq(emailThreads.linkedLeadId, source.id))
      .returning({ id: emailThreads.id });
    const movedChatbotLeads = await tx
      .update(chatbotLeads)
      .set({ leadId: target.id })
      .where(eq(chatbotLeads.leadId, source.id))
      .returning({ id: chatbotLeads.id });
    const movedActivities = await tx
      .update(crmActivities)
      .set({ entityId: target.id })
      .where(and(eq(crmActivities.entityType, "lead"), eq(crmActivities.entityId, source.id)))
      .returning({ id: crmActivities.id });

    // Merge tags & notes & missing target attributes
    const mergedTags = Array.from(new Set([...(target.tags ?? []), ...(source.tags ?? [])])).slice(
      0,
      30,
    );

    const sourceMsg = source.message.trim();
    const targetMsg = target.message.trim();
    const mergedMessage =
      sourceMsg && sourceMsg !== targetMsg
        ? targetMsg
          ? `${targetMsg}\n\n[Merged from ${source.id} (${source.email})]: ${sourceMsg}`
          : sourceMsg
        : targetMsg;

    const [updatedTarget] = await tx
      .update(leads)
      .set({
        company: target.company || source.company,
        phoneOrRole: target.phoneOrRole || source.phoneOrRole,
        serviceInterest: target.serviceInterest || source.serviceInterest,
        serviceDivision: target.serviceDivision || source.serviceDivision,
        jobTitle: target.jobTitle || source.jobTitle,
        country: target.country || source.country,
        website: target.website || source.website,
        estimatedBudgetCents: target.estimatedBudgetCents ?? source.estimatedBudgetCents,
        assignedUserId: target.assignedUserId ?? source.assignedUserId,
        convertedClientId: target.convertedClientId ?? source.convertedClientId,
        tags: mergedTags,
        message: mergedMessage,
        lastActivityAt: now,
        updatedAt: now,
        version: sql`${leads.version} + 1`,
      })
      .where(eq(leads.id, target.id))
      .returning();

    // Soft-archive source lead
    const [archivedSource] = await tx
      .update(leads)
      .set({
        archivedAt: now,
        updatedAt: now,
        version: sql`${leads.version} + 1`,
      })
      .where(eq(leads.id, source.id))
      .returning();

    const reparentedCounts = {
      leadEvents: movedEvents.length,
      opportunities: movedOpps.length,
      contacts: movedContacts.length,
      tasks: movedTasks.length,
      contracts: movedContracts.length,
      clients: movedClients.length,
      emailThreads: movedThreads.length,
      chatbotLeads: movedChatbotLeads.length,
      activities: movedActivities.length,
    };

    await tx.insert(leadEvents).values({
      leadId: target.id,
      eventType: "lead.merged",
      note: `Merged duplicate lead ${source.id} (${source.email}) into ${target.id}`,
    });

    await tx.insert(crmActivities).values({
      entityType: "lead",
      entityId: target.id,
      activityType: "merge",
      summary: `Merged duplicate lead ${source.name} (${source.id}) into ${target.name} (${target.id})`,
      metadata: {
        sourceLeadId: source.id,
        targetLeadId: target.id,
        reparentedCounts,
      },
      actorUserId: input.actorUserId,
    });

    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: "crm.lead.merge",
      entityType: "leads",
      entityId: target.id,
      metadata: {
        sourceLeadId: source.id,
        targetLeadId: target.id,
        reparentedCounts,
      },
    });

    return {
      targetLead: updatedTarget!,
      archivedSourceLead: archivedSource!,
      reparentedCounts,
    };
  });
}

/** Retrieve timeline events for a specific lead (admin-only). */
export async function getLeadEvents(
  leadId: string,
  db: UnityDb = getDb(),
): Promise<LeadEventItem[]> {
  const rows = await db
    .select()
    .from(leadEvents)
    .where(eq(leadEvents.leadId, leadId))
    .orderBy(desc(leadEvents.createdAt));
  return rows.map((r) => ({
    id: r.id,
    leadId: r.leadId,
    eventType: r.eventType,
    note: r.note,
    createdAt: r.createdAt.toISOString(),
  }));
}

/** Add an internal follow-up note to a lead and record crm_activities + audit_logs. */
export async function addLeadNote(
  leadId: string,
  note: string,
  actorUserId?: string,
  db: UnityDb = getDb(),
): Promise<LeadEventItem[]> {
  const cleanNote = note.trim();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(leadEvents).values({
      leadId,
      eventType: "note",
      note: cleanNote,
    });
    await tx.insert(crmActivities).values({
      entityType: "lead",
      entityId: leadId,
      activityType: "note",
      summary: cleanNote,
      metadata: {},
      actorUserId: actorUserId ?? null,
    });
    await tx.update(leads).set({ lastActivityAt: now, updatedAt: now }).where(eq(leads.id, leadId));
    if (actorUserId) {
      await tx.insert(auditLogs).values({
        actorUserId,
        action: "lead.note_added",
        entityType: "leads",
        entityId: leadId,
      });
    }
  });
  return getLeadEvents(leadId, db);
}

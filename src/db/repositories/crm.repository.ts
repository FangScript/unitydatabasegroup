import crypto from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  adminUsers,
  auditLogs,
  clients,
  contracts,
  crmActivities,
  crmContacts,
  crmOpportunities,
  crmOpportunityStageHistory,
  crmOrganizations,
  crmTasks,
  leadEvents,
  leads,
  proposals,
  siteSettings,
} from "../schema";
import {
  CRM_PIPELINE_STAGES,
  DEFAULT_CRM_SETTINGS,
  getDefaultProbabilityForStage,
  type CrmActivityMetadata,
  type CrmAssigneeOption,
  type CrmClientDto,
  type CrmContactDto,
  type CrmMetadataPrimitive,
  type CrmMetadataValue,
  type CrmOpportunityDto,
  type CrmOrganizationDto,
  type CrmReportsData,
  type CrmSettingsConfig,
  type CrmTaskDto,
  type CrmUnifiedActivityDto,
  type PaginatedResult,
} from "@/lib/crm-types";

const CRM_SETTINGS_ID = "crm_settings";

function newId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(6).toString("hex")}`;
}

function isDbInstance(val: unknown): val is UnityDb {
  return Boolean(val && typeof val === "object" && "select" in val && "insert" in val);
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function isCloseOverdue(stage: string, expectedCloseDate: string): boolean {
  if (!expectedCloseDate) return false;
  if (stage === "Closed Won" || stage === "Closed Lost") return false;
  return expectedCloseDate < todayIsoDate();
}

function toMetadataPrimitive(val: unknown): CrmMetadataPrimitive {
  if (val === null || typeof val === "string" || typeof val === "boolean") return val;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  return String(val);
}

function sanitizeCrmMetadata(raw: unknown): CrmActivityMetadata {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: CrmActivityMetadata = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      out[k] = v.map(toMetadataPrimitive);
    } else if (v && typeof v === "object") {
      const nested: Record<string, CrmMetadataPrimitive | CrmMetadataPrimitive[]> = {};
      for (const [nk, nv] of Object.entries(v as Record<string, unknown>)) {
        if (nv === undefined) continue;
        nested[nk] = Array.isArray(nv) ? nv.map(toMetadataPrimitive) : toMetadataPrimitive(nv);
      }
      out[k] = nested;
    } else {
      out[k] = toMetadataPrimitive(v) as CrmMetadataValue;
    }
  }
  return out;
}

export async function listCrmAssignees(db: UnityDb = getDb()): Promise<CrmAssigneeOption[]> {
  const rows = await db
    .select({
      id: adminUsers.id,
      name: adminUsers.name,
      role: adminUsers.role,
    })
    .from(adminUsers)
    .where(eq(adminUsers.status, "Active"))
    .orderBy(asc(adminUsers.name));
  return rows;
}

export async function getCrmOverview(
  optionsOrDb: { scopedUserId?: string } | UnityDb = {},
  maybeDb?: UnityDb,
) {
  const options = isDbInstance(optionsOrDb) ? {} : optionsOrDb;
  const db = isDbInstance(optionsOrDb) ? optionsOrDb : (maybeDb ?? getDb());
  const scopedUserId = options.scopedUserId;

  const leadFilter = scopedUserId
    ? and(isNull(leads.archivedAt), eq(leads.assignedUserId, scopedUserId))
    : isNull(leads.archivedAt);
  const oppFilter = scopedUserId
    ? and(isNull(crmOpportunities.archivedAt), eq(crmOpportunities.ownerUserId, scopedUserId))
    : isNull(crmOpportunities.archivedAt);

  const [
    [leadCounts],
    [oppCounts],
    [taskCounts],
    [orgCount],
    [contactCount],
    [clientCount],
    pipelineCurrencyRows,
    wonCurrencyRows,
    stageRows,
    sourceRows,
    recentLeads,
    recentOpps,
    recentTasks,
    recentOrgs,
    recentContacts,
    recentClients,
    recentActivitiesRes,
    assignees,
  ] = await Promise.all([
    db
      .select({
        totalLeads: sql<number>`count(*)::int`,
        newLeads: sql<number>`count(*) filter (where ${leads.status} = 'New')::int`,
        qualifiedLeads: sql<number>`count(*) filter (where ${leads.status} = 'Qualified')::int`,
        unassignedLeads: sql<number>`count(*) filter (where ${leads.assignedUserId} is null)::int`,
      })
      .from(leads)
      .where(leadFilter),
    db
      .select({
        activeOpportunities: sql<number>`count(*) filter (where ${crmOpportunities.stage} not in ('Closed Won', 'Closed Lost'))::int`,
        wonDeals: sql<number>`count(*) filter (where ${crmOpportunities.stage} = 'Closed Won')::int`,
        lostDeals: sql<number>`count(*) filter (where ${crmOpportunities.stage} = 'Closed Lost')::int`,
      })
      .from(crmOpportunities)
      .where(oppFilter),
    db
      .select({
        overdueTasks: sql<number>`count(*) filter (where ${crmTasks.completedAt} is null and ${crmTasks.dueAt} is not null and ${crmTasks.dueAt} < now())::int`,
      })
      .from(crmTasks),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(crmOrganizations)
      .where(isNull(crmOrganizations.archivedAt)),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(crmContacts)
      .where(isNull(crmContacts.archivedAt)),
    db.select({ total: sql<number>`count(*)::int` }).from(clients),
    db
      .select({
        currency: crmOpportunities.currency,
        totalCents: sql<string>`coalesce(sum(${crmOpportunities.valueCents}), 0)::text`,
      })
      .from(crmOpportunities)
      .where(
        and(
          oppFilter,
          ne(crmOpportunities.stage, "Closed Won"),
          ne(crmOpportunities.stage, "Closed Lost"),
        ),
      )
      .groupBy(crmOpportunities.currency),
    db
      .select({
        currency: crmOpportunities.currency,
        totalCents: sql<string>`coalesce(sum(${crmOpportunities.valueCents}), 0)::text`,
      })
      .from(crmOpportunities)
      .where(and(oppFilter, eq(crmOpportunities.stage, "Closed Won")))
      .groupBy(crmOpportunities.currency),
    db
      .select({
        stage: crmOpportunities.stage,
        count: sql<number>`count(*)::int`,
      })
      .from(crmOpportunities)
      .where(oppFilter)
      .groupBy(crmOpportunities.stage),
    db
      .select({
        source: leads.source,
        count: sql<number>`count(*)::int`,
      })
      .from(leads)
      .where(leadFilter)
      .groupBy(leads.source),
    db.select().from(leads).where(leadFilter).orderBy(desc(leads.createdAt)).limit(50),
    db
      .select()
      .from(crmOpportunities)
      .where(oppFilter)
      .orderBy(desc(crmOpportunities.updatedAt))
      .limit(50),
    db.select().from(crmTasks).orderBy(desc(crmTasks.createdAt)).limit(50),
    db
      .select()
      .from(crmOrganizations)
      .where(isNull(crmOrganizations.archivedAt))
      .orderBy(desc(crmOrganizations.updatedAt))
      .limit(50),
    db
      .select()
      .from(crmContacts)
      .where(isNull(crmContacts.archivedAt))
      .orderBy(desc(crmContacts.updatedAt))
      .limit(50),
    db.select().from(clients).orderBy(desc(clients.createdAt)).limit(50),
    listActivitiesPage({ page: 1, pageSize: 15 }, db),
    listCrmAssignees(db),
  ]);

  const now = Date.now();
  const pipelineByCurrency: Record<string, number> = {};
  for (const row of pipelineCurrencyRows) {
    pipelineByCurrency[row.currency || "USD"] = Number(row.totalCents ?? 0);
  }
  const wonByCurrency: Record<string, number> = {};
  for (const row of wonCurrencyRows) {
    wonByCurrency[row.currency || "USD"] = Number(row.totalCents ?? 0);
  }

  const byStage: Record<string, number> = {};
  for (const st of CRM_PIPELINE_STAGES) byStage[st] = 0;
  for (const row of stageRows) byStage[row.stage] = row.count;

  const bySource: Record<string, number> = {};
  for (const row of sourceRows) {
    bySource[row.source || "Unknown"] = row.count;
  }

  return {
    metrics: {
      totalLeads: leadCounts?.totalLeads ?? 0,
      newLeads: leadCounts?.newLeads ?? 0,
      qualifiedLeads: leadCounts?.qualifiedLeads ?? 0,
      unassignedLeads: leadCounts?.unassignedLeads ?? 0,
      activeOpportunities: oppCounts?.activeOpportunities ?? 0,
      wonDeals: oppCounts?.wonDeals ?? 0,
      lostDeals: oppCounts?.lostDeals ?? 0,
      overdueTasks: taskCounts?.overdueTasks ?? 0,
      organizations: orgCount?.total ?? 0,
      contacts: contactCount?.total ?? 0,
      clients: clientCount?.total ?? 0,
      pipelineByCurrency,
      wonByCurrency,
      byStage,
      bySource,
    },
    leads: recentLeads.map((l) => ({
      ...l,
      createdAt: l.createdAt.toISOString(),
      updatedAt: l.updatedAt.toISOString(),
      nextFollowUpAt: l.nextFollowUpAt?.toISOString() ?? null,
      lastActivityAt: l.lastActivityAt?.toISOString() ?? null,
      archivedAt: l.archivedAt?.toISOString() ?? null,
    })),
    opportunities: recentOpps.map((o) => ({
      ...o,
      stageEnteredAt: o.stageEnteredAt.toISOString(),
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
      archivedAt: o.archivedAt?.toISOString() ?? null,
    })),
    tasks: recentTasks.map((t) => ({
      ...t,
      dueAt: t.dueAt?.toISOString() ?? null,
      completedAt: t.completedAt?.toISOString() ?? null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      isOverdue: !t.completedAt && !!t.dueAt && t.dueAt.getTime() < now,
    })),
    organizations: recentOrgs.map((o) => ({
      ...o,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
      archivedAt: o.archivedAt?.toISOString() ?? null,
    })),
    contacts: recentContacts.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      archivedAt: c.archivedAt?.toISOString() ?? null,
    })),
    clients: recentClients.map((c) => ({
      id: c.id,
      companyName: c.companyName,
      contactName: c.contactName,
      email: c.email,
      phone: c.phone,
      website: c.website,
      industry: c.industry,
      country: c.country,
      address: c.address,
      status: c.status,
      linkedLeadId: c.linkedLeadId ?? null,
      organizationId: c.organizationId ?? null,
      notes: c.notes,
      version: c.version,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    })),
    recentActivities: recentActivitiesRes.items,
    assignees,
  };
}

export type OpportunityPageFilters = {
  page?: number | undefined;
  pageSize?: number | undefined;
  query?: string | undefined;
  stage?: string | undefined;
  ownerUserId?: string | undefined;
  serviceDivision?: string | undefined;
  leadId?: string | undefined;
  clientId?: string | undefined;
  organizationId?: string | undefined;
  overdueOnly?: boolean | undefined;
  includeArchived?: boolean | undefined;
  scopedUserId?: string | undefined;
};

function buildOpportunityConditions(filters: OpportunityPageFilters): SQL[] {
  const conditions: SQL[] = [];
  if (!filters.includeArchived) {
    conditions.push(isNull(crmOpportunities.archivedAt));
  }
  if (filters.scopedUserId) {
    conditions.push(eq(crmOpportunities.ownerUserId, filters.scopedUserId));
  }
  if (filters.stage && filters.stage !== "All") {
    conditions.push(eq(crmOpportunities.stage, filters.stage));
  }
  if (filters.ownerUserId && filters.ownerUserId !== "All") {
    conditions.push(eq(crmOpportunities.ownerUserId, filters.ownerUserId));
  }
  if (filters.serviceDivision && filters.serviceDivision !== "All") {
    conditions.push(eq(crmOpportunities.serviceDivision, filters.serviceDivision));
  }
  if (filters.leadId) {
    conditions.push(eq(crmOpportunities.leadId, filters.leadId));
  }
  if (filters.clientId) {
    conditions.push(eq(crmOpportunities.clientId, filters.clientId));
  }
  if (filters.organizationId) {
    conditions.push(eq(crmOpportunities.organizationId, filters.organizationId));
  }
  if (filters.overdueOnly) {
    const today = todayIsoDate();
    conditions.push(
      and(
        ne(crmOpportunities.stage, "Closed Won"),
        ne(crmOpportunities.stage, "Closed Lost"),
        ne(crmOpportunities.expectedCloseDate, ""),
        lt(crmOpportunities.expectedCloseDate, today),
      )!,
    );
  }
  if (filters.query?.trim()) {
    const q = `%${filters.query.trim()}%`;
    conditions.push(
      or(
        ilike(crmOpportunities.title, q),
        ilike(crmOpportunities.serviceDivision, q),
        ilike(crmOpportunities.id, q),
      )!,
    );
  }
  return conditions;
}

async function hydrateOpportunityRows(
  rows: Array<typeof crmOpportunities.$inferSelect>,
  db: UnityDb,
): Promise<CrmOpportunityDto[]> {
  if (rows.length === 0) return [];
  const oppIds = rows.map((r) => r.id);
  const leadIds = Array.from(
    new Set(rows.map((r) => r.leadId).filter((v): v is string => Boolean(v))),
  );
  const orgIds = Array.from(
    new Set(rows.map((r) => r.organizationId).filter((v): v is string => Boolean(v))),
  );
  const contactIds = Array.from(
    new Set(rows.map((r) => r.contactId).filter((v): v is string => Boolean(v))),
  );
  const ownerIds = Array.from(
    new Set(rows.map((r) => r.ownerUserId).filter((v): v is string => Boolean(v))),
  );

  const [leadRows, orgRows, contactRows, ownerRows, overdueTaskRows] = await Promise.all([
    leadIds.length > 0
      ? db.select({ id: leads.id, name: leads.name }).from(leads).where(inArray(leads.id, leadIds))
      : Promise.resolve([]),
    orgIds.length > 0
      ? db
          .select({ id: crmOrganizations.id, legalName: crmOrganizations.legalName })
          .from(crmOrganizations)
          .where(inArray(crmOrganizations.id, orgIds))
      : Promise.resolve([]),
    contactIds.length > 0
      ? db
          .select({ id: crmContacts.id, fullName: crmContacts.fullName })
          .from(crmContacts)
          .where(inArray(crmContacts.id, contactIds))
      : Promise.resolve([]),
    ownerIds.length > 0
      ? db
          .select({ id: adminUsers.id, name: adminUsers.name })
          .from(adminUsers)
          .where(inArray(adminUsers.id, ownerIds))
      : Promise.resolve([]),
    db
      .select({
        opportunityId: crmTasks.opportunityId,
        count: sql<number>`count(*)::int`,
      })
      .from(crmTasks)
      .where(
        and(
          inArray(crmTasks.opportunityId, oppIds),
          isNull(crmTasks.completedAt),
          isNotNull(crmTasks.dueAt),
          sql`${crmTasks.dueAt} < now()`,
        ),
      )
      .groupBy(crmTasks.opportunityId),
  ]);

  const leadMap = new Map(leadRows.map((r) => [r.id, r.name]));
  const orgMap = new Map(orgRows.map((r) => [r.id, r.legalName]));
  const contactMap = new Map(contactRows.map((r) => [r.id, r.fullName]));
  const ownerMap = new Map(ownerRows.map((r) => [r.id, r.name]));
  const overdueMap = new Map(
    overdueTaskRows.filter((r) => Boolean(r.opportunityId)).map((r) => [r.opportunityId!, r.count]),
  );

  return rows.map((o) => ({
    id: o.id,
    title: o.title,
    leadId: o.leadId ?? null,
    leadName: o.leadId ? (leadMap.get(o.leadId) ?? null) : null,
    organizationId: o.organizationId ?? null,
    organizationName: o.organizationId ? (orgMap.get(o.organizationId) ?? null) : null,
    contactId: o.contactId ?? null,
    contactName: o.contactId ? (contactMap.get(o.contactId) ?? null) : null,
    clientId: o.clientId ?? null,
    serviceDivision: o.serviceDivision,
    serviceIds: Array.isArray(o.serviceIds) ? o.serviceIds : [],
    stage: o.stage,
    valueCents: o.valueCents ?? null,
    currency: o.currency,
    probability: o.probability,
    expectedCloseDate: o.expectedCloseDate,
    ownerUserId: o.ownerUserId ?? null,
    ownerName: o.ownerUserId ? (ownerMap.get(o.ownerUserId) ?? null) : null,
    lostReason: o.lostReason,
    stageEnteredAt: o.stageEnteredAt.toISOString(),
    version: o.version,
    archivedAt: o.archivedAt?.toISOString() ?? null,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
    overdueTaskCount: overdueMap.get(o.id) ?? 0,
    isCloseDateOverdue: isCloseOverdue(o.stage, o.expectedCloseDate),
  }));
}

export async function listOpportunitiesPage(
  filters: OpportunityPageFilters = {},
  db: UnityDb = getDb(),
): Promise<PaginatedResult<CrmOpportunityDto>> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(filters.pageSize ?? 25)));
  const offset = (page - 1) * pageSize;

  const conditions = buildOpportunityConditions(filters);
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [[countRow], rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(crmOpportunities)
      .where(whereClause),
    db
      .select()
      .from(crmOpportunities)
      .where(whereClause)
      .orderBy(desc(crmOpportunities.updatedAt), desc(crmOpportunities.id))
      .limit(pageSize)
      .offset(offset),
  ]);

  const items = await hydrateOpportunityRows(rows, db);
  const total = countRow?.total ?? 0;
  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function listPipelineOpportunities(
  filters: Pick<
    OpportunityPageFilters,
    "query" | "ownerUserId" | "serviceDivision" | "scopedUserId"
  > = {},
  db: UnityDb = getDb(),
): Promise<CrmOpportunityDto[]> {
  const conditions = buildOpportunityConditions({ ...filters, includeArchived: false });
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const rows = await db
    .select()
    .from(crmOpportunities)
    .where(whereClause)
    .orderBy(desc(crmOpportunities.updatedAt))
    .limit(250);
  return hydrateOpportunityRows(rows, db);
}

export async function listOpportunitiesForExport(
  filters: OpportunityPageFilters = {},
  db: UnityDb = getDb(),
): Promise<CrmOpportunityDto[]> {
  const conditions = buildOpportunityConditions(filters);
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const rows = await db
    .select()
    .from(crmOpportunities)
    .where(whereClause)
    .orderBy(desc(crmOpportunities.updatedAt))
    .limit(10000);
  return hydrateOpportunityRows(rows, db);
}

export async function createOpportunityFromLead(
  input: {
    leadId: string;
    title: string;
    valueCents?: number | undefined;
    currency?: string | undefined;
    serviceDivision?: string | undefined;
    organizationId?: string | null | undefined;
    contactId?: string | null | undefined;
    clientId?: string | null | undefined;
    expectedCloseDate?: string | undefined;
    probability?: number | undefined;
    ownerUserId: string;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    const [lead] = await tx.select().from(leads).where(eq(leads.id, input.leadId)).limit(1);
    if (!lead) throw new Error("Lead not found");
    const oppId = newId("opp");
    const settings = await getCrmSettings(tx as unknown as UnityDb);
    const defaultProb =
      typeof input.probability === "number"
        ? input.probability
        : getDefaultProbabilityForStage("Qualified", settings.stageProbabilities);

    const [created] = await tx
      .insert(crmOpportunities)
      .values({
        id: oppId,
        title: input.title.trim(),
        leadId: lead.id,
        organizationId: input.organizationId ?? null,
        contactId: input.contactId ?? null,
        clientId: input.clientId ?? lead.convertedClientId ?? null,
        serviceDivision: input.serviceDivision || lead.serviceDivision || "",
        stage: "Qualified",
        valueCents:
          typeof input.valueCents === "number" ? input.valueCents : lead.estimatedBudgetCents,
        currency: input.currency || lead.currency || settings.defaultCurrency || "USD",
        probability: defaultProb,
        expectedCloseDate: input.expectedCloseDate?.trim() ?? "",
        ownerUserId: input.ownerUserId,
      })
      .returning();

    const now = new Date();
    await tx
      .update(leads)
      .set({ status: "Qualified", lastActivityAt: now, updatedAt: now })
      .where(eq(leads.id, lead.id));

    await tx.insert(crmOpportunityStageHistory).values({
      opportunityId: oppId,
      fromStage: "New Inquiry",
      toStage: "Qualified",
      actorUserId: input.actorUserId,
      reason: "Qualified from lead",
    });

    await tx.insert(leadEvents).values({
      leadId: lead.id,
      eventType: "opportunity.created",
      note: `Created opportunity "${input.title}" (${oppId})`,
    });

    await tx.insert(crmActivities).values({
      entityType: "opportunity",
      entityId: oppId,
      activityType: "status_change",
      summary: `Opportunity "${input.title.trim()}" created from lead ${lead.name}`,
      metadata: { leadId: lead.id, stage: "Qualified" },
      actorUserId: input.actorUserId,
    });

    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: "crm.opportunity.create",
      entityType: "crm_opportunity",
      entityId: oppId,
      metadata: { leadId: lead.id },
    });
    return created!;
  });
}

export async function transitionOpportunityStage(
  input: {
    opportunityId: string;
    toStage: string;
    expectedVersion: number;
    actorUserId: string;
    reason?: string | undefined;
  },
  db: UnityDb = getDb(),
) {
  if (!(CRM_PIPELINE_STAGES as readonly string[]).includes(input.toStage)) {
    throw new Error(`Invalid pipeline stage "${input.toStage}"`);
  }
  const now = new Date();
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(crmOpportunities)
      .where(eq(crmOpportunities.id, input.opportunityId))
      .limit(1);
    if (!existing) throw new Error("Opportunity not found");

    const settings = await getCrmSettings(tx as unknown as UnityDb);
    const nextProbability =
      input.toStage === "Closed Won"
        ? 100
        : input.toStage === "Closed Lost"
          ? 0
          : getDefaultProbabilityForStage(input.toStage, settings.stageProbabilities);

    const [updated] = await tx
      .update(crmOpportunities)
      .set({
        stage: input.toStage,
        probability: nextProbability,
        lostReason:
          input.toStage === "Closed Lost"
            ? (input.reason ?? existing.lostReason)
            : existing.lostReason,
        stageEnteredAt: now,
        version: sql`${crmOpportunities.version} + 1`,
        updatedAt: now,
      })
      .where(
        and(
          eq(crmOpportunities.id, input.opportunityId),
          eq(crmOpportunities.version, input.expectedVersion),
        ),
      )
      .returning();
    if (!updated) {
      throw new Error(
        `Concurrent stage conflict: expected v${input.expectedVersion}, found v${existing.version}. Reload before moving.`,
      );
    }

    await tx.insert(crmOpportunityStageHistory).values({
      opportunityId: existing.id,
      fromStage: existing.stage,
      toStage: input.toStage,
      actorUserId: input.actorUserId,
      reason: input.reason ?? "",
    });

    await tx.insert(crmActivities).values({
      entityType: "opportunity",
      entityId: existing.id,
      activityType: "status_change",
      summary: `Stage changed: ${existing.stage} → ${input.toStage}`,
      metadata: {
        from: existing.stage,
        to: input.toStage,
        reason: input.reason ?? "",
        version: updated.version,
      },
      actorUserId: input.actorUserId,
    });

    if (existing.leadId) {
      await tx.insert(leadEvents).values({
        leadId: existing.leadId,
        eventType: "opportunity.stage_changed",
        note: `${existing.stage} → ${input.toStage}${input.reason ? ` (${input.reason})` : ""}`,
      });
    }

    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: "crm.opportunity.stage",
      entityType: "crm_opportunity",
      entityId: existing.id,
      metadata: { from: existing.stage, to: input.toStage, version: updated.version },
    });
    return updated;
  });
}

export async function updateOpportunity(
  input: {
    opportunityId: string;
    expectedVersion: number;
    title?: string | undefined;
    serviceDivision?: string | undefined;
    stage?: string | undefined;
    valueCents?: number | null | undefined;
    currency?: string | undefined;
    probability?: number | undefined;
    expectedCloseDate?: string | undefined;
    organizationId?: string | null | undefined;
    contactId?: string | null | undefined;
    clientId?: string | null | undefined;
    ownerUserId?: string | null | undefined;
    lostReason?: string | undefined;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(crmOpportunities)
      .where(eq(crmOpportunities.id, input.opportunityId))
      .limit(1);
    if (!existing) throw new Error("Opportunity not found");

    const stageChanged = Boolean(input.stage && input.stage !== existing.stage);
    if (input.stage && !(CRM_PIPELINE_STAGES as readonly string[]).includes(input.stage)) {
      throw new Error(`Invalid pipeline stage "${input.stage}"`);
    }

    const patch: Partial<typeof crmOpportunities.$inferInsert> = {
      updatedAt: now,
    };
    if (typeof input.title === "string") patch.title = input.title.trim();
    if (typeof input.serviceDivision === "string")
      patch.serviceDivision = input.serviceDivision.trim();
    if (typeof input.stage === "string") {
      patch.stage = input.stage;
      if (stageChanged) {
        patch.stageEnteredAt = now;
        if (typeof input.probability !== "number") {
          if (input.stage === "Closed Won") patch.probability = 100;
          else if (input.stage === "Closed Lost") patch.probability = 0;
        }
      }
    }
    if (input.valueCents !== undefined) patch.valueCents = input.valueCents;
    if (typeof input.currency === "string") patch.currency = input.currency.trim();
    if (typeof input.probability === "number") {
      patch.probability = Math.max(0, Math.min(100, Math.round(input.probability)));
    }
    if (typeof input.expectedCloseDate === "string") {
      patch.expectedCloseDate = input.expectedCloseDate.trim();
    }
    if (input.organizationId !== undefined) patch.organizationId = input.organizationId;
    if (input.contactId !== undefined) patch.contactId = input.contactId;
    if (input.clientId !== undefined) patch.clientId = input.clientId;
    if (input.ownerUserId !== undefined) patch.ownerUserId = input.ownerUserId;
    if (typeof input.lostReason === "string") patch.lostReason = input.lostReason.trim();

    const [updated] = await tx
      .update(crmOpportunities)
      .set({
        ...patch,
        version: sql`${crmOpportunities.version} + 1`,
      })
      .where(
        and(
          eq(crmOpportunities.id, input.opportunityId),
          eq(crmOpportunities.version, input.expectedVersion),
        ),
      )
      .returning();

    if (!updated) {
      throw new Error(
        `Concurrent opportunity conflict: expected v${input.expectedVersion}, found v${existing.version}. Reload before saving.`,
      );
    }

    if (stageChanged && input.stage) {
      await tx.insert(crmOpportunityStageHistory).values({
        opportunityId: existing.id,
        fromStage: existing.stage,
        toStage: input.stage,
        actorUserId: input.actorUserId,
        reason: input.lostReason ?? "",
      });
      await tx.insert(crmActivities).values({
        entityType: "opportunity",
        entityId: existing.id,
        activityType: "status_change",
        summary: `Stage changed: ${existing.stage} → ${input.stage}`,
        metadata: { from: existing.stage, to: input.stage, version: updated.version },
        actorUserId: input.actorUserId,
      });
    } else {
      await tx.insert(crmActivities).values({
        entityType: "opportunity",
        entityId: existing.id,
        activityType: "note",
        summary: `Updated opportunity "${updated.title}"`,
        metadata: { version: updated.version },
        actorUserId: input.actorUserId,
      });
    }

    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: "crm.opportunity.update",
      entityType: "crm_opportunity",
      entityId: existing.id,
      metadata: { version: updated.version },
    });

    return updated;
  });
}

export async function archiveOpportunity(
  input: {
    opportunityId: string;
    expectedVersion: number;
    archived: boolean;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  const [updated] = await db
    .update(crmOpportunities)
    .set({
      archivedAt: input.archived ? now : null,
      updatedAt: now,
      version: sql`${crmOpportunities.version} + 1`,
    })
    .where(
      and(
        eq(crmOpportunities.id, input.opportunityId),
        eq(crmOpportunities.version, input.expectedVersion),
      ),
    )
    .returning();
  if (!updated) {
    throw new Error("Concurrent opportunity conflict or opportunity not found.");
  }
  await db.insert(auditLogs).values({
    actorUserId: input.actorUserId,
    action: input.archived ? "crm.opportunity.archive" : "crm.opportunity.restore",
    entityType: "crm_opportunity",
    entityId: input.opportunityId,
    metadata: { version: updated.version },
  });
  return updated;
}

export async function listOrganizationsPage(
  filters: {
    page?: number | undefined;
    pageSize?: number | undefined;
    query?: string | undefined;
    includeArchived?: boolean | undefined;
  } = {},
  db: UnityDb = getDb(),
): Promise<PaginatedResult<CrmOrganizationDto>> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(filters.pageSize ?? 25)));
  const offset = (page - 1) * pageSize;

  const conditions: SQL[] = [];
  if (!filters.includeArchived) conditions.push(isNull(crmOrganizations.archivedAt));
  if (filters.query?.trim()) {
    const q = `%${filters.query.trim()}%`;
    conditions.push(
      or(
        ilike(crmOrganizations.legalName, q),
        ilike(crmOrganizations.industry, q),
        ilike(crmOrganizations.country, q),
        ilike(crmOrganizations.website, q),
      )!,
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [[countRow], rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(crmOrganizations)
      .where(whereClause),
    db
      .select()
      .from(crmOrganizations)
      .where(whereClause)
      .orderBy(desc(crmOrganizations.updatedAt), asc(crmOrganizations.legalName))
      .limit(pageSize)
      .offset(offset),
  ]);

  const orgIds = rows.map((r) => r.id);
  const [contactCounts, oppCounts] =
    orgIds.length > 0
      ? await Promise.all([
          db
            .select({
              orgId: crmContacts.organizationId,
              count: sql<number>`count(*)::int`,
            })
            .from(crmContacts)
            .where(and(inArray(crmContacts.organizationId, orgIds), isNull(crmContacts.archivedAt)))
            .groupBy(crmContacts.organizationId),
          db
            .select({
              orgId: crmOpportunities.organizationId,
              count: sql<number>`count(*)::int`,
            })
            .from(crmOpportunities)
            .where(
              and(
                inArray(crmOpportunities.organizationId, orgIds),
                isNull(crmOpportunities.archivedAt),
              ),
            )
            .groupBy(crmOpportunities.organizationId),
        ])
      : [[], []];

  const cMap = new Map(
    contactCounts.filter((r) => Boolean(r.orgId)).map((r) => [r.orgId!, r.count]),
  );
  const oMap = new Map(oppCounts.filter((r) => Boolean(r.orgId)).map((r) => [r.orgId!, r.count]));

  const total = countRow?.total ?? 0;
  return {
    items: rows.map((o) => ({
      ...o,
      ownerUserId: o.ownerUserId ?? null,
      clientId: o.clientId ?? null,
      archivedAt: o.archivedAt?.toISOString() ?? null,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
      contactCount: cMap.get(o.id) ?? 0,
      opportunityCount: oMap.get(o.id) ?? 0,
    })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function createOrganization(
  input: {
    legalName: string;
    website?: string | undefined;
    industry?: string | undefined;
    companySize?: string | undefined;
    country?: string | undefined;
    address?: string | undefined;
    notes?: string | undefined;
    ownerUserId?: string | undefined;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const id = newId("org");
  const [org] = await db
    .insert(crmOrganizations)
    .values({
      id,
      legalName: input.legalName.trim(),
      website: input.website?.trim() ?? "",
      industry: input.industry?.trim() ?? "",
      companySize: input.companySize?.trim() ?? "",
      country: input.country?.trim() ?? "United States",
      address: input.address?.trim() ?? "",
      notes: input.notes?.trim() ?? "",
      ownerUserId: input.ownerUserId ?? input.actorUserId,
    })
    .returning();
  await db.insert(crmActivities).values({
    entityType: "organization",
    entityId: id,
    activityType: "note",
    summary: `Created organization "${input.legalName.trim()}"`,
    metadata: {},
    actorUserId: input.actorUserId,
  });
  await db.insert(auditLogs).values({
    actorUserId: input.actorUserId,
    action: "crm.organization.create",
    entityType: "crm_organization",
    entityId: id,
    metadata: { legalName: input.legalName },
  });
  return org!;
}

export async function updateOrganization(
  input: {
    organizationId: string;
    expectedVersion: number;
    legalName?: string | undefined;
    website?: string | undefined;
    industry?: string | undefined;
    companySize?: string | undefined;
    country?: string | undefined;
    address?: string | undefined;
    notes?: string | undefined;
    archived?: boolean | undefined;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  const patch: Partial<typeof crmOrganizations.$inferInsert> = { updatedAt: now };
  if (typeof input.legalName === "string") patch.legalName = input.legalName.trim();
  if (typeof input.website === "string") patch.website = input.website.trim();
  if (typeof input.industry === "string") patch.industry = input.industry.trim();
  if (typeof input.companySize === "string") patch.companySize = input.companySize.trim();
  if (typeof input.country === "string") patch.country = input.country.trim();
  if (typeof input.address === "string") patch.address = input.address.trim();
  if (typeof input.notes === "string") patch.notes = input.notes.trim();
  if (typeof input.archived === "boolean") patch.archivedAt = input.archived ? now : null;

  const [updated] = await db
    .update(crmOrganizations)
    .set({
      ...patch,
      version: sql`${crmOrganizations.version} + 1`,
    })
    .where(
      and(
        eq(crmOrganizations.id, input.organizationId),
        eq(crmOrganizations.version, input.expectedVersion),
      ),
    )
    .returning();

  if (!updated) {
    throw new Error("Concurrent organization conflict or organization not found.");
  }

  await db.insert(auditLogs).values({
    actorUserId: input.actorUserId,
    action: input.archived ? "crm.organization.archive" : "crm.organization.update",
    entityType: "crm_organization",
    entityId: input.organizationId,
    metadata: { version: updated.version },
  });
  return updated;
}

export async function listContactsPage(
  filters: {
    page?: number | undefined;
    pageSize?: number | undefined;
    query?: string | undefined;
    organizationId?: string | undefined;
    leadId?: string | undefined;
    includeArchived?: boolean | undefined;
  } = {},
  db: UnityDb = getDb(),
): Promise<PaginatedResult<CrmContactDto>> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(filters.pageSize ?? 25)));
  const offset = (page - 1) * pageSize;

  const conditions: SQL[] = [];
  if (!filters.includeArchived) conditions.push(isNull(crmContacts.archivedAt));
  if (filters.organizationId)
    conditions.push(eq(crmContacts.organizationId, filters.organizationId));
  if (filters.leadId) conditions.push(eq(crmContacts.leadId, filters.leadId));
  if (filters.query?.trim()) {
    const q = `%${filters.query.trim()}%`;
    conditions.push(
      or(
        ilike(crmContacts.fullName, q),
        ilike(crmContacts.email, q),
        ilike(crmContacts.jobTitle, q),
        ilike(crmContacts.phone, q),
      )!,
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [[countRow], rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(crmContacts)
      .where(whereClause),
    db
      .select()
      .from(crmContacts)
      .where(whereClause)
      .orderBy(desc(crmContacts.updatedAt), asc(crmContacts.fullName))
      .limit(pageSize)
      .offset(offset),
  ]);

  const orgIds = Array.from(
    new Set(rows.map((r) => r.organizationId).filter((v): v is string => Boolean(v))),
  );
  const orgMap = new Map<string, string>();
  if (orgIds.length > 0) {
    const orgs = await db
      .select({ id: crmOrganizations.id, legalName: crmOrganizations.legalName })
      .from(crmOrganizations)
      .where(inArray(crmOrganizations.id, orgIds));
    for (const o of orgs) orgMap.set(o.id, o.legalName);
  }

  const total = countRow?.total ?? 0;
  return {
    items: rows.map((c) => ({
      ...c,
      organizationId: c.organizationId ?? null,
      organizationName: c.organizationId ? (orgMap.get(c.organizationId) ?? null) : null,
      leadId: c.leadId ?? null,
      archivedAt: c.archivedAt?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function createContact(
  input: {
    fullName: string;
    email?: string | undefined;
    phone?: string | undefined;
    jobTitle?: string | undefined;
    preferredChannel?: string | undefined;
    notes?: string | undefined;
    organizationId?: string | undefined;
    leadId?: string | undefined;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const id = newId("cnt");
  const [contact] = await db
    .insert(crmContacts)
    .values({
      id,
      fullName: input.fullName.trim(),
      email: input.email?.trim() ?? "",
      phone: input.phone?.trim() ?? "",
      jobTitle: input.jobTitle?.trim() ?? "",
      preferredChannel: input.preferredChannel?.trim() || "Email",
      notes: input.notes?.trim() ?? "",
      organizationId: input.organizationId || null,
      leadId: input.leadId || null,
    })
    .returning();
  await db.insert(crmActivities).values({
    entityType: "contact",
    entityId: id,
    activityType: "note",
    summary: `Created contact "${input.fullName.trim()}"`,
    metadata: { organizationId: input.organizationId ?? null },
    actorUserId: input.actorUserId,
  });
  await db.insert(auditLogs).values({
    actorUserId: input.actorUserId,
    action: "crm.contact.create",
    entityType: "crm_contact",
    entityId: id,
    metadata: { organizationId: input.organizationId ?? null },
  });
  return contact!;
}

export async function updateContact(
  input: {
    contactId: string;
    expectedVersion: number;
    fullName?: string | undefined;
    email?: string | undefined;
    phone?: string | undefined;
    jobTitle?: string | undefined;
    preferredChannel?: string | undefined;
    notes?: string | undefined;
    organizationId?: string | null | undefined;
    archived?: boolean | undefined;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  const patch: Partial<typeof crmContacts.$inferInsert> = { updatedAt: now };
  if (typeof input.fullName === "string") patch.fullName = input.fullName.trim();
  if (typeof input.email === "string") patch.email = input.email.trim();
  if (typeof input.phone === "string") patch.phone = input.phone.trim();
  if (typeof input.jobTitle === "string") patch.jobTitle = input.jobTitle.trim();
  if (typeof input.preferredChannel === "string")
    patch.preferredChannel = input.preferredChannel.trim();
  if (typeof input.notes === "string") patch.notes = input.notes.trim();
  if (input.organizationId !== undefined) patch.organizationId = input.organizationId;
  if (typeof input.archived === "boolean") patch.archivedAt = input.archived ? now : null;

  const [updated] = await db
    .update(crmContacts)
    .set({
      ...patch,
      version: sql`${crmContacts.version} + 1`,
    })
    .where(and(eq(crmContacts.id, input.contactId), eq(crmContacts.version, input.expectedVersion)))
    .returning();

  if (!updated) {
    throw new Error("Concurrent contact conflict or contact not found.");
  }

  await db.insert(auditLogs).values({
    actorUserId: input.actorUserId,
    action: input.archived ? "crm.contact.archive" : "crm.contact.update",
    entityType: "crm_contact",
    entityId: input.contactId,
    metadata: { version: updated.version },
  });
  return updated;
}

export async function listTasksPage(
  filters: {
    page?: number | undefined;
    pageSize?: number | undefined;
    filter?: "all" | "open" | "overdue" | "completed" | undefined;
    leadId?: string | undefined;
    opportunityId?: string | undefined;
  } = {},
  db: UnityDb = getDb(),
): Promise<PaginatedResult<CrmTaskDto>> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(filters.pageSize ?? 25)));
  const offset = (page - 1) * pageSize;

  const conditions: SQL[] = [];
  if (filters.filter === "open") {
    conditions.push(isNull(crmTasks.completedAt));
  } else if (filters.filter === "completed") {
    conditions.push(isNotNull(crmTasks.completedAt));
  } else if (filters.filter === "overdue") {
    conditions.push(
      and(isNull(crmTasks.completedAt), isNotNull(crmTasks.dueAt), sql`${crmTasks.dueAt} < now()`)!,
    );
  }
  if (filters.leadId) conditions.push(eq(crmTasks.leadId, filters.leadId));
  if (filters.opportunityId) conditions.push(eq(crmTasks.opportunityId, filters.opportunityId));

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const [[countRow], rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(crmTasks)
      .where(whereClause),
    db
      .select()
      .from(crmTasks)
      .where(whereClause)
      .orderBy(desc(crmTasks.createdAt))
      .limit(pageSize)
      .offset(offset),
  ]);

  const now = Date.now();
  const total = countRow?.total ?? 0;
  return {
    items: rows.map((t) => ({
      ...t,
      leadId: t.leadId ?? null,
      opportunityId: t.opportunityId ?? null,
      organizationId: t.organizationId ?? null,
      assignedUserId: t.assignedUserId ?? null,
      dueAt: t.dueAt?.toISOString() ?? null,
      completedAt: t.completedAt?.toISOString() ?? null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      isOverdue: !t.completedAt && !!t.dueAt && t.dueAt.getTime() < now,
    })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function createCrmTask(
  input: {
    title: string;
    taskType?: string | undefined;
    description?: string | undefined;
    leadId?: string | undefined;
    opportunityId?: string | undefined;
    organizationId?: string | undefined;
    assignedUserId?: string | undefined;
    dueAt?: string | undefined;
    priority?: string | undefined;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const id = newId("tsk");
  const due = input.dueAt ? new Date(input.dueAt) : null;
  const [task] = await db
    .insert(crmTasks)
    .values({
      id,
      title: input.title.trim(),
      taskType: input.taskType || "Follow-up",
      description: input.description ?? "",
      leadId: input.leadId || null,
      opportunityId: input.opportunityId || null,
      organizationId: input.organizationId || null,
      assignedUserId: input.assignedUserId ?? input.actorUserId,
      dueAt: due && !Number.isNaN(due.getTime()) ? due : null,
      priority: input.priority || "Medium",
    })
    .returning();

  if (input.leadId) {
    await db.insert(leadEvents).values({
      leadId: input.leadId,
      eventType: "task.created",
      note: `Follow-up scheduled: ${input.title}`,
    });
  }
  await db.insert(crmActivities).values({
    entityType: input.opportunityId ? "opportunity" : input.leadId ? "lead" : "organization",
    entityId: input.opportunityId || input.leadId || input.organizationId || id,
    activityType: input.taskType?.toLowerCase() === "call" ? "call" : "note",
    summary: `Scheduled ${input.taskType || "Follow-up"}: ${input.title.trim()}`,
    metadata: { taskId: id, dueAt: due && !Number.isNaN(due.getTime()) ? due.toISOString() : null },
    actorUserId: input.actorUserId,
  });
  await db.insert(auditLogs).values({
    actorUserId: input.actorUserId,
    action: "crm.task.create",
    entityType: "crm_task",
    entityId: id,
    metadata: { title: input.title },
  });
  return task!;
}

export async function toggleTaskComplete(
  input: { taskId: string; completed: boolean; actorUserId: string },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  const [updated] = await db
    .update(crmTasks)
    .set({ completedAt: input.completed ? now : null, updatedAt: now })
    .where(eq(crmTasks.id, input.taskId))
    .returning();
  if (!updated) throw new Error("Task not found");

  await db.insert(crmActivities).values({
    entityType: updated.opportunityId ? "opportunity" : updated.leadId ? "lead" : "organization",
    entityId: updated.opportunityId || updated.leadId || updated.organizationId || updated.id,
    activityType: "status_change",
    summary: input.completed
      ? `Completed follow-up: ${updated.title}`
      : `Reopened follow-up: ${updated.title}`,
    metadata: { taskId: updated.id },
    actorUserId: input.actorUserId,
  });

  await db.insert(auditLogs).values({
    actorUserId: input.actorUserId,
    action: input.completed ? "crm.task.complete" : "crm.task.reopen",
    entityType: "crm_task",
    entityId: input.taskId,
    metadata: {},
  });
  return updated;
}

/**
 * Unified activity timeline combining `crm_activities` + `lead_events` via SQL UNION ALL.
 */
export async function listActivitiesPage(
  filters: {
    page?: number | undefined;
    pageSize?: number | undefined;
    entityType?: string | undefined;
    entityId?: string | undefined;
    activityType?: string | undefined;
    query?: string | undefined;
  } = {},
  db: UnityDb = getDb(),
): Promise<PaginatedResult<CrmUnifiedActivityDto>> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(filters.pageSize ?? 25)));
  const offset = (page - 1) * pageSize;

  const whereParts: SQL[] = [];
  if (filters.entityType && filters.entityType !== "All") {
    whereParts.push(sql`u.entity_type = ${filters.entityType}`);
  }
  if (filters.entityId?.trim()) {
    whereParts.push(sql`u.entity_id = ${filters.entityId.trim()}`);
  }
  if (filters.activityType && filters.activityType !== "All") {
    whereParts.push(sql`u.activity_type = ${filters.activityType}`);
  }
  if (filters.query?.trim()) {
    const q = `%${filters.query.trim()}%`;
    whereParts.push(
      sql`(u.summary ILIKE ${q} OR u.entity_id ILIKE ${q} OR u.activity_type ILIKE ${q})`,
    );
  }

  const whereSql = whereParts.length > 0 ? sql`WHERE ${sql.join(whereParts, sql` AND `)}` : sql``;

  const unionCte = sql`
    WITH unified_timeline AS (
      SELECT
        a.id::text AS id,
        'crm_activities'::text AS source_table,
        a.entity_type::text AS entity_type,
        a.entity_id::text AS entity_id,
        a.activity_type::text AS activity_type,
        a.summary::text AS summary,
        a.metadata AS metadata,
        a.actor_user_id::text AS actor_user_id,
        u2.name::text AS actor_name,
        a.created_at AS created_at
      FROM crm_activities a
      LEFT JOIN admin_users u2 ON u2.id = a.actor_user_id
      UNION ALL
      SELECT
        le.id::text AS id,
        'lead_events'::text AS source_table,
        'lead'::text AS entity_type,
        le.lead_id::text AS entity_id,
        le.event_type::text AS activity_type,
        le.note::text AS summary,
        '{}'::jsonb AS metadata,
        NULL::text AS actor_user_id,
        NULL::text AS actor_name,
        le.created_at AS created_at
      FROM lead_events le
    )
  `;

  const [countRes, dataRes] = await Promise.all([
    db.execute(sql`
      ${unionCte}
      SELECT count(*)::int AS total
      FROM unified_timeline u
      ${whereSql}
    `),
    db.execute(sql`
      ${unionCte}
      SELECT u.*
      FROM unified_timeline u
      ${whereSql}
      ORDER BY u.created_at DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `),
  ]);

  const total = Number((countRes.rows[0] as { total?: number } | undefined)?.total ?? 0);
  const items: CrmUnifiedActivityDto[] = dataRes.rows.map((r) => {
    const row = r as {
      id: string;
      source_table: "crm_activities" | "lead_events";
      entity_type: string;
      entity_id: string;
      activity_type: string;
      summary: string;
      metadata: Record<string, unknown>;
      actor_user_id: string | null;
      actor_name: string | null;
      created_at: Date | string;
    };
    return {
      id: row.id,
      sourceTable: row.source_table,
      entityType: row.entity_type,
      entityId: row.entity_id,
      activityType: row.activity_type,
      summary: row.summary,
      metadata: sanitizeCrmMetadata(row.metadata),
      actorUserId: row.actor_user_id ?? null,
      actorName: row.actor_name ?? null,
      createdAt:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    };
  });

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function createCrmActivity(
  input: {
    entityType: string;
    entityId: string;
    activityType: string;
    summary: string;
    metadata?: CrmActivityMetadata | Record<string, unknown> | undefined;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const [created] = await db
    .insert(crmActivities)
    .values({
      entityType: input.entityType,
      entityId: input.entityId,
      activityType: input.activityType,
      summary: input.summary.trim(),
      metadata: input.metadata ?? {},
      actorUserId: input.actorUserId,
    })
    .returning();

  if (input.entityType === "lead") {
    const now = new Date();
    await db
      .update(leads)
      .set({ lastActivityAt: now, updatedAt: now })
      .where(eq(leads.id, input.entityId));
  }

  return {
    id: created!.id,
    entityType: created!.entityType,
    entityId: created!.entityId,
    activityType: created!.activityType,
    summary: created!.summary,
    metadata: sanitizeCrmMetadata(created!.metadata),
    actorUserId: created!.actorUserId ?? null,
    createdAt: created!.createdAt.toISOString(),
  };
}

export async function listClientsPage(
  filters: {
    page?: number | undefined;
    pageSize?: number | undefined;
    query?: string | undefined;
    status?: string | undefined;
    organizationId?: string | undefined;
  } = {},
  db: UnityDb = getDb(),
): Promise<PaginatedResult<CrmClientDto>> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(filters.pageSize ?? 25)));
  const offset = (page - 1) * pageSize;

  const conditions: SQL[] = [];
  if (filters.status && filters.status !== "All") {
    conditions.push(eq(clients.status, filters.status));
  }
  if (filters.organizationId) {
    conditions.push(eq(clients.organizationId, filters.organizationId));
  }
  if (filters.query?.trim()) {
    const q = `%${filters.query.trim()}%`;
    conditions.push(
      or(
        ilike(clients.companyName, q),
        ilike(clients.contactName, q),
        ilike(clients.email, q),
        ilike(clients.industry, q),
        ilike(clients.phone, q),
        ilike(clients.website, q),
      )!,
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [[countRow], rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(clients)
      .where(whereClause),
    db
      .select()
      .from(clients)
      .where(whereClause)
      .orderBy(desc(clients.updatedAt), asc(clients.companyName))
      .limit(pageSize)
      .offset(offset),
  ]);

  const clientIds = rows.map((r) => r.id);
  const [oppCounts, propCounts, ctrCounts] =
    clientIds.length > 0
      ? await Promise.all([
          db
            .select({
              clientId: crmOpportunities.clientId,
              count: sql<number>`count(*)::int`,
            })
            .from(crmOpportunities)
            .where(
              and(
                inArray(crmOpportunities.clientId, clientIds),
                isNull(crmOpportunities.archivedAt),
              ),
            )
            .groupBy(crmOpportunities.clientId),
          db
            .select({
              clientId: proposals.clientId,
              count: sql<number>`count(*)::int`,
            })
            .from(proposals)
            .where(inArray(proposals.clientId, clientIds))
            .groupBy(proposals.clientId),
          db
            .select({
              clientId: contracts.clientId,
              count: sql<number>`count(*)::int`,
            })
            .from(contracts)
            .where(inArray(contracts.clientId, clientIds))
            .groupBy(contracts.clientId),
        ])
      : [[], [], []];

  const oMap = new Map(
    oppCounts.filter((r) => Boolean(r.clientId)).map((r) => [r.clientId!, r.count]),
  );
  const pMap = new Map(
    propCounts.filter((r) => Boolean(r.clientId)).map((r) => [r.clientId!, r.count]),
  );
  const cMap = new Map(
    ctrCounts.filter((r) => Boolean(r.clientId)).map((r) => [r.clientId!, r.count]),
  );

  const total = countRow?.total ?? 0;
  return {
    items: rows.map((c) => ({
      id: c.id,
      companyName: c.companyName,
      contactName: c.contactName,
      email: c.email,
      phone: c.phone,
      website: c.website,
      industry: c.industry,
      country: c.country,
      address: c.address,
      status: c.status,
      linkedLeadId: c.linkedLeadId ?? null,
      organizationId: c.organizationId ?? null,
      notes: c.notes,
      version: c.version,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      opportunityCount: oMap.get(c.id) ?? 0,
      proposalCount: pMap.get(c.id) ?? 0,
      contractCount: cMap.get(c.id) ?? 0,
    })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function createClient(
  input: {
    companyName: string;
    contactName?: string | undefined;
    email: string;
    phone?: string | undefined;
    website?: string | undefined;
    industry?: string | undefined;
    country?: string | undefined;
    address?: string | undefined;
    status?: string | undefined;
    linkedLeadId?: string | null | undefined;
    organizationId?: string | null | undefined;
    notes?: string | undefined;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const id = newId("cli");
  const [created] = await db
    .insert(clients)
    .values({
      id,
      companyName: input.companyName.trim(),
      contactName: input.contactName?.trim() ?? "",
      email: input.email.trim().toLowerCase(),
      phone: input.phone?.trim() ?? "",
      website: input.website?.trim() ?? "",
      industry: input.industry?.trim() ?? "",
      country: input.country?.trim() || "United States",
      address: input.address?.trim() ?? "",
      status: input.status?.trim() || "Active",
      linkedLeadId: input.linkedLeadId ?? null,
      organizationId: input.organizationId ?? null,
      notes: input.notes?.trim() ?? "",
    })
    .returning();

  await db.insert(crmActivities).values({
    entityType: "client",
    entityId: id,
    activityType: "note",
    summary: `Created client "${input.companyName.trim()}"`,
    metadata: {},
    actorUserId: input.actorUserId,
  });

  await db.insert(auditLogs).values({
    actorUserId: input.actorUserId,
    action: "crm.client.create",
    entityType: "client",
    entityId: id,
    metadata: { companyName: input.companyName },
  });
  return created!;
}

export async function updateClient(
  input: {
    clientId: string;
    expectedVersion: number;
    companyName?: string | undefined;
    contactName?: string | undefined;
    email?: string | undefined;
    phone?: string | undefined;
    website?: string | undefined;
    industry?: string | undefined;
    country?: string | undefined;
    address?: string | undefined;
    status?: string | undefined;
    organizationId?: string | null | undefined;
    notes?: string | undefined;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(clients)
      .where(eq(clients.id, input.clientId))
      .limit(1);
    if (!existing) throw new Error("Client not found");

    const patch: Partial<typeof clients.$inferInsert> = { updatedAt: now };
    if (typeof input.companyName === "string") patch.companyName = input.companyName.trim();
    if (typeof input.contactName === "string") patch.contactName = input.contactName.trim();
    if (typeof input.email === "string") patch.email = input.email.trim().toLowerCase();
    if (typeof input.phone === "string") patch.phone = input.phone.trim();
    if (typeof input.website === "string") patch.website = input.website.trim();
    if (typeof input.industry === "string") patch.industry = input.industry.trim();
    if (typeof input.country === "string") patch.country = input.country.trim();
    if (typeof input.address === "string") patch.address = input.address.trim();
    if (typeof input.status === "string") patch.status = input.status.trim();
    if (input.organizationId !== undefined) patch.organizationId = input.organizationId;
    if (typeof input.notes === "string") patch.notes = input.notes.trim();

    const [updated] = await tx
      .update(clients)
      .set({
        ...patch,
        version: sql`${clients.version} + 1`,
      })
      .where(and(eq(clients.id, input.clientId), eq(clients.version, input.expectedVersion)))
      .returning();

    if (!updated) {
      throw new Error(
        `Concurrent client conflict: expected v${input.expectedVersion}, found v${existing.version}. Reload before saving.`,
      );
    }

    await tx.insert(crmActivities).values({
      entityType: "client",
      entityId: updated.id,
      activityType: "note",
      summary: `Updated client profile "${updated.companyName}"`,
      metadata: { version: updated.version },
      actorUserId: input.actorUserId,
    });

    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: "crm.client.update",
      entityType: "client",
      entityId: updated.id,
      metadata: { version: updated.version },
    });

    return updated;
  });
}

export async function getClientDetail(clientId: string, db: UnityDb = getDb()) {
  const [client] = await db.select().from(clients).where(eq(clients.id, clientId)).limit(1);
  if (!client) throw new Error("Client not found");

  const [linkedLeadRows, orgRows, oppRows, propRows, contractRows] = await Promise.all([
    client.linkedLeadId
      ? db.select().from(leads).where(eq(leads.id, client.linkedLeadId)).limit(1)
      : Promise.resolve([]),
    client.organizationId
      ? db
          .select()
          .from(crmOrganizations)
          .where(eq(crmOrganizations.id, client.organizationId))
          .limit(1)
      : Promise.resolve([]),
    db
      .select()
      .from(crmOpportunities)
      .where(and(eq(crmOpportunities.clientId, client.id), isNull(crmOpportunities.archivedAt)))
      .orderBy(desc(crmOpportunities.updatedAt)),
    db
      .select({
        id: proposals.id,
        referenceCode: proposals.referenceCode,
        title: proposals.title,
        status: proposals.status,
        currency: proposals.currency,
        totalCents: proposals.totalCents,
        currentVersion: proposals.currentVersion,
        updatedAt: proposals.updatedAt,
      })
      .from(proposals)
      .where(eq(proposals.clientId, client.id))
      .orderBy(desc(proposals.updatedAt)),
    db
      .select({
        id: contracts.id,
        title: contracts.title,
        category: contracts.category,
        status: contracts.status,
        currentVersion: contracts.currentVersion,
        updatedAt: contracts.updatedAt,
      })
      .from(contracts)
      .where(eq(contracts.clientId, client.id))
      .orderBy(desc(contracts.updatedAt)),
  ]);

  return {
    client: {
      id: client.id,
      companyName: client.companyName,
      contactName: client.contactName,
      email: client.email,
      phone: client.phone,
      website: client.website,
      industry: client.industry,
      country: client.country,
      address: client.address,
      status: client.status,
      linkedLeadId: client.linkedLeadId ?? null,
      organizationId: client.organizationId ?? null,
      notes: client.notes,
      version: client.version,
      createdAt: client.createdAt.toISOString(),
      updatedAt: client.updatedAt.toISOString(),
    },
    linkedLead: linkedLeadRows[0]
      ? {
          id: linkedLeadRows[0].id,
          name: linkedLeadRows[0].name,
          email: linkedLeadRows[0].email,
          source: linkedLeadRows[0].source,
          status: linkedLeadRows[0].status,
        }
      : null,
    organization: orgRows[0]
      ? {
          id: orgRows[0].id,
          legalName: orgRows[0].legalName,
          industry: orgRows[0].industry,
          website: orgRows[0].website,
        }
      : null,
    opportunities: oppRows.map((o) => ({
      id: o.id,
      title: o.title,
      stage: o.stage,
      valueCents: o.valueCents ?? null,
      currency: o.currency,
      probability: o.probability,
      expectedCloseDate: o.expectedCloseDate,
    })),
    proposals: propRows.map((p) => ({
      ...p,
      updatedAt: p.updatedAt.toISOString(),
    })),
    contracts: contractRows.map((c) => ({
      ...c,
      updatedAt: c.updatedAt.toISOString(),
    })),
  };
}

/**
 * Idempotent transactional conversion of a lead into an existing `clients` record.
 * Reuses `clients` so Proposals & Contracts link seamlessly.
 */
export async function convertLeadToClient(
  input: {
    leadId: string;
    organizationId?: string | null | undefined;
    industry?: string | undefined;
    phone?: string | undefined;
    website?: string | undefined;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    const [lead] = await tx
      .select()
      .from(leads)
      .where(eq(leads.id, input.leadId))
      .limit(1)
      .for("update");
    if (!lead) throw new Error("Lead not found");
    if (lead.convertedClientId) {
      const [existing] = await tx
        .select()
        .from(clients)
        .where(eq(clients.id, lead.convertedClientId))
        .limit(1);
      if (existing) return { client: existing, alreadyConverted: true };
    }
    const normalizedEmail = lead.email.trim().toLowerCase();
    // Separate leads with the same email must serialize before looking up a
    // reusable client; locking only the current lead does not cover that case.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${normalizedEmail})::bigint)`);
    const [byEmail] = await tx
      .select()
      .from(clients)
      .where(sql`lower(${clients.email}) = ${normalizedEmail}`)
      .limit(1);
    let client = byEmail;
    if (client && input.organizationId) {
      if (client.organizationId && client.organizationId !== input.organizationId)
        throw new Error("Existing client belongs to a different organization");
      if (!client.organizationId) {
        const [linked] = await tx
          .update(clients)
          .set({ organizationId: input.organizationId })
          .where(eq(clients.id, client.id))
          .returning();
        client = linked;
      }
    }
    if (!client) {
      const [created] = await tx
        .insert(clients)
        .values({
          id: newId("cli"),
          companyName: lead.company || lead.name,
          contactName: lead.name,
          email: normalizedEmail,
          phone: input.phone?.trim() || lead.phoneOrRole || "",
          website: input.website?.trim() || lead.website || "",
          industry: input.industry?.trim() || lead.serviceDivision || "",
          country: lead.country || "United States",
          address: "",
          linkedLeadId: lead.id,
          organizationId: input.organizationId ?? null,
        })
        .returning();
      client = created!;
    }
    const now = new Date();
    await tx
      .update(leads)
      .set({
        convertedClientId: client.id,
        status: "Won",
        lastActivityAt: now,
        updatedAt: now,
      })
      .where(eq(leads.id, lead.id));

    await tx
      .update(crmOpportunities)
      .set({ clientId: client.id, updatedAt: now })
      .where(and(eq(crmOpportunities.leadId, lead.id), isNull(crmOpportunities.clientId)));

    await tx.insert(leadEvents).values({
      leadId: lead.id,
      eventType: "client.converted",
      note: `Converted to client "${client.companyName}" (${client.id})`,
    });

    await tx.insert(crmActivities).values({
      entityType: "client",
      entityId: client.id,
      activityType: "status_change",
      summary: `Converted lead "${lead.name}" to client "${client.companyName}"`,
      metadata: { leadId: lead.id },
      actorUserId: input.actorUserId,
    });

    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: "crm.client.convert",
      entityType: "client",
      entityId: client.id,
      metadata: { leadId: lead.id },
    });
    return { client, alreadyConverted: false };
  });
}

/**
 * SQL-aggregated CRM reports.
 * Strictly separates Forecasted/Weighted Pipeline (open deals) from Closed Won (recognized revenue).
 */
export async function getCrmReports(
  filters: {
    dateFrom?: string | undefined;
    dateTo?: string | undefined;
    currency?: string | undefined;
    serviceDivision?: string | undefined;
    ownerUserId?: string | undefined;
    scopedUserId?: string | undefined;
  } = {},
  db: UnityDb = getDb(),
): Promise<CrmReportsData> {
  const oppParts: SQL[] = [sql`o.archived_at IS NULL`];
  const leadParts: SQL[] = [sql`l.archived_at IS NULL`];

  const effectiveOwner =
    filters.scopedUserId || (filters.ownerUserId !== "All" ? filters.ownerUserId : undefined);
  if (effectiveOwner) {
    oppParts.push(sql`o.owner_user_id = ${effectiveOwner}`);
    leadParts.push(sql`l.assigned_user_id = ${effectiveOwner}`);
  }
  if (filters.currency && filters.currency !== "All") {
    oppParts.push(sql`o.currency = ${filters.currency}`);
  }
  if (filters.serviceDivision && filters.serviceDivision !== "All") {
    oppParts.push(sql`o.service_division = ${filters.serviceDivision}`);
    leadParts.push(sql`l.service_division = ${filters.serviceDivision}`);
  }
  if (filters.dateFrom?.trim()) {
    const d = new Date(filters.dateFrom);
    if (!Number.isNaN(d.getTime())) {
      oppParts.push(sql`o.created_at >= ${d}`);
      leadParts.push(sql`l.created_at >= ${d}`);
    }
  }
  if (filters.dateTo?.trim()) {
    const d = new Date(filters.dateTo);
    if (!Number.isNaN(d.getTime())) {
      d.setUTCHours(23, 59, 59, 999);
      oppParts.push(sql`o.created_at <= ${d}`);
      leadParts.push(sql`l.created_at <= ${d}`);
    }
  }

  const oppWhere = sql.join(oppParts, sql` AND `);
  const leadWhere = sql.join(leadParts, sql` AND `);

  const [currencySplitRes, stageRes, sourceRes, ownerRes, divisionRes, oppMonthRes, leadMonthRes] =
    await Promise.all([
      db.execute(sql`
        SELECT
          o.currency AS currency,
          COUNT(*) FILTER (WHERE o.stage NOT IN ('Closed Won', 'Closed Lost'))::int AS open_count,
          COALESCE(SUM(o.value_cents) FILTER (WHERE o.stage NOT IN ('Closed Won', 'Closed Lost')), 0)::text AS open_raw_cents,
          COALESCE(SUM(ROUND(COALESCE(o.value_cents, 0) * o.probability / 100.0)) FILTER (WHERE o.stage NOT IN ('Closed Won', 'Closed Lost')), 0)::text AS open_weighted_cents,
          COUNT(*) FILTER (WHERE o.stage = 'Closed Won')::int AS won_count,
          COALESCE(SUM(o.value_cents) FILTER (WHERE o.stage = 'Closed Won'), 0)::text AS won_cents,
          COUNT(*) FILTER (WHERE o.stage = 'Closed Lost')::int AS lost_count,
          COALESCE(SUM(o.value_cents) FILTER (WHERE o.stage = 'Closed Lost'), 0)::text AS lost_cents
        FROM crm_opportunities o
        WHERE ${oppWhere}
        GROUP BY o.currency
      `),
      db.execute(sql`
        SELECT
          o.stage AS stage,
          COUNT(*)::int AS deal_count,
          COALESCE(SUM(o.value_cents), 0)::text AS raw_cents,
          COALESCE(SUM(ROUND(COALESCE(o.value_cents, 0) * o.probability / 100.0)), 0)::text AS weighted_cents
        FROM crm_opportunities o
        WHERE ${oppWhere}
        GROUP BY o.stage
      `),
      db.execute(sql`
        SELECT
          COALESCE(NULLIF(l.source, ''), 'Unknown') AS source,
          COUNT(*)::int AS lead_count,
          COUNT(*) FILTER (WHERE l.status = 'Qualified')::int AS qualified_count,
          COUNT(*) FILTER (WHERE l.status = 'Won')::int AS won_count
        FROM leads l
        WHERE ${leadWhere}
        GROUP BY COALESCE(NULLIF(l.source, ''), 'Unknown')
        ORDER BY lead_count DESC
      `),
      db.execute(sql`
        SELECT
          o.owner_user_id AS owner_user_id,
          COALESCE(u.name, 'Unassigned') AS owner_name,
          COUNT(*)::int AS opp_count,
          COUNT(*) FILTER (WHERE o.stage = 'Closed Won')::int AS won_count,
          COALESCE(SUM(o.value_cents) FILTER (WHERE o.stage NOT IN ('Closed Won', 'Closed Lost')), 0)::text AS pipeline_cents,
          COALESCE(SUM(ROUND(COALESCE(o.value_cents, 0) * o.probability / 100.0)) FILTER (WHERE o.stage NOT IN ('Closed Won', 'Closed Lost')), 0)::text AS weighted_forecast_cents,
          COALESCE(SUM(o.value_cents) FILTER (WHERE o.stage = 'Closed Won'), 0)::text AS closed_won_cents
        FROM crm_opportunities o
        LEFT JOIN admin_users u ON u.id = o.owner_user_id
        WHERE ${oppWhere}
        GROUP BY o.owner_user_id, COALESCE(u.name, 'Unassigned')
        ORDER BY opp_count DESC
      `),
      db.execute(sql`
        SELECT
          COALESCE(NULLIF(o.service_division, ''), 'General') AS division,
          COUNT(*)::int AS deal_count,
          COALESCE(SUM(o.value_cents) FILTER (WHERE o.stage NOT IN ('Closed Won', 'Closed Lost')), 0)::text AS pipeline_cents,
          COALESCE(SUM(o.value_cents) FILTER (WHERE o.stage = 'Closed Won'), 0)::text AS closed_won_cents
        FROM crm_opportunities o
        WHERE ${oppWhere}
        GROUP BY COALESCE(NULLIF(o.service_division, ''), 'General')
        ORDER BY deal_count DESC
      `),
      db.execute(sql`
        SELECT
          to_char(date_trunc('month', o.created_at), 'YYYY-MM') AS month,
          COUNT(*)::int AS opps_created,
          COUNT(*) FILTER (WHERE o.stage = 'Closed Won')::int AS closed_won_count,
          COALESCE(SUM(o.value_cents) FILTER (WHERE o.stage = 'Closed Won'), 0)::text AS closed_won_cents,
          COALESCE(SUM(ROUND(COALESCE(o.value_cents, 0) * o.probability / 100.0)) FILTER (WHERE o.stage NOT IN ('Closed Won', 'Closed Lost')), 0)::text AS forecasted_open_cents
        FROM crm_opportunities o
        WHERE ${oppWhere}
        GROUP BY to_char(date_trunc('month', o.created_at), 'YYYY-MM')
        ORDER BY month DESC
        LIMIT 12
      `),
      db.execute(sql`
        SELECT
          to_char(date_trunc('month', l.created_at), 'YYYY-MM') AS month,
          COUNT(*)::int AS leads_created
        FROM leads l
        WHERE ${leadWhere}
        GROUP BY to_char(date_trunc('month', l.created_at), 'YYYY-MM')
        ORDER BY month DESC
        LIMIT 12
      `),
    ]);

  const forecastedPipelineByCurrency: CrmReportsData["forecastedPipelineByCurrency"] = {};
  const closedWonByCurrency: CrmReportsData["closedWonByCurrency"] = {};
  const closedLostByCurrency: CrmReportsData["closedLostByCurrency"] = {};

  for (const r of currencySplitRes.rows) {
    const row = r as {
      currency: string;
      open_count: number;
      open_raw_cents: string;
      open_weighted_cents: string;
      won_count: number;
      won_cents: string;
      lost_count: number;
      lost_cents: string;
    };
    const cur = row.currency || "USD";
    if (Number(row.open_count) > 0 || Number(row.open_raw_cents) > 0) {
      forecastedPipelineByCurrency[cur] = {
        rawPipelineCents: Number(row.open_raw_cents ?? 0),
        weightedForecastCents: Number(row.open_weighted_cents ?? 0),
        dealCount: Number(row.open_count ?? 0),
      };
    }
    if (Number(row.won_count) > 0 || Number(row.won_cents) > 0) {
      closedWonByCurrency[cur] = {
        recognizedRevenueCents: Number(row.won_cents ?? 0),
        dealCount: Number(row.won_count ?? 0),
      };
    }
    if (Number(row.lost_count) > 0 || Number(row.lost_cents) > 0) {
      closedLostByCurrency[cur] = {
        lostValueCents: Number(row.lost_cents ?? 0),
        dealCount: Number(row.lost_count ?? 0),
      };
    }
  }

  const stageRowMap = new Map(
    stageRes.rows.map((r) => {
      const row = r as {
        stage: string;
        deal_count: number;
        raw_cents: string;
        weighted_cents: string;
      };
      return [row.stage, row];
    }),
  );

  const byStage: CrmReportsData["byStage"] = CRM_PIPELINE_STAGES.map((stage) => {
    const found = stageRowMap.get(stage);
    return {
      stage,
      dealCount: Number(found?.deal_count ?? 0),
      rawValueCents: Number(found?.raw_cents ?? 0),
      weightedValueCents: Number(found?.weighted_cents ?? 0),
    };
  });

  const bySource: CrmReportsData["bySource"] = sourceRes.rows.map((r) => {
    const row = r as {
      source: string;
      lead_count: number;
      qualified_count: number;
      won_count: number;
    };
    return {
      source: row.source,
      leadCount: Number(row.lead_count ?? 0),
      qualifiedCount: Number(row.qualified_count ?? 0),
      wonCount: Number(row.won_count ?? 0),
    };
  });

  const byOwner: CrmReportsData["byOwner"] = ownerRes.rows.map((r) => {
    const row = r as {
      owner_user_id: string | null;
      owner_name: string;
      opp_count: number;
      won_count: number;
      pipeline_cents: string;
      weighted_forecast_cents: string;
      closed_won_cents: string;
    };
    return {
      ownerUserId: row.owner_user_id ?? null,
      ownerName: row.owner_name,
      oppCount: Number(row.opp_count ?? 0),
      wonCount: Number(row.won_count ?? 0),
      pipelineCents: Number(row.pipeline_cents ?? 0),
      weightedForecastCents: Number(row.weighted_forecast_cents ?? 0),
      closedWonCents: Number(row.closed_won_cents ?? 0),
    };
  });

  const byDivision: CrmReportsData["byDivision"] = divisionRes.rows.map((r) => {
    const row = r as {
      division: string;
      deal_count: number;
      pipeline_cents: string;
      closed_won_cents: string;
    };
    return {
      division: row.division,
      dealCount: Number(row.deal_count ?? 0),
      pipelineCents: Number(row.pipeline_cents ?? 0),
      closedWonCents: Number(row.closed_won_cents ?? 0),
    };
  });

  const monthMap = new Map<
    string,
    {
      month: string;
      leadsCreated: number;
      oppsCreated: number;
      closedWonCount: number;
      closedWonCents: number;
      forecastedOpenCents: number;
    }
  >();

  for (const r of leadMonthRes.rows) {
    const row = r as { month: string; leads_created: number };
    monthMap.set(row.month, {
      month: row.month,
      leadsCreated: Number(row.leads_created ?? 0),
      oppsCreated: 0,
      closedWonCount: 0,
      closedWonCents: 0,
      forecastedOpenCents: 0,
    });
  }
  for (const r of oppMonthRes.rows) {
    const row = r as {
      month: string;
      opps_created: number;
      closed_won_count: number;
      closed_won_cents: string;
      forecasted_open_cents: string;
    };
    const existing = monthMap.get(row.month) ?? {
      month: row.month,
      leadsCreated: 0,
      oppsCreated: 0,
      closedWonCount: 0,
      closedWonCents: 0,
      forecastedOpenCents: 0,
    };
    existing.oppsCreated = Number(row.opps_created ?? 0);
    existing.closedWonCount = Number(row.closed_won_count ?? 0);
    existing.closedWonCents = Number(row.closed_won_cents ?? 0);
    existing.forecastedOpenCents = Number(row.forecasted_open_cents ?? 0);
    monthMap.set(row.month, existing);
  }

  const byMonth = Array.from(monthMap.values()).sort((a, b) => b.month.localeCompare(a.month));

  return {
    forecastedPipelineByCurrency,
    closedWonByCurrency,
    closedLostByCurrency,
    byStage,
    bySource,
    byOwner,
    byDivision,
    byMonth,
  };
}

export async function getCrmSettings(db: UnityDb = getDb()): Promise<CrmSettingsConfig> {
  const [row] = await db
    .select({ navItems: siteSettings.navItems })
    .from(siteSettings)
    .where(eq(siteSettings.id, CRM_SETTINGS_ID))
    .limit(1);

  if (!row || !Array.isArray(row.navItems) || row.navItems.length === 0) {
    return DEFAULT_CRM_SETTINGS;
  }

  const stored = row.navItems[0] as unknown as Partial<CrmSettingsConfig> | undefined;
  if (!stored || typeof stored !== "object") return DEFAULT_CRM_SETTINGS;

  return {
    divisions:
      Array.isArray(stored.divisions) && stored.divisions.length > 0
        ? stored.divisions
        : DEFAULT_CRM_SETTINGS.divisions,
    stageProbabilities: {
      ...DEFAULT_CRM_SETTINGS.stageProbabilities,
      ...(stored.stageProbabilities ?? {}),
    },
    defaultCurrency: stored.defaultCurrency || DEFAULT_CRM_SETTINGS.defaultCurrency,
    supportedCurrencies:
      Array.isArray(stored.supportedCurrencies) && stored.supportedCurrencies.length > 0
        ? stored.supportedCurrencies
        : DEFAULT_CRM_SETTINGS.supportedCurrencies,
    slaLeadResponseHours:
      typeof stored.slaLeadResponseHours === "number"
        ? stored.slaLeadResponseHours
        : DEFAULT_CRM_SETTINGS.slaLeadResponseHours,
    slaTaskOverdueGraceHours:
      typeof stored.slaTaskOverdueGraceHours === "number"
        ? stored.slaTaskOverdueGraceHours
        : DEFAULT_CRM_SETTINGS.slaTaskOverdueGraceHours,
    autoAssignEnabled: Boolean(stored.autoAssignEnabled),
    defaultOwnerUserId: stored.defaultOwnerUserId ?? null,
  };
}

export async function saveCrmSettings(
  config: CrmSettingsConfig,
  actorUserId: string,
  db: UnityDb = getDb(),
): Promise<CrmSettingsConfig> {
  const now = new Date();
  const payload = [config] as unknown as { label: string; to: string }[];

  await db.transaction(async (tx) => {
    await tx
      .insert(siteSettings)
      .values({
        id: CRM_SETTINGS_ID,
        navItems: payload,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: siteSettings.id,
        set: {
          navItems: payload,
          updatedAt: now,
        },
      });

    await tx.insert(auditLogs).values({
      actorUserId,
      action: "crm.settings.save",
      entityType: "site_settings",
      entityId: CRM_SETTINGS_ID,
      metadata: {
        divisionsCount: config.divisions.length,
        defaultCurrency: config.defaultCurrency,
        slaLeadResponseHours: config.slaLeadResponseHours,
      },
    });
  });

  return config;
}

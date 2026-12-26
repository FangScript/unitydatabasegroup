import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { hasPermission, type Permission } from "./rbac";
import {
  CRM_ACTIVITY_TYPES,
  CRM_CURRENCIES,
  CRM_ENTITY_TYPES,
  CRM_LEAD_PRIORITIES,
  CRM_LEAD_STATUSES,
  CRM_PIPELINE_STAGES,
  sanitizeCsvCell,
  type CrmPermissions,
  type CrmReportsData,
  type CrmSettingsConfig,
} from "./crm-types";

const moneyCentsSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

const leadFiltersSchema = z.object({
  page: z.number().int().min(1).max(10000).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
  query: z.string().max(200).optional(),
  status: z.string().max(64).optional(),
  source: z.string().max(64).optional(),
  priority: z.string().max(32).optional(),
  assignedUserId: z.string().max(128).optional(),
  serviceDivision: z.string().max(128).optional(),
  tag: z.string().max(64).optional(),
  dateFrom: z.string().max(32).optional(),
  dateTo: z.string().max(32).optional(),
  includeArchived: z.boolean().optional(),
});

const opportunityFiltersSchema = z.object({
  page: z.number().int().min(1).max(10000).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
  query: z.string().max(200).optional(),
  stage: z.string().max(64).optional(),
  ownerUserId: z.string().max(128).optional(),
  serviceDivision: z.string().max(128).optional(),
  leadId: z.string().max(128).optional(),
  clientId: z.string().max(128).optional(),
  organizationId: z.string().max(128).optional(),
  overdueOnly: z.boolean().optional(),
  includeArchived: z.boolean().optional(),
});

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

async function requireCrmSession(permission: Permission) {
  const token = readCookie(getRequestHeader("cookie"), "unity_admin_session");
  if (!token) throw new Error("Unauthorized");
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(token);
  if (!session) throw new Error("Unauthorized");
  if (!hasPermission(session.role, permission)) {
    throw new Error(`Forbidden: requires ${permission}`);
  }
  return session;
}

function buildPermissions(role: string): CrmPermissions {
  return {
    canWrite: hasPermission(role, "leads:write"),
    canAssign: hasPermission(role, "crm:assign"),
    canManageOpportunities: hasPermission(role, "crm:opportunities"),
    canViewValues: hasPermission(role, "crm:view_values"),
    canConvertClient: hasPermission(role, "crm:convert_client"),
    canExport: hasPermission(role, "leads:export"),
    canManageSettings: hasPermission(role, "crm:settings"),
    canViewProposals: hasPermission(role, "proposals:read"),
    canWriteProposals: hasPermission(role, "proposals:write"),
  };
}

function maskReportsMonetaryValues(reports: CrmReportsData): CrmReportsData {
  return {
    forecastedPipelineByCurrency: {},
    closedWonByCurrency: {},
    closedLostByCurrency: {},
    byStage: reports.byStage.map((s) => ({
      ...s,
      rawValueCents: null,
      weightedValueCents: null,
    })),
    bySource: reports.bySource,
    byOwner: reports.byOwner.map((o) => ({
      ...o,
      pipelineCents: null,
      weightedForecastCents: null,
      closedWonCents: null,
    })),
    byDivision: reports.byDivision.map((d) => ({
      ...d,
      pipelineCents: null,
      closedWonCents: null,
    })),
    byMonth: reports.byMonth.map((m) => ({
      ...m,
      closedWonCents: null,
      forecastedOpenCents: null,
    })),
  };
}

export const getCrmOverviewFn = createServerFn({ method: "GET" }).handler(async () => {
  const session = await requireCrmSession("leads:read");
  const { getCrmOverview } = await import("../db/repositories/crm.repository");
  const canViewValues = hasPermission(session.role, "crm:view_values");
  const canReadAll = hasPermission(session.role, "crm:read_all");

  const data = await getCrmOverview(canReadAll ? {} : { scopedUserId: session.userId });

  return {
    ok: true,
    permissions: buildPermissions(session.role),
    metrics: canViewValues
      ? data.metrics
      : { ...data.metrics, pipelineByCurrency: {}, wonByCurrency: {} },
    leads: canViewValues
      ? data.leads
      : data.leads.map((l) => ({ ...l, estimatedBudgetCents: null })),
    opportunities: canViewValues
      ? data.opportunities
      : data.opportunities.map((o) => ({ ...o, valueCents: null })),
    tasks: data.tasks,
    organizations: data.organizations,
    contacts: data.contacts,
    clients: data.clients,
    recentActivities: data.recentActivities,
    assignees: data.assignees,
  };
});

export const listLeadsPageFn = createServerFn({ method: "GET" })
  .validator((data?: z.infer<typeof leadFiltersSchema>) => leadFiltersSchema.parse(data ?? {}))
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:read");
    const { listLeadsPage } = await import("../db/repositories/leads.repository");
    const canViewValues = hasPermission(session.role, "crm:view_values");
    const canReadAll = hasPermission(session.role, "crm:read_all");

    const res = await listLeadsPage({
      ...data,
      ...(canReadAll ? {} : { scopedUserId: session.userId }),
    });

    return {
      ok: true,
      ...res,
      items: canViewValues
        ? res.items
        : res.items.map((l) => ({ ...l, estimatedBudgetCents: null })),
    };
  });

export const createLeadFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        name: z.string().trim().min(1, "Lead name is required").max(200),
        email: z.string().trim().email("Valid email is required").max(200),
        company: z.string().max(200).optional(),
        phoneOrRole: z.string().max(120).optional(),
        serviceInterest: z.string().max(200).optional(),
        serviceDivision: z.string().max(120).optional(),
        source: z.string().max(80).optional(),
        status: z.enum(CRM_LEAD_STATUSES).optional(),
        priority: z.enum(CRM_LEAD_PRIORITIES).optional(),
        assignedUserId: z.string().max(128).nullable().optional(),
        jobTitle: z.string().max(120).optional(),
        country: z.string().max(80).optional(),
        website: z.string().max(255).optional(),
        estimatedBudgetCents: moneyCentsSchema.nullable().optional(),
        currency: z.enum(CRM_CURRENCIES).optional(),
        tags: z.array(z.string().max(48)).max(20).optional(),
        nextFollowUpAt: z.string().max(64).nullable().optional(),
        message: z.string().max(5000).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:write");
    if (data.assignedUserId && !hasPermission(session.role, "crm:assign")) {
      throw new Error("Forbidden: requires crm:assign");
    }
    const { createCrmLead } = await import("../db/repositories/leads.repository");
    const lead = await createCrmLead({
      ...data,
      actorUserId: session.userId,
      actorEmail: session.email,
    });
    const canViewValues = hasPermission(session.role, "crm:view_values");
    return {
      ok: true,
      lead: canViewValues ? lead : { ...lead, estimatedBudgetCents: null },
    };
  });

export const updateLeadFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        leadId: z.string().trim().min(1),
        expectedVersion: z.number().int().min(1).optional(),
        name: z.string().trim().min(1).max(200).optional(),
        company: z.string().max(200).optional(),
        email: z.string().trim().email().max(200).optional(),
        phoneOrRole: z.string().max(120).optional(),
        serviceInterest: z.string().max(200).optional(),
        serviceDivision: z.string().max(120).optional(),
        status: z.enum(CRM_LEAD_STATUSES).optional(),
        priority: z.enum(CRM_LEAD_PRIORITIES).optional(),
        assignedUserId: z.string().max(128).nullable().optional(),
        jobTitle: z.string().max(120).optional(),
        country: z.string().max(80).optional(),
        website: z.string().max(255).optional(),
        estimatedBudgetCents: moneyCentsSchema.nullable().optional(),
        currency: z.enum(CRM_CURRENCIES).optional(),
        tags: z.array(z.string().max(48)).max(20).optional(),
        nextFollowUpAt: z.string().max(64).nullable().optional(),
        message: z.string().max(5000).optional(),
        archived: z.boolean().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:write");
    if (data.assignedUserId !== undefined && !hasPermission(session.role, "crm:assign")) {
      throw new Error("Forbidden: requires crm:assign");
    }
    const { updateCrmLead } = await import("../db/repositories/leads.repository");
    const lead = await updateCrmLead({
      ...data,
      actorUserId: session.userId,
      actorEmail: session.email,
    });
    const canViewValues = hasPermission(session.role, "crm:view_values");
    return {
      ok: true,
      lead: canViewValues ? lead : { ...lead, estimatedBudgetCents: null },
    };
  });

export const bulkUpdateLeadsFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        leadIds: z.array(z.string().trim().min(1)).min(1).max(200),
        action: z.enum(["status", "assign", "archive", "unarchive", "add_tag"]),
        status: z.enum(CRM_LEAD_STATUSES).optional(),
        assignedUserId: z.string().max(128).nullable().optional(),
        tag: z.string().trim().min(1).max(48).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:write");
    if (data.action === "assign" && !hasPermission(session.role, "crm:assign")) {
      throw new Error("Forbidden: requires crm:assign");
    }
    const { bulkUpdateLeads } = await import("../db/repositories/leads.repository");
    const res = await bulkUpdateLeads({
      ...data,
      actorUserId: session.userId,
      actorEmail: session.email,
    });
    return { ok: true, ...res };
  });

export const addCrmLeadNoteFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        leadId: z.string().trim().min(1),
        note: z.string().trim().min(1, "Note cannot be empty").max(4000),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:write");
    const { addLeadNote } = await import("../db/repositories/leads.repository");
    const events = await addLeadNote(data.leadId, data.note, session.userId);
    return { ok: true, events };
  });

export const findDuplicateLeadsFn = createServerFn({ method: "GET" })
  .validator((data?: { leadId?: string; limit?: number }) =>
    z
      .object({
        leadId: z.string().max(128).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      })
      .parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:read");
    const { findDuplicateLeads } = await import("../db/repositories/leads.repository");
    const canReadAll = hasPermission(session.role, "crm:read_all");
    const canViewValues = hasPermission(session.role, "crm:view_values");

    const groups = await findDuplicateLeads({
      ...data,
      ...(canReadAll ? {} : { scopedUserId: session.userId }),
    });

    return {
      ok: true,
      groups: canViewValues
        ? groups
        : groups.map((g) => ({
            ...g,
            lead: { ...g.lead, estimatedBudgetCents: null },
            candidates: g.candidates.map((c) => ({ ...c, estimatedBudgetCents: null })),
          })),
    };
  });

export const mergeDuplicateLeadsFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        sourceLeadId: z.string().trim().min(1),
        targetLeadId: z.string().trim().min(1),
      })
      .refine((v) => v.sourceLeadId !== v.targetLeadId, {
        message: "Source and target leads must be different.",
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:write");
    const { mergeDuplicateLeads } = await import("../db/repositories/leads.repository");
    const result = await mergeDuplicateLeads({
      sourceLeadId: data.sourceLeadId,
      targetLeadId: data.targetLeadId,
      actorUserId: session.userId,
    });
    return { ok: true, ...result };
  });

export const exportFilteredLeadsCsvFn = createServerFn({ method: "GET" })
  .validator((data?: z.infer<typeof leadFiltersSchema>) => leadFiltersSchema.parse(data ?? {}))
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:export");
    const canReadAll = hasPermission(session.role, "crm:read_all");
    const canViewValues = hasPermission(session.role, "crm:view_values");

    const [{ listLeadsForExport }, { getDb }, { auditLogs }] = await Promise.all([
      import("../db/repositories/leads.repository"),
      import("../db/client.server"),
      import("../db/schema"),
    ]);

    const rows = await listLeadsForExport({
      ...data,
      ...(canReadAll ? {} : { scopedUserId: session.userId }),
    });

    await getDb()
      .insert(auditLogs)
      .values({
        actorUserId: session.userId,
        action: "leads.export",
        entityType: "leads",
        entityId: "csv",
        metadata: { rowCount: rows.length, filtered: true },
      });

    const header =
      "id,name,email,company,service_interest,service_division,status,priority,owner,source,budget_cents,currency,tags,date,message";
    const lines = [
      header,
      ...rows.map((r) =>
        [
          r.id,
          r.name,
          r.email,
          r.company,
          r.serviceInterest,
          r.serviceDivision,
          r.status,
          r.priority,
          r.assignedUserName ?? "",
          r.source,
          canViewValues ? (r.estimatedBudgetCents ?? "") : "",
          r.currency,
          r.tags.join("|"),
          r.displayDate || r.createdAt.slice(0, 10),
          r.message,
        ]
          .map(sanitizeCsvCell)
          .join(","),
      ),
    ];

    return { ok: true, csv: lines.join("\n"), rowCount: rows.length };
  });

export const listOpportunitiesPageFn = createServerFn({ method: "GET" })
  .validator((data?: z.infer<typeof opportunityFiltersSchema>) =>
    opportunityFiltersSchema.parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:read");
    const { listOpportunitiesPage } = await import("../db/repositories/crm.repository");
    const canViewValues = hasPermission(session.role, "crm:view_values");
    const canReadAll = hasPermission(session.role, "crm:read_all");

    const res = await listOpportunitiesPage({
      ...data,
      ...(canReadAll ? {} : { scopedUserId: session.userId }),
    });

    return {
      ok: true,
      ...res,
      items: canViewValues ? res.items : res.items.map((o) => ({ ...o, valueCents: null })),
    };
  });

export const listPipelineOpportunitiesFn = createServerFn({ method: "GET" })
  .validator((data?: { query?: string; ownerUserId?: string; serviceDivision?: string }) =>
    z
      .object({
        query: z.string().max(200).optional(),
        ownerUserId: z.string().max(128).optional(),
        serviceDivision: z.string().max(128).optional(),
      })
      .parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:read");
    const { listPipelineOpportunities } = await import("../db/repositories/crm.repository");
    const canViewValues = hasPermission(session.role, "crm:view_values");
    const canReadAll = hasPermission(session.role, "crm:read_all");

    const items = await listPipelineOpportunities({
      ...data,
      ...(canReadAll ? {} : { scopedUserId: session.userId }),
    });

    return {
      ok: true,
      items: canViewValues ? items : items.map((o) => ({ ...o, valueCents: null })),
    };
  });

export const exportOpportunitiesCsvFn = createServerFn({ method: "GET" })
  .validator((data?: z.infer<typeof opportunityFiltersSchema>) =>
    opportunityFiltersSchema.parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:export");
    const canReadAll = hasPermission(session.role, "crm:read_all");
    const canViewValues = hasPermission(session.role, "crm:view_values");

    const [{ listOpportunitiesForExport }, { getDb }, { auditLogs }] = await Promise.all([
      import("../db/repositories/crm.repository"),
      import("../db/client.server"),
      import("../db/schema"),
    ]);

    const rows = await listOpportunitiesForExport({
      ...data,
      ...(canReadAll ? {} : { scopedUserId: session.userId }),
    });

    await getDb()
      .insert(auditLogs)
      .values({
        actorUserId: session.userId,
        action: "crm.opportunities.export",
        entityType: "crm_opportunity",
        entityId: "csv",
        metadata: { rowCount: rows.length },
      });

    const header =
      "id,title,stage,service_division,value_cents,currency,probability,expected_close_date,owner,organization,lead,lost_reason,updated_at";
    const lines = [
      header,
      ...rows.map((r) =>
        [
          r.id,
          r.title,
          r.stage,
          r.serviceDivision,
          canViewValues ? (r.valueCents ?? "") : "",
          r.currency,
          r.probability,
          r.expectedCloseDate,
          r.ownerName ?? "",
          r.organizationName ?? "",
          r.leadName ?? "",
          r.lostReason,
          r.updatedAt,
        ]
          .map(sanitizeCsvCell)
          .join(","),
      ),
    ];

    return { ok: true, csv: lines.join("\n"), rowCount: rows.length };
  });

export const createOpportunityFromLeadFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      leadId: string;
      title: string;
      valueCents?: number;
      currency?: string;
      serviceDivision?: string;
      organizationId?: string | null;
      contactId?: string | null;
      expectedCloseDate?: string;
      probability?: number;
    }) =>
      z
        .object({
          leadId: z.string().trim().min(1),
          title: z.string().trim().min(1).max(240),
          valueCents: moneyCentsSchema.optional(),
          currency: z.enum(CRM_CURRENCIES).optional(),
          serviceDivision: z.string().max(120).optional(),
          organizationId: z.string().max(128).nullable().optional(),
          contactId: z.string().max(128).nullable().optional(),
          expectedCloseDate: z.string().max(32).optional(),
          probability: z.number().int().min(0).max(100).optional(),
        })
        .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("crm:opportunities");
    const { createOpportunityFromLead } = await import("../db/repositories/crm.repository");
    const opportunity = await createOpportunityFromLead({
      leadId: data.leadId,
      title: data.title,
      ...(typeof data.valueCents === "number" ? { valueCents: data.valueCents } : {}),
      ...(data.currency ? { currency: data.currency } : {}),
      ...(data.serviceDivision ? { serviceDivision: data.serviceDivision } : {}),
      ...(data.organizationId !== undefined ? { organizationId: data.organizationId } : {}),
      ...(data.contactId !== undefined ? { contactId: data.contactId } : {}),
      ...(data.expectedCloseDate ? { expectedCloseDate: data.expectedCloseDate } : {}),
      ...(typeof data.probability === "number" ? { probability: data.probability } : {}),
      ownerUserId: session.userId,
      actorUserId: session.userId,
    });
    const canViewValues = hasPermission(session.role, "crm:view_values");
    return {
      ok: true,
      opportunity: canViewValues ? opportunity : { ...opportunity, valueCents: null },
    };
  });

export const transitionOpportunityStageFn = createServerFn({ method: "POST" })
  .validator(
    (data: { opportunityId: string; toStage: string; expectedVersion: number; reason?: string }) =>
      z
        .object({
          opportunityId: z.string().trim().min(1),
          toStage: z.enum(CRM_PIPELINE_STAGES),
          expectedVersion: z.number().int().min(1),
          reason: z.string().max(1000).optional(),
        })
        .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("crm:opportunities");
    const { transitionOpportunityStage } = await import("../db/repositories/crm.repository");
    const opportunity = await transitionOpportunityStage({
      opportunityId: data.opportunityId,
      toStage: data.toStage,
      expectedVersion: data.expectedVersion,
      actorUserId: session.userId,
      ...(data.reason ? { reason: data.reason } : {}),
    });
    const canViewValues = hasPermission(session.role, "crm:view_values");
    return {
      ok: true,
      opportunity: canViewValues ? opportunity : { ...opportunity, valueCents: null },
    };
  });

export const updateOpportunityFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        opportunityId: z.string().trim().min(1),
        expectedVersion: z.number().int().min(1),
        title: z.string().trim().min(1).max(240).optional(),
        serviceDivision: z.string().max(120).optional(),
        stage: z.enum(CRM_PIPELINE_STAGES).optional(),
        valueCents: moneyCentsSchema.nullable().optional(),
        currency: z.enum(CRM_CURRENCIES).optional(),
        probability: z.number().int().min(0).max(100).optional(),
        expectedCloseDate: z.string().max(32).optional(),
        organizationId: z.string().max(128).nullable().optional(),
        contactId: z.string().max(128).nullable().optional(),
        clientId: z.string().max(128).nullable().optional(),
        ownerUserId: z.string().max(128).nullable().optional(),
        lostReason: z.string().max(1000).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("crm:opportunities");
    if (data.valueCents !== undefined && !hasPermission(session.role, "crm:view_values")) {
      throw new Error("Forbidden: requires crm:view_values");
    }
    if (data.ownerUserId !== undefined && !hasPermission(session.role, "crm:assign")) {
      throw new Error("Forbidden: requires crm:assign");
    }
    const { updateOpportunity } = await import("../db/repositories/crm.repository");
    const opportunity = await updateOpportunity({
      ...data,
      actorUserId: session.userId,
    });
    const canViewValues = hasPermission(session.role, "crm:view_values");
    return {
      ok: true,
      opportunity: canViewValues ? opportunity : { ...opportunity, valueCents: null },
    };
  });

export const archiveOpportunityFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        opportunityId: z.string().trim().min(1),
        expectedVersion: z.number().int().min(1),
        archived: z.boolean(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("crm:opportunities");
    const { archiveOpportunity } = await import("../db/repositories/crm.repository");
    const opportunity = await archiveOpportunity({
      ...data,
      actorUserId: session.userId,
    });
    return { ok: true, opportunity };
  });

export const listOrganizationsPageFn = createServerFn({ method: "GET" })
  .validator(
    (data?: { page?: number; pageSize?: number; query?: string; includeArchived?: boolean }) =>
      z
        .object({
          page: z.number().int().min(1).max(10000).optional(),
          pageSize: z.number().int().min(1).max(100).optional(),
          query: z.string().max(200).optional(),
          includeArchived: z.boolean().optional(),
        })
        .parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    await requireCrmSession("leads:read");
    const { listOrganizationsPage } = await import("../db/repositories/crm.repository");
    const res = await listOrganizationsPage(data);
    return { ok: true, ...res };
  });

export const createOrganizationFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      legalName: string;
      website?: string;
      industry?: string;
      companySize?: string;
      country?: string;
      address?: string;
      notes?: string;
    }) =>
      z
        .object({
          legalName: z.string().trim().min(1, "Legal name is required").max(200),
          website: z.string().max(255).optional(),
          industry: z.string().max(120).optional(),
          companySize: z.string().max(64).optional(),
          country: z.string().max(64).optional(),
          address: z.string().max(500).optional(),
          notes: z.string().max(2000).optional(),
        })
        .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:write");
    const { createOrganization } = await import("../db/repositories/crm.repository");
    const organization = await createOrganization({
      ...data,
      actorUserId: session.userId,
    });
    return { ok: true, organization };
  });

export const updateOrganizationFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        organizationId: z.string().trim().min(1),
        expectedVersion: z.number().int().min(1),
        legalName: z.string().trim().min(1).max(200).optional(),
        website: z.string().max(255).optional(),
        industry: z.string().max(120).optional(),
        companySize: z.string().max(64).optional(),
        country: z.string().max(64).optional(),
        address: z.string().max(500).optional(),
        notes: z.string().max(2000).optional(),
        archived: z.boolean().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:write");
    const { updateOrganization } = await import("../db/repositories/crm.repository");
    const organization = await updateOrganization({
      ...data,
      actorUserId: session.userId,
    });
    return { ok: true, organization };
  });

export const listContactsPageFn = createServerFn({ method: "GET" })
  .validator(
    (data?: {
      page?: number;
      pageSize?: number;
      query?: string;
      organizationId?: string;
      leadId?: string;
      includeArchived?: boolean;
    }) =>
      z
        .object({
          page: z.number().int().min(1).max(10000).optional(),
          pageSize: z.number().int().min(1).max(100).optional(),
          query: z.string().max(200).optional(),
          organizationId: z.string().max(128).optional(),
          leadId: z.string().max(128).optional(),
          includeArchived: z.boolean().optional(),
        })
        .parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    await requireCrmSession("leads:read");
    const { listContactsPage } = await import("../db/repositories/crm.repository");
    const res = await listContactsPage(data);
    return { ok: true, ...res };
  });

export const createContactFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      fullName: string;
      email?: string;
      phone?: string;
      jobTitle?: string;
      preferredChannel?: string;
      notes?: string;
      organizationId?: string;
      leadId?: string;
    }) =>
      z
        .object({
          fullName: z.string().trim().min(1, "Contact name is required").max(200),
          email: z.string().max(200).optional(),
          phone: z.string().max(64).optional(),
          jobTitle: z.string().max(120).optional(),
          preferredChannel: z.string().max(32).optional(),
          notes: z.string().max(2000).optional(),
          organizationId: z.string().max(128).optional(),
          leadId: z.string().max(128).optional(),
        })
        .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:write");
    const { createContact } = await import("../db/repositories/crm.repository");
    const contact = await createContact({
      ...data,
      actorUserId: session.userId,
    });
    return { ok: true, contact };
  });

export const updateContactFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        contactId: z.string().trim().min(1),
        expectedVersion: z.number().int().min(1),
        fullName: z.string().trim().min(1).max(200).optional(),
        email: z.string().max(200).optional(),
        phone: z.string().max(64).optional(),
        jobTitle: z.string().max(120).optional(),
        preferredChannel: z.string().max(32).optional(),
        notes: z.string().max(2000).optional(),
        organizationId: z.string().max(128).nullable().optional(),
        archived: z.boolean().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:write");
    const { updateContact } = await import("../db/repositories/crm.repository");
    const contact = await updateContact({
      ...data,
      actorUserId: session.userId,
    });
    return { ok: true, contact };
  });

export const listActivitiesPageFn = createServerFn({ method: "GET" })
  .validator(
    (data?: {
      page?: number;
      pageSize?: number;
      entityType?: string;
      entityId?: string;
      activityType?: string;
      query?: string;
      taskFilter?: "all" | "open" | "overdue" | "completed";
      taskPage?: number;
    }) =>
      z
        .object({
          page: z.number().int().min(1).max(10000).optional(),
          pageSize: z.number().int().min(1).max(100).optional(),
          entityType: z.string().max(32).optional(),
          entityId: z.string().max(128).optional(),
          activityType: z.string().max(64).optional(),
          query: z.string().max(200).optional(),
          taskFilter: z.enum(["all", "open", "overdue", "completed"]).optional(),
          taskPage: z.number().int().min(1).max(10000).optional(),
        })
        .parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    await requireCrmSession("leads:read");
    const { listActivitiesPage, listTasksPage } = await import("../db/repositories/crm.repository");
    const [activities, tasks] = await Promise.all([
      listActivitiesPage({
        ...(data.page ? { page: data.page } : {}),
        ...(data.pageSize ? { pageSize: data.pageSize } : {}),
        ...(data.entityType ? { entityType: data.entityType } : {}),
        ...(data.entityId ? { entityId: data.entityId } : {}),
        ...(data.activityType ? { activityType: data.activityType } : {}),
        ...(data.query ? { query: data.query } : {}),
      }),
      listTasksPage({
        ...(data.taskPage ? { page: data.taskPage } : {}),
        pageSize: 25,
        ...(data.taskFilter ? { filter: data.taskFilter } : {}),
      }),
    ]);
    return { ok: true, activities, tasks };
  });

export const createCrmActivityFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        entityType: z.enum(CRM_ENTITY_TYPES),
        entityId: z.string().trim().min(1).max(128),
        activityType: z.enum(CRM_ACTIVITY_TYPES),
        summary: z.string().trim().min(1, "Summary is required").max(4000),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:write");
    const { createCrmActivity } = await import("../db/repositories/crm.repository");
    const activity = await createCrmActivity({
      ...data,
      actorUserId: session.userId,
    });
    return { ok: true, activity };
  });

export const createCrmTaskFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      title: string;
      taskType?: string;
      description?: string;
      leadId?: string;
      opportunityId?: string;
      organizationId?: string;
      dueAt?: string;
      priority?: string;
    }) =>
      z
        .object({
          title: z.string().trim().min(1, "Task title is required").max(240),
          taskType: z.string().max(32).optional(),
          description: z.string().max(2000).optional(),
          leadId: z.string().max(128).optional(),
          opportunityId: z.string().max(128).optional(),
          organizationId: z.string().max(128).optional(),
          dueAt: z.string().max(64).optional(),
          priority: z.enum(CRM_LEAD_PRIORITIES).optional(),
        })
        .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:write");
    const { createCrmTask } = await import("../db/repositories/crm.repository");
    const task = await createCrmTask({
      ...data,
      actorUserId: session.userId,
    });
    return { ok: true, task };
  });

export const toggleTaskCompleteFn = createServerFn({ method: "POST" })
  .validator((data: { taskId: string; completed: boolean }) =>
    z
      .object({
        taskId: z.string().trim().min(1),
        completed: z.boolean(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:write");
    const { toggleTaskComplete } = await import("../db/repositories/crm.repository");
    const task = await toggleTaskComplete({
      taskId: data.taskId,
      completed: data.completed,
      actorUserId: session.userId,
    });
    return { ok: true, task };
  });

export const listClientsPageFn = createServerFn({ method: "GET" })
  .validator(
    (data?: {
      page?: number;
      pageSize?: number;
      query?: string;
      status?: string;
      organizationId?: string;
    }) =>
      z
        .object({
          page: z.number().int().min(1).max(10000).optional(),
          pageSize: z.number().int().min(1).max(100).optional(),
          query: z.string().max(200).optional(),
          status: z.string().max(32).optional(),
          organizationId: z.string().max(128).optional(),
        })
        .parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    await requireCrmSession("leads:read");
    const { listClientsPage } = await import("../db/repositories/crm.repository");
    const res = await listClientsPage(data);
    return { ok: true, ...res };
  });

export const getClientDetailFn = createServerFn({ method: "GET" })
  .validator((data: { clientId: string }) =>
    z.object({ clientId: z.string().trim().min(1) }).parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:read");
    const { getClientDetail } = await import("../db/repositories/crm.repository");
    const detail = await getClientDetail(data.clientId);
    const canViewValues = hasPermission(session.role, "crm:view_values");

    return {
      ok: true,
      ...detail,
      opportunities: canViewValues
        ? detail.opportunities
        : detail.opportunities.map((o) => ({ ...o, valueCents: null })),
      proposals: canViewValues
        ? detail.proposals
        : detail.proposals.map((p) => ({ ...p, totalCents: null })),
    };
  });

export const createClientFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        companyName: z.string().trim().min(1).max(200),
        contactName: z.string().max(200).optional(),
        email: z.string().trim().email().max(200),
        phone: z.string().max(64).optional(),
        website: z.string().max(255).optional(),
        industry: z.string().max(120).optional(),
        country: z.string().max(64).optional(),
        address: z.string().max(500).optional(),
        status: z.string().max(32).optional(),
        organizationId: z.string().max(128).nullable().optional(),
        notes: z.string().max(2000).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("crm:convert_client");
    const { createClient } = await import("../db/repositories/crm.repository");
    const client = await createClient({
      ...data,
      actorUserId: session.userId,
    });
    return { ok: true, client };
  });

export const updateClientFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        clientId: z.string().trim().min(1),
        expectedVersion: z.number().int().min(1),
        companyName: z.string().trim().min(1).max(200).optional(),
        contactName: z.string().max(200).optional(),
        email: z.string().trim().email().max(200).optional(),
        phone: z.string().max(64).optional(),
        website: z.string().max(255).optional(),
        industry: z.string().max(120).optional(),
        country: z.string().max(64).optional(),
        address: z.string().max(500).optional(),
        status: z.string().max(32).optional(),
        organizationId: z.string().max(128).nullable().optional(),
        notes: z.string().max(2000).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("crm:convert_client");
    const { updateClient } = await import("../db/repositories/crm.repository");
    const client = await updateClient({
      ...data,
      actorUserId: session.userId,
    });
    return { ok: true, client };
  });

export const convertLeadToClientFn = createServerFn({ method: "POST" })
  .validator((data: { leadId: string; organizationId?: string | null; industry?: string }) =>
    z
      .object({
        leadId: z.string().trim().min(1),
        organizationId: z.string().max(128).nullable().optional(),
        industry: z.string().max(120).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("crm:convert_client");
    const { convertLeadToClient } = await import("../db/repositories/crm.repository");
    const res = await convertLeadToClient({
      leadId: data.leadId,
      ...(data.organizationId !== undefined ? { organizationId: data.organizationId } : {}),
      ...(data.industry ? { industry: data.industry } : {}),
      actorUserId: session.userId,
    });
    return { ok: true, ...res };
  });

export const getCrmReportsFn = createServerFn({ method: "GET" })
  .validator(
    (data?: {
      dateFrom?: string;
      dateTo?: string;
      currency?: string;
      serviceDivision?: string;
      ownerUserId?: string;
    }) =>
      z
        .object({
          dateFrom: z.string().max(32).optional(),
          dateTo: z.string().max(32).optional(),
          currency: z.string().max(16).optional(),
          serviceDivision: z.string().max(120).optional(),
          ownerUserId: z.string().max(128).optional(),
        })
        .parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("leads:read");
    const { getCrmReports } = await import("../db/repositories/crm.repository");
    const canViewValues = hasPermission(session.role, "crm:view_values");
    const canReadAll = hasPermission(session.role, "crm:read_all");

    const reports = await getCrmReports({
      ...data,
      ...(canReadAll ? {} : { scopedUserId: session.userId }),
    });

    return {
      ok: true,
      reports: canViewValues ? reports : maskReportsMonetaryValues(reports),
    };
  });

export const getCrmSettingsFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireCrmSession("leads:read");
  const { getCrmSettings } = await import("../db/repositories/crm.repository");
  const settings = await getCrmSettings();
  return { ok: true, settings };
});

export const saveCrmSettingsFn = createServerFn({ method: "POST" })
  .validator((data: CrmSettingsConfig) =>
    z
      .object({
        divisions: z.array(z.string().trim().min(1).max(120)).min(1).max(30),
        stageProbabilities: z.record(z.string(), z.number().int().min(0).max(100)),
        defaultCurrency: z.enum(CRM_CURRENCIES),
        supportedCurrencies: z.array(z.enum(CRM_CURRENCIES)).min(1).max(10),
        slaLeadResponseHours: z.number().int().min(1).max(720),
        slaTaskOverdueGraceHours: z.number().int().min(0).max(168),
        autoAssignEnabled: z.boolean(),
        defaultOwnerUserId: z.string().max(128).nullable(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireCrmSession("crm:settings");
    const { saveCrmSettings } = await import("../db/repositories/crm.repository");
    const settings = await saveCrmSettings(data, session.userId);
    return { ok: true, settings };
  });

import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { hasPermission, type Permission } from "./rbac";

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

export const getCrmOverviewFn = createServerFn({ method: "GET" }).handler(async () => {
  const session = await requireCrmSession("leads:read");
  const { getCrmOverview } = await import("../db/repositories/crm.repository");
  const data = await getCrmOverview();
  const canViewValues = hasPermission(session.role, "crm:view_values");
  const canReadAll = hasPermission(session.role, "crm:read_all");

  const visibleLeads = canReadAll
    ? data.leads
    : data.leads.filter((l) => l.assignedUserId === session.userId);
  const visibleOpps = canReadAll
    ? data.opportunities
    : data.opportunities.filter((o) => o.ownerUserId === session.userId);

  return {
    ok: true,
    permissions: {
      canWrite: hasPermission(session.role, "leads:write"),
      canAssign: hasPermission(session.role, "crm:assign"),
      canManageOpportunities: hasPermission(session.role, "crm:opportunities"),
      canViewValues,
      canConvertClient: hasPermission(session.role, "crm:convert_client"),
      canExport: hasPermission(session.role, "leads:export"),
    },
    metrics: canViewValues
      ? data.metrics
      : { ...data.metrics, pipelineByCurrency: {}, wonByCurrency: {} },
    leads: visibleLeads,
    opportunities: canViewValues
      ? visibleOpps
      : visibleOpps.map((o) => ({ ...o, valueCents: null })),
    tasks: data.tasks,
    organizations: data.organizations,
    contacts: data.contacts,
    clients: data.clients,
  };
});

export const createOpportunityFromLeadFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      leadId: string;
      title: string;
      valueCents?: number;
      currency?: string;
      serviceDivision?: string;
    }) => data,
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
      ownerUserId: session.userId,
      actorUserId: session.userId,
    });
    return { ok: true, opportunity };
  });

export const transitionOpportunityStageFn = createServerFn({ method: "POST" })
  .validator(
    (data: { opportunityId: string; toStage: string; expectedVersion: number; reason?: string }) =>
      data,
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
    return { ok: true, opportunity };
  });

export const createOrganizationFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      legalName: string;
      website?: string;
      industry?: string;
      country?: string;
      address?: string;
    }) => data,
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

export const createContactFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      fullName: string;
      email?: string;
      phone?: string;
      jobTitle?: string;
      organizationId?: string;
    }) => data,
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

export const createCrmTaskFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      title: string;
      taskType?: string;
      description?: string;
      leadId?: string;
      opportunityId?: string;
      dueAt?: string;
      priority?: string;
    }) => data,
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
  .validator((data: { taskId: string; completed: boolean }) => data)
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

export const convertLeadToClientFn = createServerFn({ method: "POST" })
  .validator((data: { leadId: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireCrmSession("crm:convert_client");
    const { convertLeadToClient } = await import("../db/repositories/crm.repository");
    const res = await convertLeadToClient({
      leadId: data.leadId,
      actorUserId: session.userId,
    });
    return { ok: true, ...res };
  });

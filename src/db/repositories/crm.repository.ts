import crypto from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  auditLogs,
  clients,
  crmContacts,
  crmOpportunities,
  crmOpportunityStageHistory,
  crmOrganizations,
  crmTasks,
  leadEvents,
  leads,
} from "../schema";
import { CRM_PIPELINE_STAGES } from "@/lib/crm-types";

function newId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(6).toString("hex")}`;
}

export async function getCrmOverview(db: UnityDb = getDb()) {
  const [allLeads, allOpps, allTasks, allOrgs, allContacts, allClients] = await Promise.all([
    db.select().from(leads).where(isNull(leads.archivedAt)).orderBy(desc(leads.createdAt)),
    db
      .select()
      .from(crmOpportunities)
      .where(isNull(crmOpportunities.archivedAt))
      .orderBy(desc(crmOpportunities.updatedAt)),
    db.select().from(crmTasks).orderBy(desc(crmTasks.createdAt)),
    db
      .select()
      .from(crmOrganizations)
      .where(isNull(crmOrganizations.archivedAt))
      .orderBy(desc(crmOrganizations.updatedAt)),
    db
      .select()
      .from(crmContacts)
      .where(isNull(crmContacts.archivedAt))
      .orderBy(desc(crmContacts.updatedAt)),
    db.select().from(clients).orderBy(desc(clients.createdAt)),
  ]);

  const now = Date.now();
  const overdueTasks = allTasks.filter((t) => !t.completedAt && t.dueAt && t.dueAt.getTime() < now);
  const pipelineByCurrency: Record<string, number> = {};
  const wonByCurrency: Record<string, number> = {};
  for (const opp of allOpps) {
    const cur = opp.currency || "USD";
    const val = Number(opp.valueCents ?? 0);
    if (opp.stage === "Closed Won") {
      wonByCurrency[cur] = (wonByCurrency[cur] ?? 0) + val;
    } else if (opp.stage !== "Closed Lost") {
      pipelineByCurrency[cur] = (pipelineByCurrency[cur] ?? 0) + val;
    }
  }

  const byStage: Record<string, number> = {};
  for (const st of CRM_PIPELINE_STAGES) byStage[st] = 0;
  for (const opp of allOpps) byStage[opp.stage] = (byStage[opp.stage] ?? 0) + 1;

  const bySource: Record<string, number> = {};
  for (const l of allLeads)
    bySource[l.source || "Unknown"] = (bySource[l.source || "Unknown"] ?? 0) + 1;

  return {
    metrics: {
      totalLeads: allLeads.length,
      newLeads: allLeads.filter((l) => l.status === "New").length,
      qualifiedLeads: allLeads.filter((l) => l.status === "Qualified").length,
      unassignedLeads: allLeads.filter((l) => !l.assignedUserId).length,
      activeOpportunities: allOpps.filter(
        (o) => o.stage !== "Closed Won" && o.stage !== "Closed Lost",
      ).length,
      wonDeals: allOpps.filter((o) => o.stage === "Closed Won").length,
      lostDeals: allOpps.filter((o) => o.stage === "Closed Lost").length,
      overdueTasks: overdueTasks.length,
      organizations: allOrgs.length,
      contacts: allContacts.length,
      clients: allClients.length,
      pipelineByCurrency,
      wonByCurrency,
      byStage,
      bySource,
    },
    leads: allLeads.map((l) => ({
      ...l,
      createdAt: l.createdAt.toISOString(),
      updatedAt: l.updatedAt.toISOString(),
      nextFollowUpAt: l.nextFollowUpAt?.toISOString() ?? null,
      lastActivityAt: l.lastActivityAt?.toISOString() ?? null,
      archivedAt: l.archivedAt?.toISOString() ?? null,
    })),
    opportunities: allOpps.map((o) => ({
      ...o,
      stageEnteredAt: o.stageEnteredAt.toISOString(),
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
      archivedAt: o.archivedAt?.toISOString() ?? null,
    })),
    tasks: allTasks.map((t) => ({
      ...t,
      dueAt: t.dueAt?.toISOString() ?? null,
      completedAt: t.completedAt?.toISOString() ?? null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      isOverdue: !t.completedAt && !!t.dueAt && t.dueAt.getTime() < now,
    })),
    organizations: allOrgs.map((o) => ({
      ...o,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
      archivedAt: o.archivedAt?.toISOString() ?? null,
    })),
    contacts: allContacts.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      archivedAt: c.archivedAt?.toISOString() ?? null,
    })),
    clients: allClients.map((c) => ({
      id: c.id,
      companyName: c.companyName,
      contactName: c.contactName,
      email: c.email,
      country: c.country,
      address: c.address,
      createdAt: c.createdAt.toISOString(),
    })),
  };
}

export async function createOpportunityFromLead(
  input: {
    leadId: string;
    title: string;
    valueCents?: number;
    currency?: string;
    serviceDivision?: string;
    ownerUserId: string;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    const [lead] = await tx.select().from(leads).where(eq(leads.id, input.leadId)).limit(1);
    if (!lead) throw new Error("Lead not found");
    const oppId = newId("opp");
    const [created] = await tx
      .insert(crmOpportunities)
      .values({
        id: oppId,
        title: input.title,
        leadId: lead.id,
        serviceDivision: input.serviceDivision || lead.serviceDivision || "",
        stage: "Qualified",
        valueCents:
          typeof input.valueCents === "number" ? input.valueCents : lead.estimatedBudgetCents,
        currency: input.currency || lead.currency || "USD",
        probability: 25,
        ownerUserId: input.ownerUserId,
      })
      .returning();
    await tx
      .update(leads)
      .set({ status: "Qualified", lastActivityAt: new Date(), updatedAt: new Date() })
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
    reason?: string;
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
    const [updated] = await tx
      .update(crmOpportunities)
      .set({
        stage: input.toStage,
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

export async function createOrganization(
  input: {
    legalName: string;
    website?: string;
    industry?: string;
    country?: string;
    address?: string;
    ownerUserId?: string;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const id = newId("org");
  const [org] = await db
    .insert(crmOrganizations)
    .values({
      id,
      legalName: input.legalName,
      website: input.website ?? "",
      industry: input.industry ?? "",
      country: input.country ?? "United States",
      address: input.address ?? "",
      ownerUserId: input.ownerUserId ?? input.actorUserId,
    })
    .returning();
  await db.insert(auditLogs).values({
    actorUserId: input.actorUserId,
    action: "crm.organization.create",
    entityType: "crm_organization",
    entityId: id,
    metadata: { legalName: input.legalName },
  });
  return org!;
}

export async function createContact(
  input: {
    fullName: string;
    email?: string;
    phone?: string;
    jobTitle?: string;
    organizationId?: string;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const id = newId("cnt");
  const [contact] = await db
    .insert(crmContacts)
    .values({
      id,
      fullName: input.fullName,
      email: input.email ?? "",
      phone: input.phone ?? "",
      jobTitle: input.jobTitle ?? "",
      organizationId: input.organizationId ?? null,
    })
    .returning();
  await db.insert(auditLogs).values({
    actorUserId: input.actorUserId,
    action: "crm.contact.create",
    entityType: "crm_contact",
    entityId: id,
    metadata: { organizationId: input.organizationId ?? null },
  });
  return contact!;
}

export async function createCrmTask(
  input: {
    title: string;
    taskType?: string;
    description?: string;
    leadId?: string;
    opportunityId?: string;
    assignedUserId?: string;
    dueAt?: string;
    priority?: string;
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
      title: input.title,
      taskType: input.taskType || "Follow-up",
      description: input.description ?? "",
      leadId: input.leadId ?? null,
      opportunityId: input.opportunityId ?? null,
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
 * Idempotent transactional conversion of a lead into an existing `clients` record.
 * Reuses `clients` so Contracts & future Invoicing link seamlessly.
 */
export async function convertLeadToClient(
  input: { leadId: string; actorUserId: string },
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    const [lead] = await tx.select().from(leads).where(eq(leads.id, input.leadId)).limit(1);
    if (!lead) throw new Error("Lead not found");
    if (lead.convertedClientId) {
      const [existing] = await tx
        .select()
        .from(clients)
        .where(eq(clients.id, lead.convertedClientId))
        .limit(1);
      if (existing) return { client: existing, alreadyConverted: true };
    }
    const [byEmail] = await tx.select().from(clients).where(eq(clients.email, lead.email)).limit(1);
    let client = byEmail;
    if (!client) {
      const [created] = await tx
        .insert(clients)
        .values({
          id: newId("cli"),
          companyName: lead.company || lead.name,
          contactName: lead.name,
          email: lead.email,
          country: lead.country || "United States",
          address: "",
        })
        .returning();
      client = created!;
    }
    await tx
      .update(leads)
      .set({
        convertedClientId: client.id,
        status: "Won",
        lastActivityAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(leads.id, lead.id));
    await tx.insert(leadEvents).values({
      leadId: lead.id,
      eventType: "client.converted",
      note: `Converted to client "${client.companyName}" (${client.id})`,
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

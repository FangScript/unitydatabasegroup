import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockCookies } = vi.hoisted(() => ({
  mockCookies: new Map<string, string>(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validatorFn: ((input: unknown) => unknown) | undefined;
    const builder = {
      validator(fn: (input: unknown) => unknown) {
        validatorFn = fn;
        return builder;
      },
      inputValidator(fn: (input: unknown) => unknown) {
        validatorFn = fn;
        return builder;
      },
      handler(fn: (ctx: { data: unknown }) => unknown) {
        return async (arg?: { data?: unknown }) => {
          const raw = arg?.data;
          const validated = validatorFn ? validatorFn(raw) : raw;
          return fn({ data: validated });
        };
      },
    };
    return builder;
  },
}));

vi.mock("@tanstack/react-start/server", () => ({
  getCookie: (name: string) => mockCookies.get(name),
  getRequestHeader: (name: string) => {
    if (name.toLowerCase() === "cookie") {
      return Array.from(mockCookies.entries())
        .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
        .join("; ");
    }
    return undefined;
  },
}));

import { closeDbPool, getDb } from "@/db/client.server";
import { authenticateAdmin, clearRateLimit, hashPassword } from "@/db/repositories/auth.repository";
import { saveChatbotLead } from "@/db/repositories/chatbot.repository";
import { getCrmReports } from "@/db/repositories/crm.repository";
import { mergeDuplicateLeads, submitPublicLead } from "@/db/repositories/leads.repository";
import {
  listAuditLogs,
  listNotifications,
  markNotificationRead,
  notifyCrmLeadCreated,
} from "@/db/repositories/notifications.repository";
import {
  adminUsers,
  auditLogs,
  chatbotLeads,
  clients,
  contracts,
  crmActivities,
  crmContacts,
  crmOpportunities,
  crmOpportunityStageHistory,
  crmOrganizations,
  crmTasks,
  emailAccounts,
  emailThreads,
  leadEvents,
  leads,
  notifications,
  proposals,
  siteSettings,
} from "@/db/schema";
import {
  addCrmLeadNoteFn,
  archiveOpportunityFn,
  bulkUpdateLeadsFn,
  convertLeadToClientFn,
  createClientFn,
  createContactFn,
  createCrmActivityFn,
  createCrmTaskFn,
  createLeadFn,
  createOpportunityFromLeadFn,
  createOrganizationFn,
  exportFilteredLeadsCsvFn,
  exportOpportunitiesCsvFn,
  findDuplicateLeadsFn,
  getClientDetailFn,
  getCrmOverviewFn,
  getCrmReportsFn,
  getCrmSettingsFn,
  listActivitiesPageFn,
  listClientsPageFn,
  listContactsPageFn,
  listLeadsPageFn,
  listOpportunitiesPageFn,
  listOrganizationsPageFn,
  listPipelineOpportunitiesFn,
  mergeDuplicateLeadsFn,
  saveCrmSettingsFn,
  toggleTaskCompleteFn,
  transitionOpportunityStageFn,
  updateClientFn,
  updateContactFn,
  updateLeadFn,
  updateOpportunityFn,
  updateOrganizationFn,
} from "@/lib/crm-admin";
import {
  computeWeightedPipelineCents,
  DEFAULT_CRM_SETTINGS,
  formatMoneyCents,
  getDefaultProbabilityForStage,
  isValidStageTransition,
  sanitizeCsvCell,
} from "@/lib/crm-types";

describe("CRM25: Pure CRM domain helpers", () => {
  it("computes weighted pipeline, stage probabilities, transitions, currency formatting, and CSV sanitization", () => {
    expect(computeWeightedPipelineCents(1_000_000, 55)).toBe(550_000);
    expect(computeWeightedPipelineCents(null, 50)).toBe(0);
    expect(computeWeightedPipelineCents(100_000, 150)).toBe(100_000);
    expect(computeWeightedPipelineCents(100_000, -10)).toBe(0);

    expect(getDefaultProbabilityForStage("Negotiation")).toBe(85);
    expect(getDefaultProbabilityForStage("Negotiation", { Negotiation: 92 })).toBe(92);
    expect(getDefaultProbabilityForStage("Unknown Stage")).toBe(10);

    expect(isValidStageTransition("Qualified", "Proposal Sent")).toBe(true);
    expect(isValidStageTransition("Qualified", "Qualified")).toBe(false);
    expect(isValidStageTransition("Qualified", "Invalid Stage")).toBe(false);

    expect(formatMoneyCents(250_000, "USD")).toBe("$2,500");
    expect(formatMoneyCents(null, "USD")).toBe("—");

    expect(sanitizeCsvCell("=CMD('calc')")).toBe(`"'=CMD('calc')"`);
    expect(sanitizeCsvCell("+1234")).toBe(`"'+1234"`);
    expect(sanitizeCsvCell("-SUM(A1)")).toBe(`"'-SUM(A1)"`);
    expect(sanitizeCsvCell("@evil")).toBe(`"'@evil"`);
    expect(sanitizeCsvCell('Quote "here"')).toBe(`"Quote ""here"""`);
  });
});

const hasTestDb = Boolean(process.env["TEST_DATABASE_URL"]);

describe.skipIf(!hasTestDb)("CRM01–CRM24: Enterprise CRM PostgreSQL & Server Functions", () => {
  const uid = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const adminUserId = `crm-admin-${uid}`;
  const adminEmail = `crm-admin-${uid}@unity.test`;
  const leadMgrUserId = `crm-mgr-${uid}`;
  const leadMgrEmail = `crm-mgr-${uid}@unity.test`;
  const viewerUserId = `crm-viewer-${uid}`;
  const viewerEmail = `crm-viewer-${uid}@unity.test`;
  const editorUserId = `crm-editor-${uid}`;
  const editorEmail = `crm-editor-${uid}@unity.test`;

  let adminToken = "";
  let leadMgrToken = "";
  let viewerToken = "";
  let editorToken = "";

  const createdLeadIds: string[] = [];
  const createdOppIds: string[] = [];
  const createdOrgIds: string[] = [];
  const createdContactIds: string[] = [];
  const createdTaskIds: string[] = [];
  const createdClientIds: string[] = [];
  const createdContractIds: string[] = [];
  const createdProposalIds: string[] = [];
  const createdEmailAccountIds: string[] = [];

  function setSessionToken(token: string) {
    mockCookies.clear();
    if (token) mockCookies.set("unity_admin_session", token);
  }

  beforeAll(async () => {
    process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
    const db = getDb();
    const pass = "CrmStrongPass!2026";
    const passwordHash = hashPassword(pass);

    await db.insert(adminUsers).values([
      {
        id: adminUserId,
        name: "CRM Admin",
        email: adminEmail,
        role: "Administrator",
        status: "Active",
        passwordHash,
      },
      {
        id: leadMgrUserId,
        name: "CRM Lead Manager",
        email: leadMgrEmail,
        role: "Lead Manager",
        status: "Active",
        passwordHash,
      },
      {
        id: viewerUserId,
        name: "CRM Viewer",
        email: viewerEmail,
        role: "Viewer",
        status: "Active",
        passwordHash,
      },
      {
        id: editorUserId,
        name: "CRM Content Editor",
        email: editorEmail,
        role: "Content Editor",
        status: "Active",
        passwordHash,
      },
    ]);

    for (const email of [adminEmail, leadMgrEmail, viewerEmail, editorEmail]) {
      clearRateLimit(`${email}|unknown`);
    }

    const a1 = await authenticateAdmin(adminEmail, pass, {}, db);
    const a2 = await authenticateAdmin(leadMgrEmail, pass, {}, db);
    const a3 = await authenticateAdmin(viewerEmail, pass, {}, db);
    const a4 = await authenticateAdmin(editorEmail, pass, {}, db);

    if (!a1.ok || !a2.ok || !a3.ok || !a4.ok) {
      throw new Error("Failed to authenticate synthetic CRM test users.");
    }
    adminToken = a1.token;
    leadMgrToken = a2.token;
    viewerToken = a3.token;
    editorToken = a4.token;
  });

  beforeEach(() => {
    setSessionToken(adminToken);
  });

  afterAll(async () => {
    const db = getDb();
    try {
      if (createdProposalIds.length > 0) {
        await db.delete(proposals).where(inArray(proposals.id, createdProposalIds));
      }
      if (createdContractIds.length > 0) {
        await db.delete(contracts).where(inArray(contracts.id, createdContractIds));
      }
      if (createdEmailAccountIds.length > 0) {
        await db.delete(emailAccounts).where(inArray(emailAccounts.id, createdEmailAccountIds));
      }
      if (createdTaskIds.length > 0) {
        await db.delete(crmTasks).where(inArray(crmTasks.id, createdTaskIds));
      }
      if (createdOppIds.length > 0) {
        await db
          .delete(crmOpportunityStageHistory)
          .where(inArray(crmOpportunityStageHistory.opportunityId, createdOppIds));
        await db.delete(crmOpportunities).where(inArray(crmOpportunities.id, createdOppIds));
      }
      if (createdContactIds.length > 0) {
        await db.delete(crmContacts).where(inArray(crmContacts.id, createdContactIds));
      }
      if (createdLeadIds.length > 0) {
        await db.delete(chatbotLeads).where(inArray(chatbotLeads.leadId, createdLeadIds));
        await db.delete(leadEvents).where(inArray(leadEvents.leadId, createdLeadIds));
        await db.delete(leads).where(inArray(leads.id, createdLeadIds));
      }
      if (createdClientIds.length > 0) {
        await db.delete(clients).where(inArray(clients.id, createdClientIds));
      }
      if (createdOrgIds.length > 0) {
        await db.delete(crmOrganizations).where(inArray(crmOrganizations.id, createdOrgIds));
      }
      await db.delete(siteSettings).where(eq(siteSettings.id, "crm_settings"));
      await db.delete(notifications);
      await db
        .delete(auditLogs)
        .where(
          inArray(auditLogs.actorUserId, [adminUserId, leadMgrUserId, viewerUserId, editorUserId]),
        );
      await db
        .delete(crmActivities)
        .where(
          inArray(crmActivities.actorUserId, [
            adminUserId,
            leadMgrUserId,
            viewerUserId,
            editorUserId,
          ]),
        );
      await db
        .delete(adminUsers)
        .where(inArray(adminUsers.id, [adminUserId, leadMgrUserId, viewerUserId, editorUserId]));
    } finally {
      await closeDbPool();
    }
  });

  it("CRM01–CRM07: Lead Inbox CRUD, bigint budgets, SQL pagination/filtering, notes, bulk updates, optimistic version conflicts, and sanitized CSV export", async () => {
    // CRM02: Create leads including > 32-bit bigint budget and assignment notification
    const bigBudget = 5_200_000_000; // > 2^31 - 1
    const res1 = await createLeadFn({
      data: {
        name: "Alice Enterprise",
        email: `alice-${uid}@example.com`,
        company: "Acme Global",
        serviceDivision: "Database Engineering",
        serviceInterest: "PostgreSQL HA",
        priority: "Urgent",
        status: "New",
        assignedUserId: leadMgrUserId,
        estimatedBudgetCents: bigBudget,
        currency: "USD",
        tags: ["enterprise", "postgres", "enterprise"],
        message: "Need HA cluster review",
      },
    });
    expect(res1.ok).toBe(true);
    expect(res1.lead.estimatedBudgetCents).toBe(bigBudget);
    expect(res1.lead.tags).toEqual(["enterprise", "postgres"]);
    expect(res1.lead.assignedUserName).toBe("CRM Lead Manager");
    createdLeadIds.push(res1.lead.id);

    const res2 = await createLeadFn({
      data: {
        name: "=CMD('evil')",
        email: `bob-${uid}@example.com`,
        company: "Beta Health",
        serviceDivision: "AI and Business Automation",
        priority: "Medium",
        status: "Contacted",
        estimatedBudgetCents: 450_000,
        currency: "EUR",
        tags: ["ai-automation"],
        message: "+SUM(1,2)",
      },
    });
    createdLeadIds.push(res2.lead.id);

    const res3 = await createLeadFn({
      data: {
        name: "Carol Cloud",
        email: `carol-${uid}@example.com`,
        company: "Gamma Cloud",
        serviceDivision: "Cloud Solutions",
        priority: "High",
        status: "New",
        estimatedBudgetCents: 900_000,
        currency: "USD",
        tags: ["cloud"],
      },
    });
    createdLeadIds.push(res3.lead.id);

    // CRM01: Overview metrics
    const overview = await getCrmOverviewFn();
    expect(overview.ok).toBe(true);
    expect(overview.metrics.totalLeads).toBeGreaterThanOrEqual(3);
    expect(overview.permissions.canManageSettings).toBe(true);

    // CRM03: DB pagination & multi-filter
    const page1 = await listLeadsPageFn({ data: { page: 1, pageSize: 2 } });
    expect(page1.items).toHaveLength(2);
    expect(page1.total).toBeGreaterThanOrEqual(3);
    expect(page1.totalPages).toBeGreaterThanOrEqual(2);

    const page2 = await listLeadsPageFn({ data: { page: 2, pageSize: 2 } });
    expect(page2.items.length).toBeGreaterThanOrEqual(1);
    expect(page2.items.map((l) => l.id)).not.toContain(page1.items[0]!.id);

    const filteredTag = await listLeadsPageFn({ data: { tag: "postgres" } });
    expect(filteredTag.items.some((l) => l.id === res1.lead.id)).toBe(true);
    expect(filteredTag.items.some((l) => l.id === res2.lead.id)).toBe(false);

    const filteredUnassigned = await listLeadsPageFn({
      data: { assignedUserId: "__unassigned__", query: `bob-${uid}` },
    });
    expect(filteredUnassigned.items.map((l) => l.id)).toEqual([res2.lead.id]);

    // CRM04: Update lead + optimistic version conflict
    const updatedLead = await updateLeadFn({
      data: {
        leadId: res1.lead.id,
        expectedVersion: res1.lead.version,
        status: "Qualified",
        tags: ["enterprise", "postgres", "vip"],
      },
    });
    expect(updatedLead.lead.version).toBe(res1.lead.version + 1);
    expect(updatedLead.lead.status).toBe("Qualified");

    await expect(
      updateLeadFn({
        data: {
          leadId: res1.lead.id,
          expectedVersion: res1.lead.version, // stale v1
          status: "Lost",
        },
      }),
    ).rejects.toThrow(/conflict/i);

    // CRM05: Internal note creates lead_event + crm_activity
    const noteRes = await addCrmLeadNoteFn({
      data: { leadId: res1.lead.id, note: "Discussed multi-region failover SLA" },
    });
    expect(noteRes.events.some((e) => e.note.includes("failover SLA"))).toBe(true);

    // CRM06: Bulk actions
    const bulkTag = await bulkUpdateLeadsFn({
      data: { leadIds: [res2.lead.id, res3.lead.id], action: "add_tag", tag: "q4-batch" },
    });
    expect(bulkTag.updatedCount).toBe(2);

    const bulkArchive = await bulkUpdateLeadsFn({
      data: { leadIds: [res3.lead.id], action: "archive" },
    });
    expect(bulkArchive.updatedCount).toBe(1);

    const activeSearch = await listLeadsPageFn({ data: { query: `carol-${uid}` } });
    expect(activeSearch.items).toHaveLength(0);

    const archivedSearch = await listLeadsPageFn({
      data: { query: `carol-${uid}`, includeArchived: true },
    });
    expect(archivedSearch.items).toHaveLength(1);

    await bulkUpdateLeadsFn({ data: { leadIds: [res3.lead.id], action: "unarchive" } });

    // CRM07: Sanitized CSV export
    const csvRes = await exportFilteredLeadsCsvFn({ data: { query: `bob-${uid}` } });
    expect(csvRes.rowCount).toBe(1);
    expect(csvRes.csv).toContain(`"'=CMD('evil')"`);
    expect(csvRes.csv).toContain(`"'+SUM(1,2)"`);
  });

  it("CRM08–CRM10: Duplicate lead detection, transactional FOR UPDATE merge re-parenting all FKs, and rollback safety", async () => {
    const db = getDb();
    const dupEmail = `dup-merge-${uid}@example.com`;

    const targetRes = await createLeadFn({
      data: {
        name: "Dana Target",
        email: dupEmail,
        company: "",
        serviceDivision: "Database Engineering",
        tags: ["primary"],
        message: "Initial inquiry",
      },
    });
    const sourceRes = await createLeadFn({
      data: {
        name: "Dana Source",
        email: dupEmail.toUpperCase(),
        company: "Delta Corp",
        phoneOrRole: "+1-555-0199",
        serviceDivision: "Cloud Solutions",
        estimatedBudgetCents: 750_000,
        tags: ["secondary", "primary"],
        message: "Follow-up details from webinar",
      },
    });

    const targetId = targetRes.lead.id;
    const sourceId = sourceRes.lead.id;
    createdLeadIds.push(targetId, sourceId);

    // CRM08: Duplicate detection finds the matching pair
    const dupScan = await findDuplicateLeadsFn({ data: { leadId: targetId } });
    expect(dupScan.groups).toHaveLength(1);
    expect(dupScan.groups[0]!.candidates.map((c) => c.id)).toContain(sourceId);

    // Attach all 8 FK tables + crm_activities to sourceId
    const oppRes = await createOpportunityFromLeadFn({
      data: { leadId: sourceId, title: "Source Linked Opp", valueCents: 300_000 },
    });
    createdOppIds.push(oppRes.opportunity.id);

    const contactRes = await createContactFn({
      data: { fullName: "Dana Contact", email: dupEmail, leadId: sourceId },
    });
    createdContactIds.push(contactRes.contact.id);

    const taskRes = await createCrmTaskFn({
      data: { title: "Call Dana", leadId: sourceId },
    });
    createdTaskIds.push(taskRes.task.id);

    const ctrId = `crm-ctr-${uid}`;
    createdContractIds.push(ctrId);
    await db.insert(contracts).values({
      id: ctrId,
      linkedLeadId: sourceId,
      category: "MSA",
      title: "Source Linked Contract",
    });

    const cliId = `crm-cli-fk-${uid}`;
    createdClientIds.push(cliId);
    await db.insert(clients).values({
      id: cliId,
      companyName: "Delta Corp FK",
      email: `fk-${uid}@example.com`,
      linkedLeadId: sourceId,
    });

    const emailAccId = `crm-em-acc-${uid}`;
    createdEmailAccountIds.push(emailAccId);
    await db.insert(emailAccounts).values({
      id: emailAccId,
      emailAddress: `info-${uid}@unity.test`,
      displayName: "Unity Info",
    });
    const [threadRow] = await db
      .insert(emailThreads)
      .values({
        accountId: emailAccId,
        subject: "Inquiry thread",
        linkedLeadId: sourceId,
      })
      .returning();

    const [cbLeadRow] = await db
      .insert(chatbotLeads)
      .values({
        leadId: sourceId,
        serviceInterest: "Database",
        consentGiven: true,
      })
      .returning();

    await createCrmActivityFn({
      data: {
        entityType: "lead",
        entityId: sourceId,
        activityType: "call",
        summary: "Call logged on source lead",
      },
    });

    // CRM10 (part 1): Invalid merge guards
    await expect(
      mergeDuplicateLeads(
        { sourceLeadId: targetId, targetLeadId: targetId, actorUserId: adminUserId },
        db,
      ),
    ).rejects.toThrow(/different/i);

    // CRM10 (part 2): Rollback safety when target doesn't exist
    await expect(
      mergeDuplicateLeads(
        { sourceLeadId: sourceId, targetLeadId: "non-existent-lead", actorUserId: adminUserId },
        db,
      ),
    ).rejects.toThrow(/not found/i);
    const [sourceStillActive] = await db.select().from(leads).where(eq(leads.id, sourceId));
    expect(sourceStillActive?.archivedAt).toBeNull();

    // CRM09: Execute transactional merge
    const mergeRes = await mergeDuplicateLeadsFn({
      data: { sourceLeadId: sourceId, targetLeadId: targetId },
    });
    expect(mergeRes.ok).toBe(true);
    expect(mergeRes.archivedSourceLead.archivedAt).not.toBeNull();
    expect(mergeRes.targetLead.company).toBe("Delta Corp");
    expect(mergeRes.targetLead.phoneOrRole).toBe("+1-555-0199");
    expect(mergeRes.targetLead.estimatedBudgetCents).toBe(750_000);
    expect(mergeRes.targetLead.tags).toEqual(expect.arrayContaining(["primary", "secondary"]));
    expect(mergeRes.targetLead.message).toContain("Follow-up details from webinar");
    expect(mergeRes.reparentedCounts.opportunities).toBe(1);
    expect(mergeRes.reparentedCounts.contacts).toBe(1);
    expect(mergeRes.reparentedCounts.tasks).toBe(1);
    expect(mergeRes.reparentedCounts.contracts).toBe(1);
    expect(mergeRes.reparentedCounts.clients).toBe(1);
    expect(mergeRes.reparentedCounts.emailThreads).toBe(1);
    expect(mergeRes.reparentedCounts.chatbotLeads).toBe(1);
    expect(mergeRes.reparentedCounts.leadEvents).toBeGreaterThanOrEqual(2);
    expect(mergeRes.reparentedCounts.activities).toBeGreaterThanOrEqual(2);

    // Verify all FKs now point to targetId and zero remain on sourceId
    const [movedOpp] = await db
      .select()
      .from(crmOpportunities)
      .where(eq(crmOpportunities.id, oppRes.opportunity.id));
    const [movedContact] = await db
      .select()
      .from(crmContacts)
      .where(eq(crmContacts.id, contactRes.contact.id));
    const [movedTask] = await db.select().from(crmTasks).where(eq(crmTasks.id, taskRes.task.id));
    const [movedContract] = await db.select().from(contracts).where(eq(contracts.id, ctrId));
    const [movedClient] = await db.select().from(clients).where(eq(clients.id, cliId));
    const [movedThread] = await db
      .select()
      .from(emailThreads)
      .where(eq(emailThreads.id, threadRow!.id));
    const [movedCbLead] = await db
      .select()
      .from(chatbotLeads)
      .where(eq(chatbotLeads.id, cbLeadRow!.id));

    expect(movedOpp?.leadId).toBe(targetId);
    expect(movedContact?.leadId).toBe(targetId);
    expect(movedTask?.leadId).toBe(targetId);
    expect(movedContract?.linkedLeadId).toBe(targetId);
    expect(movedClient?.linkedLeadId).toBe(targetId);
    expect(movedThread?.linkedLeadId).toBe(targetId);
    expect(movedCbLead?.leadId).toBe(targetId);

    // Re-merging an already archived source fails cleanly
    await expect(
      mergeDuplicateLeadsFn({ data: { sourceLeadId: sourceId, targetLeadId: targetId } }),
    ).rejects.toThrow(/archived/i);
  });

  it("CRM11–CRM14: Opportunity qualification, Kanban pipeline listing, stage transitions, optimistic version conflict, and archiving", async () => {
    const db = getDb();
    const leadRes = await createLeadFn({
      data: {
        name: "Evan Deal",
        email: `evan-${uid}@example.com`,
        company: "Evan Systems",
        serviceDivision: "Database Engineering",
        estimatedBudgetCents: 1_200_000,
      },
    });
    createdLeadIds.push(leadRes.lead.id);

    // CRM11: Qualify lead -> creates opportunity at Qualified
    const oppRes = await createOpportunityFromLeadFn({
      data: {
        leadId: leadRes.lead.id,
        title: "Evan PG Modernization",
        valueCents: 1_500_000,
        currency: "USD",
        expectedCloseDate: "2020-01-15", // overdue close date for filter test
      },
    });
    const oppId = oppRes.opportunity.id;
    createdOppIds.push(oppId);
    expect(oppRes.opportunity.stage).toBe("Qualified");
    expect(oppRes.opportunity.probability).toBe(25);
    expect(oppRes.opportunity.version).toBe(1);

    // CRM12: Pipeline listing & stage transition
    const boardBefore = await listPipelineOpportunitiesFn({ data: { query: "Evan PG" } });
    expect(boardBefore.items.some((o) => o.id === oppId && o.isCloseDateOverdue)).toBe(true);

    const moved = await transitionOpportunityStageFn({
      data: {
        opportunityId: oppId,
        toStage: "Proposal Sent",
        expectedVersion: 1,
        reason: "Sent technical scope",
      },
    });
    expect(moved.opportunity.stage).toBe("Proposal Sent");
    expect(moved.opportunity.probability).toBe(70);
    expect(moved.opportunity.version).toBe(2);

    // CRM13: Stale optimistic version conflict on stage transition & update
    await expect(
      transitionOpportunityStageFn({
        data: { opportunityId: oppId, toStage: "Negotiation", expectedVersion: 1 },
      }),
    ).rejects.toThrow(/concurrent stage conflict/i);

    await expect(
      updateOpportunityFn({
        data: { opportunityId: oppId, expectedVersion: 1, title: "Stale Title" },
      }),
    ).rejects.toThrow(/concurrent opportunity conflict/i);

    const [unchangedOpp] = await db
      .select()
      .from(crmOpportunities)
      .where(eq(crmOpportunities.id, oppId));
    expect(unchangedOpp?.stage).toBe("Proposal Sent");
    expect(unchangedOpp?.version).toBe(2);

    // CRM14: Overdue filter, update, CSV export, and archive
    const overduePage = await listOpportunitiesPageFn({
      data: { overdueOnly: true, query: "Evan PG" },
    });
    expect(overduePage.items.map((o) => o.id)).toContain(oppId);

    const updatedOpp = await updateOpportunityFn({
      data: {
        opportunityId: oppId,
        expectedVersion: 2,
        stage: "Closed Won",
        expectedCloseDate: "2026-12-30",
      },
    });
    expect(updatedOpp.opportunity.stage).toBe("Closed Won");
    expect(updatedOpp.opportunity.probability).toBe(100);
    expect(updatedOpp.opportunity.version).toBe(3);

    const csvOpp = await exportOpportunitiesCsvFn({ data: { query: "Evan PG" } });
    expect(csvOpp.rowCount).toBe(1);
    expect(csvOpp.csv).toContain("Evan PG Modernization");

    const archived = await archiveOpportunityFn({
      data: { opportunityId: oppId, expectedVersion: 3, archived: true },
    });
    expect(archived.opportunity.archivedAt).not.toBeNull();
  });

  it("CRM15–CRM17: Organizations, Contacts CRUD + linking, Follow-up tasks, and Unified Activity Timeline", async () => {
    // CRM15: Organizations & Contacts CRUD
    const orgRes = await createOrganizationFn({
      data: {
        legalName: `Helios Corp ${uid}`,
        industry: "FinTech",
        website: "https://helios.example.com",
        country: "United States",
      },
    });
    const orgId = orgRes.organization.id;
    createdOrgIds.push(orgId);

    const orgUpdated = await updateOrganizationFn({
      data: {
        organizationId: orgId,
        expectedVersion: 1,
        industry: "Enterprise FinTech",
      },
    });
    expect(orgUpdated.organization.version).toBe(2);
    expect(orgUpdated.organization.industry).toBe("Enterprise FinTech");

    await expect(
      updateOrganizationFn({
        data: { organizationId: orgId, expectedVersion: 1, legalName: "Stale" },
      }),
    ).rejects.toThrow(/conflict/i);

    const contactRes = await createContactFn({
      data: {
        fullName: "Fiona CTO",
        email: `fiona-${uid}@helios.example.com`,
        jobTitle: "CTO",
        organizationId: orgId,
      },
    });
    const contactId = contactRes.contact.id;
    createdContactIds.push(contactId);

    const contactUpdated = await updateContactFn({
      data: { contactId, expectedVersion: 1, phone: "+1-703-555-0101" },
    });
    expect(contactUpdated.contact.version).toBe(2);

    const orgsList = await listOrganizationsPageFn({ data: { query: `Helios Corp ${uid}` } });
    expect(orgsList.items[0]?.contactCount).toBe(1);

    const contactsList = await listContactsPageFn({ data: { organizationId: orgId } });
    expect(contactsList.items[0]?.organizationName).toBe(`Helios Corp ${uid}`);

    // CRM16: Tasks (open, overdue, completed)
    const pastTask = await createCrmTaskFn({
      data: {
        title: `Overdue Follow-up ${uid}`,
        taskType: "Call",
        organizationId: orgId,
        dueAt: "2022-01-01T10:00:00.000Z",
      },
    });
    createdTaskIds.push(pastTask.task.id);

    const overdueTasks = await listActivitiesPageFn({ data: { taskFilter: "overdue" } });
    expect(overdueTasks.tasks.items.some((t) => t.id === pastTask.task.id && t.isOverdue)).toBe(
      true,
    );

    await toggleTaskCompleteFn({ data: { taskId: pastTask.task.id, completed: true } });
    const completedTasks = await listActivitiesPageFn({ data: { taskFilter: "completed" } });
    expect(completedTasks.tasks.items.some((t) => t.id === pastTask.task.id)).toBe(true);

    // CRM17: Unified Activity Timeline (crm_activities + lead_events)
    const leadRes = await createLeadFn({
      data: { name: "Timeline Lead", email: `timeline-${uid}@example.com` },
    });
    createdLeadIds.push(leadRes.lead.id);

    await createCrmActivityFn({
      data: {
        entityType: "organization",
        entityId: orgId,
        activityType: "meeting",
        summary: `Executive architecture workshop ${uid}`,
      },
    });

    const timelineOrg = await listActivitiesPageFn({
      data: { entityType: "organization", entityId: orgId },
    });
    expect(timelineOrg.activities.items.some((a) => a.summary.includes(`workshop ${uid}`))).toBe(
      true,
    );

    const timelineLead = await listActivitiesPageFn({
      data: { entityType: "lead", entityId: leadRes.lead.id },
    });
    expect(timelineLead.activities.items.some((a) => a.sourceTable === "lead_events")).toBe(true);
    expect(timelineLead.activities.items.some((a) => a.sourceTable === "crm_activities")).toBe(
      true,
    );
  });

  it("CRM18–CRM19: Idempotent Lead-to-Client conversion, Client CRUD, and Client Detail with linked proposals/contracts", async () => {
    const db = getDb();
    const orgRes = await createOrganizationFn({
      data: { legalName: `Client Org ${uid}`, industry: "Healthcare" },
    });
    createdOrgIds.push(orgRes.organization.id);

    const leadRes = await createLeadFn({
      data: {
        name: "Grace ClientLead",
        email: `grace-${uid}@example.com`,
        company: `Grace Health ${uid}`,
        phoneOrRole: "+1-555-0188",
        serviceDivision: "Database Engineering",
      },
    });
    createdLeadIds.push(leadRes.lead.id);

    const oppRes = await createOpportunityFromLeadFn({
      data: {
        leadId: leadRes.lead.id,
        title: "Grace HIPAA DB Migration",
        valueCents: 2_000_000,
        organizationId: orgRes.organization.id,
      },
    });
    createdOppIds.push(oppRes.opportunity.id);

    // CRM18: First conversion creates client & links lead + open opportunity
    const conv1 = await convertLeadToClientFn({
      data: { leadId: leadRes.lead.id, organizationId: orgRes.organization.id },
    });
    expect(conv1.alreadyConverted).toBe(false);
    const clientId = conv1.client.id;
    createdClientIds.push(clientId);
    expect(conv1.client.companyName).toBe(`Grace Health ${uid}`);
    expect(conv1.client.organizationId).toBe(orgRes.organization.id);

    // Idempotent repeat conversion returns same client without duplicate
    const conv2 = await convertLeadToClientFn({
      data: { leadId: leadRes.lead.id, organizationId: orgRes.organization.id },
    });
    expect(conv2.alreadyConverted).toBe(true);
    expect(conv2.client.id).toBe(clientId);

    // CRM19: Direct client creation, update with optimistic version check, and detail hydration
    const directClient = await createClientFn({
      data: {
        companyName: `Direct Client ${uid}`,
        contactName: "Henry Direct",
        email: `henry-${uid}@example.com`,
        phone: "+1-555-0177",
        website: "https://direct.example.com",
        industry: "Logistics",
      },
    });
    createdClientIds.push(directClient.client.id);

    const updatedClient = await updateClientFn({
      data: {
        clientId,
        expectedVersion: 1,
        website: "https://gracehealth.example.com",
        notes: "Enterprise SLA active",
      },
    });
    expect(updatedClient.client.version).toBe(2);

    await expect(
      updateClientFn({
        data: { clientId, expectedVersion: 1, notes: "Stale client edit" },
      }),
    ).rejects.toThrow(/conflict/i);

    // Attach synthetic proposal & contract to verify Client Detail aggregation
    const propId = `crm-prop-${uid}`;
    createdProposalIds.push(propId);
    await db.insert(proposals).values({
      id: propId,
      referenceCode: `UDG-PROP-CRM-${uid}`,
      title: "Grace Modernization Quotation",
      clientId,
      opportunityId: oppRes.opportunity.id,
      status: "Approved",
      totalCents: 2_000_000,
    });

    const ctrId = `crm-cli-ctr-${uid}`;
    createdContractIds.push(ctrId);
    await db.insert(contracts).values({
      id: ctrId,
      clientId,
      category: "SOW",
      title: "Grace SOW #1",
      status: "Draft",
    });

    const clientsPage = await listClientsPageFn({ data: { query: `Grace Health ${uid}` } });
    expect(clientsPage.items[0]?.opportunityCount).toBe(1);
    expect(clientsPage.items[0]?.proposalCount).toBe(1);
    expect(clientsPage.items[0]?.contractCount).toBe(1);

    const detail = await getClientDetailFn({ data: { clientId } });
    expect(detail.linkedLead?.id).toBe(leadRes.lead.id);
    expect(detail.organization?.id).toBe(orgRes.organization.id);
    expect(detail.opportunities).toHaveLength(1);
    expect(detail.proposals).toHaveLength(1);
    expect(detail.contracts).toHaveLength(1);
  });

  it("CRM20–CRM22: Forecast vs Closed Won revenue separation, RBAC Viewer masking, and CRM settings", async () => {
    // CRM22: Save custom CRM settings
    const savedSettings = await saveCrmSettingsFn({
      data: {
        ...DEFAULT_CRM_SETTINGS,
        stageProbabilities: {
          ...DEFAULT_CRM_SETTINGS.stageProbabilities,
          Qualified: 30,
        },
        slaLeadResponseHours: 12,
      },
    });
    expect(savedSettings.settings.stageProbabilities["Qualified"]).toBe(30);
    expect(savedSettings.settings.slaLeadResponseHours).toBe(12);

    const loadedSettings = await getCrmSettingsFn();
    expect(loadedSettings.settings.slaLeadResponseHours).toBe(12);

    // Create 3 deals in isolated division: 1 open (Negotiation), 1 Closed Won, 1 Closed Lost
    const isoDiv = `IsoDiv-${uid}`;
    const leadRes = await createLeadFn({
      data: {
        name: "Report Lead",
        email: `rep-${uid}@example.com`,
        serviceDivision: isoDiv,
      },
    });
    createdLeadIds.push(leadRes.lead.id);

    const openOpp = await createOpportunityFromLeadFn({
      data: {
        leadId: leadRes.lead.id,
        title: "Open Forecast Deal",
        valueCents: 1_000_000,
        currency: "USD",
        serviceDivision: isoDiv,
      },
    });
    createdOppIds.push(openOpp.opportunity.id);
    expect(openOpp.opportunity.probability).toBe(30); // picked up from CRM22 settings
    await transitionOpportunityStageFn({
      data: { opportunityId: openOpp.opportunity.id, toStage: "Negotiation", expectedVersion: 1 },
    });

    const wonOpp = await createOpportunityFromLeadFn({
      data: {
        leadId: leadRes.lead.id,
        title: "Recognized Won Deal",
        valueCents: 2_500_000,
        currency: "USD",
        serviceDivision: isoDiv,
      },
    });
    createdOppIds.push(wonOpp.opportunity.id);
    await transitionOpportunityStageFn({
      data: { opportunityId: wonOpp.opportunity.id, toStage: "Closed Won", expectedVersion: 1 },
    });

    const lostOpp = await createOpportunityFromLeadFn({
      data: {
        leadId: leadRes.lead.id,
        title: "Lost Deal",
        valueCents: 500_000,
        currency: "USD",
        serviceDivision: isoDiv,
      },
    });
    createdOppIds.push(lostOpp.opportunity.id);
    await transitionOpportunityStageFn({
      data: {
        opportunityId: lostOpp.opportunity.id,
        toStage: "Closed Lost",
        expectedVersion: 1,
        reason: "Budget freeze",
      },
    });

    // CRM20: Verify forecasted pipeline is strictly separated from closed won & closed lost
    const reportsRes = await getCrmReportsFn({ data: { serviceDivision: isoDiv } });
    expect(reportsRes.reports.forecastedPipelineByCurrency["USD"]).toEqual({
      rawPipelineCents: 1_000_000,
      weightedForecastCents: 850_000, // Negotiation default 85%
      dealCount: 1,
    });
    expect(reportsRes.reports.closedWonByCurrency["USD"]).toEqual({
      recognizedRevenueCents: 2_500_000,
      dealCount: 1,
    });
    expect(reportsRes.reports.closedLostByCurrency["USD"]).toEqual({
      lostValueCents: 500_000,
      dealCount: 1,
    });

    // Direct repository call with scopedUserId
    const directReports = await getCrmReports({
      serviceDivision: isoDiv,
      scopedUserId: adminUserId,
    });
    expect(directReports.closedWonByCurrency["USD"]?.recognizedRevenueCents).toBe(2_500_000);

    // CRM21: Viewer role receives masked monetary fields and is blocked from mutations; Content Editor blocked entirely
    setSessionToken(viewerToken);
    const viewerOverview = await getCrmOverviewFn();
    expect(viewerOverview.metrics.pipelineByCurrency).toEqual({});
    expect(viewerOverview.metrics.wonByCurrency).toEqual({});
    expect(viewerOverview.leads.every((l) => l.estimatedBudgetCents === null)).toBe(true);
    expect(viewerOverview.opportunities.every((o) => o.valueCents === null)).toBe(true);

    const viewerReports = await getCrmReportsFn({ data: { serviceDivision: isoDiv } });
    expect(viewerReports.reports.forecastedPipelineByCurrency).toEqual({});
    expect(viewerReports.reports.closedWonByCurrency).toEqual({});
    expect(viewerReports.reports.byStage.every((s) => s.rawValueCents === null)).toBe(true);

    await expect(
      createLeadFn({ data: { name: "Blocked", email: "blocked@example.com" } }),
    ).rejects.toThrow(/Forbidden/i);
    await expect(
      transitionOpportunityStageFn({
        data: { opportunityId: openOpp.opportunity.id, toStage: "Closed Won", expectedVersion: 2 },
      }),
    ).rejects.toThrow(/Forbidden/i);
    await expect(exportFilteredLeadsCsvFn({ data: {} })).rejects.toThrow(/Forbidden/i);

    // Lead Manager cannot edit CRM settings
    setSessionToken(leadMgrToken);
    await expect(saveCrmSettingsFn({ data: DEFAULT_CRM_SETTINGS })).rejects.toThrow(/Forbidden/i);

    // Content Editor cannot read CRM leads
    setSessionToken(editorToken);
    await expect(getCrmOverviewFn()).rejects.toThrow(/Forbidden/i);
  });

  it("CRM23–CRM24: Chatbot lead capture deduplication, public lead submission, notifications, and audit logs", async () => {
    const db = getDb();
    const chatEmail = `chatbot-${uid}@example.com`;

    // CRM23: First chatbot capture creates lead + notification
    const cb1 = await saveChatbotLead(
      {
        name: "Ivy Chatbot",
        email: chatEmail,
        company: "Ivy Analytics",
        phone: "555-0122",
        serviceInterest: "AI Workflow Engineering",
        message: "Looking for RAG pipeline",
        consentGiven: true,
      },
      db,
    );
    expect(cb1.deduplicated).toBe(false);
    createdLeadIds.push(cb1.leadId);

    // Second chatbot capture with same email deduplicates to existing lead
    const cb2 = await saveChatbotLead(
      {
        name: "Ivy Chatbot",
        email: chatEmail.toUpperCase(),
        company: "Ivy Analytics",
        serviceInterest: "Database Performance",
        message: "Follow-up message",
        consentGiven: true,
      },
      db,
    );
    expect(cb2.deduplicated).toBe(true);
    expect(cb2.leadId).toBe(cb1.leadId);

    // CRM24: Public lead submission + notification + mark read + audit log listing
    const pubLeadId = `pub-lead-${uid}`;
    createdLeadIds.push(pubLeadId);
    await submitPublicLead(
      {
        id: pubLeadId,
        title: "Jack Public",
        subtitle: "Jack Labs",
        category: "Cloud Solutions",
        status: "New",
        content: "Public contact form inquiry",
        date: "Dec 25, 2026",
        image: "",
        email: `jack-${uid}@example.com`,
        role: "VP Engineering",
        source: "Website Form",
      },
      db,
    );
    await notifyCrmLeadCreated(
      {
        leadId: pubLeadId,
        name: "Jack Public",
        email: `jack-${uid}@example.com`,
        company: "Jack Labs",
        serviceInterest: "Cloud Solutions",
        source: "Website Form",
      },
      db,
    );

    const notifRes = await listNotifications(25, db);
    expect(notifRes.unreadCount).toBeGreaterThanOrEqual(1);
    const createdNotif = notifRes.items.find((n) => n.linkUrl.includes(pubLeadId));
    expect(createdNotif).toBeDefined();
    if (createdNotif) {
      await markNotificationRead(createdNotif.id, db);
    }

    const audits = await listAuditLogs({ limit: 25 }, db);
    expect(Array.isArray(audits)).toBe(true);
    expect(audits.length).toBeGreaterThanOrEqual(1);
  });
});

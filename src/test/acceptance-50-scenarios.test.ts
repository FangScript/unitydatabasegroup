import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import pg from "pg";
import type { PoolClient } from "pg";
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
  setCookie: (name: string, value: string) => {
    mockCookies.set(name, value);
  },
  deleteCookie: (name: string) => {
    mockCookies.delete(name);
  },
  getRequestHeader: (name: string) => {
    if (name.toLowerCase() === "cookie") {
      return Array.from(mockCookies.entries())
        .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
        .join("; ");
    }
    return undefined;
  },
}));

import { closeDbPool, getDb, getPgPool } from "@/db/client.server";
import { authenticateAdmin, clearRateLimit, hashPassword } from "@/db/repositories/auth.repository";
import {
  addClientPortalTicketReply,
  createClientPortalUser,
  createClientSession,
  getClientPortalSessionContext,
} from "@/db/repositories/client-portal.repository";
import {
  computeInvoiceTotals,
  getFinanceReportData,
  updateInvoiceStatus,
} from "@/db/repositories/finance.repository";
import {
  createLeaveRequest,
  listEmployees,
  recordAttendance,
} from "@/db/repositories/hr.repository";
import {
  createDeliverable,
  createProject,
  createProjectTask,
  updateDeliverable,
} from "@/db/repositories/projects.repository";
import { computeSlaDueAt, getTicketDetail } from "@/db/repositories/support.repository";
import {
  adminUsers,
  auditLogs,
  candidates,
  clients,
  clientSessions,
  clientUsers,
  contracts,
  crmOpportunities,
  crmOrganizations,
  crmTasks,
  expenses,
  hiringCases,
  hiringEvents,
  hiringMail,
  invoices,
  jobApplications,
  jobPostings,
  leads,
  notifications,
  payments,
  personnel,
  projectDeliverables,
  projectMembers,
  projectMilestones,
  projectTasks,
  projects,
  proposals,
  supportTickets,
  timeEntries,
} from "@/db/schema";
import { submitLeadFn } from "@/lib/cms";
import {
  CMS_PG_CHANNEL,
  closeCmsEventsListener,
  emitCmsUpdateAndWait,
  ensurePgCmsListener,
  getCmsInstanceId,
  isPublicSafeEvent,
  subscribeCmsUpdates,
  type CmsEventPayload,
} from "@/lib/cms-events.server";
import { convertLeadToClientFn, createOpportunityFromLeadFn } from "@/lib/crm-admin";
import {
  getBusinessIntelligenceFn,
  getCalendarEventsFn,
  getMyTasksFn,
  quickToggleCrmTaskFn,
} from "@/lib/enterprise-workspace";
import {
  createInvoiceFn,
  downloadInvoicePdfFn,
  createInvoiceFromProjectTimeFn,
  createInvoiceFromSourceFn,
  getFinanceWorkspaceFn,
  recordExpenseFn,
  recordPaymentFn,
  reviewExpenseFn,
  updateDraftInvoiceFn,
  updateInvoiceStatusFn,
} from "@/lib/finance-admin";
import {
  createEmployeeDocumentFn,
  createLeaveRequestFn,
  getHrWorkspaceFn,
  listEmployeeDocumentsFn,
  recordAttendanceFn,
  reviewLeaveRequestFn,
  updateEmployeeProfileFn,
} from "@/lib/hr-admin";
import { generateBiBriefingFn, screenHiringCaseFn, triageSupportTicketFn } from "@/lib/internal-ai";
import {
  addPortalMembershipFn,
  createPortalAdminUserFn,
  createPortalTicketFn,
  getPortalDashboardFn,
  getPortalInvoiceDetailFn,
  getPortalSessionFn,
  logoutClientPortalFn,
  getPortalTicketDetailFn,
  listPortalAdminWorkspaceFn,
  loginClientPortalFn,
  removePortalMembershipFn,
  replyPortalTicketFn,
  resetPortalUserPasswordFn,
  reviewPortalDeliverableFn,
  switchPortalClientFn,
  updatePortalUserStatusFn,
} from "@/lib/portal-server";
import {
  addProjectMemberFn,
  approveTimeEntryFn,
  createDeliverableFn,
  createMilestoneFn,
  createProjectFn,
  createProjectFromSourceFn,
  createProjectTaskFn,
  getProjectDetailFn,
  getProjectsWorkspaceFn,
  logTimeEntryFn,
  removeProjectMemberFn,
  updateDeliverableFn,
  updateMilestoneStatusFn,
  updateProjectDetailsFn,
  updateProjectStatusFn,
  updateProjectTaskFn,
  updateTaskStatusFn,
} from "@/lib/projects-admin";
import { createProposalFn, transitionProposalFn } from "@/lib/proposals-admin";
import {
  addSupportMessageFn,
  assignSupportTicketFn,
  createSupportTicketFn,
  getSupportTicketDetailFn,
  getSupportWorkspaceFn,
  updateSupportTicketStatusFn,
} from "@/lib/support-admin";
import { operate } from "@/server/hiring";

const HAS_TEST_DB = Boolean(process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"]);

function getTestDbUrl(): string {
  return (process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"] || "").trim();
}

describe.skipIf(!HAS_TEST_DB)(
  "Milestone E — 50 Enterprise Acceptance Scenarios (PostgreSQL 16.16)",
  () => {
    const uid = crypto.randomBytes(4).toString("hex");
    const superId = `acc-super-${uid}`;
    const superEmail = `acc-super-${uid}@unity.test`;
    const adminId = `acc-admin-${uid}`;
    const adminEmail = `acc-admin-${uid}@unity.test`;
    const leadMgrId = `acc-lm-${uid}`;
    const leadMgrEmail = `acc-lm-${uid}@unity.test`;
    const viewerId = `acc-view-${uid}`;
    const viewerEmail = `acc-view-${uid}@unity.test`;

    const clientAId = `acc-cli-a-${uid}`;
    const clientBId = `acc-cli-b-${uid}`;
    const clientCId = `acc-cli-c-${uid}`;
    const orgAId = `acc-org-a-${uid}`;

    const baseJobId = `acc-job-${uid}`;
    const baseAppId = `acc-app-${uid}`;
    const baseContractId = `acc-ctr-${uid}`;

    let superToken = "";
    let adminToken = "";
    let leadMgrToken = "";
    let viewerToken = "";

    const cleanupProjectIds: string[] = [];
    const cleanupInvoiceIds: string[] = [];
    const cleanupExpenseIds: string[] = [];
    const cleanupTicketIds: string[] = [];
    const cleanupPortalUserIds: string[] = [];
    const cleanupProposalIds: string[] = [];
    const cleanupContractIds: string[] = [baseContractId];
    const cleanupClientIds: string[] = [clientAId, clientBId, clientCId];
    const cleanupOrgIds: string[] = [orgAId];
    const cleanupLeadIds: string[] = [];
    const cleanupOppIds: string[] = [];
    const cleanupCrmTaskIds: string[] = [];
    const cleanupJobIds: string[] = [baseJobId];
    const cleanupAppIds: string[] = [baseAppId];
    const cleanupCandidateEmails: string[] = [`acc-hr-${uid}@example.com`];

    function setAdminCookie(token: string) {
      mockCookies.clear();
      if (token) mockCookies.set("unity_admin_session", token);
    }

    function setClientCookie(token: string) {
      mockCookies.clear();
      if (token) mockCookies.set("unity_client_session", token);
    }

    beforeAll(async () => {
      if (!process.env["DATABASE_URL"] && process.env["TEST_DATABASE_URL"]) {
        process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
      }
      const db = getDb();
      const pass = "AcceptanceStrong!2026";
      const passwordHash = hashPassword(pass);

      await db.insert(adminUsers).values([
        {
          id: superId,
          name: "Acceptance Super Admin",
          email: superEmail,
          role: "Super Admin",
          status: "Active",
          passwordHash,
        },
        {
          id: adminId,
          name: "Acceptance Administrator",
          email: adminEmail,
          role: "Administrator",
          status: "Active",
          passwordHash,
        },
        {
          id: leadMgrId,
          name: "Acceptance Lead Manager",
          email: leadMgrEmail,
          role: "Lead Manager",
          status: "Active",
          passwordHash,
        },
        {
          id: viewerId,
          name: "Acceptance Viewer",
          email: viewerEmail,
          role: "Viewer",
          status: "Active",
          passwordHash,
        },
      ]);

      for (const email of [superEmail, adminEmail, leadMgrEmail, viewerEmail]) {
        clearRateLimit(`${email}|unknown`);
      }

      const [sAuth, aAuth, lAuth, vAuth] = await Promise.all([
        authenticateAdmin(superEmail, pass, {}, db),
        authenticateAdmin(adminEmail, pass, {}, db),
        authenticateAdmin(leadMgrEmail, pass, {}, db),
        authenticateAdmin(viewerEmail, pass, {}, db),
      ]);
      if (!sAuth.ok || !aAuth.ok || !lAuth.ok || !vAuth.ok) {
        throw new Error("Failed to authenticate acceptance test users.");
      }
      superToken = sAuth.token;
      adminToken = aAuth.token;
      leadMgrToken = lAuth.token;
      viewerToken = vAuth.token;

      await db.insert(crmOrganizations).values({
        id: orgAId,
        legalName: `Acceptance Alpha Corp ${uid}`,
        industry: "Enterprise Data",
      });

      await db.insert(clients).values([
        {
          id: clientAId,
          companyName: `Acceptance Alpha ${uid}`,
          contactName: "Alice Alpha",
          email: `alpha-${uid}@example.com`,
          organizationId: orgAId,
        },
        {
          id: clientBId,
          companyName: `Acceptance Beta ${uid}`,
          contactName: "Bob Beta",
          email: `beta-${uid}@example.com`,
        },
        {
          id: clientCId,
          companyName: `Acceptance Gamma ${uid}`,
          contactName: "Cara Gamma",
          email: `gamma-${uid}@example.com`,
        },
      ]);

      await db.insert(jobPostings).values({
        id: baseJobId,
        title: `Acceptance DBA ${uid}`,
        category: "Database Engineering",
        status: "Published",
        content: "PostgreSQL 16 administration, HA, replication, and tuning.",
      });
      await db.insert(jobApplications).values({
        id: baseAppId,
        jobId: baseJobId,
        jobTitle: `Acceptance DBA ${uid}`,
        candidateName: `Morgan HR ${uid}`,
        candidateEmail: `acc-hr-${uid}@example.com`,
        status: "New",
      });
      await db.insert(contracts).values({
        id: baseContractId,
        category: "Employment Agreement",
        title: `Acceptance Employment ${uid}`,
        status: "Signed",
      });
      await db
        .update(hiringCases)
        .set({ recruiter: superId, contract: baseContractId })
        .where(eq(hiringCases.application, baseAppId));
      await db.insert(personnel).values({
        application: baseAppId,
        contract: baseContractId,
        manager: "VP Data Engineering",
        start: "2026-01-10",
        engagement: "Full-time",
        tasks: ["Security Training", "Cluster Access"],
        status: "Active",
      });
    });

    beforeEach(() => {
      setAdminCookie(superToken);
    });

    afterAll(async () => {
      const db = getDb();
      try {
        if (cleanupCrmTaskIds.length > 0) {
          await db.delete(crmTasks).where(inArray(crmTasks.id, cleanupCrmTaskIds));
        }
        if (cleanupTicketIds.length > 0) {
          await db.delete(supportTickets).where(inArray(supportTickets.id, cleanupTicketIds));
        }
        if (cleanupInvoiceIds.length > 0) {
          await db.delete(payments).where(inArray(payments.invoiceId, cleanupInvoiceIds));
          await db.delete(invoices).where(inArray(invoices.id, cleanupInvoiceIds));
        }
        if (cleanupExpenseIds.length > 0) {
          await db.delete(expenses).where(inArray(expenses.id, cleanupExpenseIds));
        }
        if (cleanupProjectIds.length > 0) {
          await db.delete(projects).where(inArray(projects.id, cleanupProjectIds));
        }
        if (cleanupProposalIds.length > 0) {
          await db.delete(proposals).where(inArray(proposals.id, cleanupProposalIds));
        }
        if (cleanupPortalUserIds.length > 0) {
          await db
            .delete(clientSessions)
            .where(inArray(clientSessions.clientUserId, cleanupPortalUserIds));
          await db.delete(clientUsers).where(inArray(clientUsers.id, cleanupPortalUserIds));
        }
        if (cleanupOppIds.length > 0) {
          await db.delete(crmOpportunities).where(inArray(crmOpportunities.id, cleanupOppIds));
        }
        if (cleanupLeadIds.length > 0) {
          await db.delete(leads).where(inArray(leads.id, cleanupLeadIds));
        }
        if (cleanupAppIds.length > 0) {
          await db.delete(personnel).where(inArray(personnel.application, cleanupAppIds));
          await db.delete(hiringMail).where(inArray(hiringMail.application, cleanupAppIds));
          await db.delete(hiringEvents).where(inArray(hiringEvents.application, cleanupAppIds));
          await db.delete(hiringCases).where(inArray(hiringCases.application, cleanupAppIds));
        }
        if (cleanupContractIds.length > 0) {
          await db.delete(contracts).where(inArray(contracts.id, cleanupContractIds));
        }
        if (cleanupCandidateEmails.length > 0) {
          await db.delete(candidates).where(inArray(candidates.email, cleanupCandidateEmails));
        }
        if (cleanupAppIds.length > 0) {
          await db.delete(jobApplications).where(inArray(jobApplications.id, cleanupAppIds));
        }
        if (cleanupJobIds.length > 0) {
          await db.delete(jobPostings).where(inArray(jobPostings.id, cleanupJobIds));
        }
        if (cleanupClientIds.length > 0) {
          await db.delete(clients).where(inArray(clients.id, cleanupClientIds));
        }
        if (cleanupOrgIds.length > 0) {
          await db.delete(crmOrganizations).where(inArray(crmOrganizations.id, cleanupOrgIds));
        }
        await db
          .delete(notifications)
          .where(inArray(notifications.title, [`New inquiry from INT01 Lead ${uid}`]));
        await db
          .delete(auditLogs)
          .where(inArray(auditLogs.actorUserId, [superId, adminId, leadMgrId, viewerId]));
        await db
          .delete(adminUsers)
          .where(inArray(adminUsers.id, [superId, adminId, leadMgrId, viewerId]));
      } finally {
        await closeCmsEventsListener();
        await closeDbPool();
      }
    });

    // =========================================================================
    // 5.1 PROJECT MANAGEMENT (PRJ01-PRJ10)
    // =========================================================================

    it("PRJ01: Create project linked to client & manager with budget/dates + PRJ-ref & audit log", async () => {
      const res = await createProjectFn({
        data: {
          name: `PRJ01 Core Migration ${uid}`,
          clientId: clientAId,
          organizationId: orgAId,
          managerUserId: adminId,
          serviceDivision: "Database & Cloud",
          priority: "High",
          currency: "USD",
          budgetCents: 4_500_000,
          startDate: "2026-12-01",
          targetDate: "2027-03-01",
        },
      });
      cleanupProjectIds.push(res.project.id);

      expect(res.ok).toBe(true);
      expect(res.project.referenceCode).toMatch(/^PRJ-\d+$/);
      expect(res.project.clientId).toBe(clientAId);
      expect(res.project.managerUserId).toBe(adminId);
      expect(res.project.budgetCents).toBe(4_500_000);

      const db = getDb();
      const [row] = await db.select().from(projects).where(eq(projects.id, res.project.id));
      expect(row?.name).toBe(`PRJ01 Core Migration ${uid}`);

      const logs = await db
        .select()
        .from(auditLogs)
        .where(
          and(eq(auditLogs.entityId, res.project.id), eq(auditLogs.action, "project.created")),
        );
      expect(logs).toHaveLength(1);
    });

    it("PRJ02: Transition project status (Planning -> Active -> Completed) with optimistic locking", async () => {
      const created = await createProjectFn({
        data: { name: `PRJ02 Lifecycle ${uid}`, clientId: clientAId },
      });
      cleanupProjectIds.push(created.project.id);

      const active = await updateProjectStatusFn({
        data: {
          id: created.project.id,
          expectedVersion: created.project.version,
          nextStatus: "Active",
        },
      });
      expect(active.project.status).toBe("Active");
      expect(active.project.version).toBe(created.project.version + 1);

      // Stale version fails without overwriting
      await expect(
        updateProjectStatusFn({
          data: {
            id: created.project.id,
            expectedVersion: created.project.version,
            nextStatus: "On Hold",
          },
        }),
      ).rejects.toThrow(/conflict/i);

      const completed = await updateProjectStatusFn({
        data: {
          id: created.project.id,
          expectedVersion: active.project.version,
          nextStatus: "Completed",
        },
      });
      expect(completed.project.status).toBe("Completed");
      expect(completed.project.completedAt).not.toBeNull();
    });

    it("PRJ03: Update project health (On Track -> At Risk), targetDate & budget via updateProjectDetailsFn with RBAC", async () => {
      const created = await createProjectFn({
        data: { name: `PRJ03 Health ${uid}`, clientId: clientAId, budgetCents: 1_000_000 },
      });
      cleanupProjectIds.push(created.project.id);

      setAdminCookie(viewerToken);
      await expect(
        updateProjectDetailsFn({
          data: {
            id: created.project.id,
            expectedVersion: created.project.version,
            health: "At Risk",
          },
        }),
      ).rejects.toThrow(/Forbidden: requires projects:manage/);

      setAdminCookie(adminToken);
      const updated = await updateProjectDetailsFn({
        data: {
          id: created.project.id,
          expectedVersion: created.project.version,
          health: "At Risk",
          targetDate: "2027-04-15",
          budgetCents: 1_750_000,
          managerUserId: superId,
          description: "Scope expanded for multi-region failover",
        },
      });
      expect(updated.project.health).toBe("At Risk");
      expect(updated.project.targetDate).toBe("2027-04-15");
      expect(updated.project.budgetCents).toBe(1_750_000);
      expect(updated.project.version).toBe(created.project.version + 1);

      await expect(
        updateProjectDetailsFn({
          data: {
            id: created.project.id,
            expectedVersion: created.project.version,
            health: "Critical",
          },
        }),
      ).rejects.toThrow(/conflict/i);
    });

    it("PRJ04: Add & remove project team members (staff + HR personnel) with allocation %", async () => {
      const created = await createProjectFn({
        data: { name: `PRJ04 Roster ${uid}`, clientId: clientAId },
      });
      cleanupProjectIds.push(created.project.id);

      const staffMember = await addProjectMemberFn({
        data: {
          projectId: created.project.id,
          adminUserId: adminId,
          memberRole: "Tech Lead",
          allocationPct: 50,
        },
      });
      const hrMember = await addProjectMemberFn({
        data: {
          projectId: created.project.id,
          personnelId: baseAppId,
          memberRole: "DBA Specialist",
          allocationPct: 100,
        },
      });

      const detail1 = await getProjectDetailFn({ data: { projectId: created.project.id } });
      expect(detail1.detail.members).toHaveLength(2);
      expect(
        detail1.detail.members.find((m) => m.id === staffMember.member.id)?.allocationPct,
      ).toBe(50);
      expect(detail1.detail.members.find((m) => m.id === hrMember.member.id)?.personnelId).toBe(
        baseAppId,
      );

      await removeProjectMemberFn({
        data: { projectId: created.project.id, memberId: staffMember.member.id },
      });

      const detail2 = await getProjectDetailFn({ data: { projectId: created.project.id } });
      expect(detail2.detail.members).toHaveLength(1);
      expect(detail2.detail.members[0]?.id).toBe(hrMember.member.id);
    });

    it("PRJ05: Create milestone & transition Pending -> In Progress -> Completed sets/clears completedAt", async () => {
      const created = await createProjectFn({
        data: { name: `PRJ05 Milestones ${uid}`, clientId: clientAId },
      });
      cleanupProjectIds.push(created.project.id);

      const ms = await createMilestoneFn({
        data: { projectId: created.project.id, title: "Cutover Rehearsal", dueDate: "2027-01-15" },
      });
      expect(ms.milestone.status).toBe("Pending");
      expect(ms.milestone.completedAt).toBeNull();

      const inProg = await updateMilestoneStatusFn({
        data: { id: ms.milestone.id, nextStatus: "In Progress" },
      });
      expect(inProg.milestone.status).toBe("In Progress");
      expect(inProg.milestone.completedAt).toBeNull();

      const done = await updateMilestoneStatusFn({
        data: { id: ms.milestone.id, nextStatus: "Completed" },
      });
      expect(done.milestone.status).toBe("Completed");
      expect(done.milestone.completedAt).not.toBeNull();

      const reverted = await updateMilestoneStatusFn({
        data: { id: ms.milestone.id, nextStatus: "In Progress" },
      });
      expect(reverted.milestone.completedAt).toBeNull();
    });

    it("PRJ06: Create task + subtask (parentTaskId) linked to milestone; reject cross-project milestone/parent", async () => {
      const p1 = await createProjectFn({ data: { name: `PRJ06 A ${uid}`, clientId: clientAId } });
      const p2 = await createProjectFn({ data: { name: `PRJ06 B ${uid}`, clientId: clientBId } });
      cleanupProjectIds.push(p1.project.id, p2.project.id);

      const ms1 = await createMilestoneFn({
        data: { projectId: p1.project.id, title: "Milestone 1" },
      });
      const ms2 = await createMilestoneFn({
        data: { projectId: p2.project.id, title: "Milestone 2" },
      });

      const parentTask = await createProjectTaskFn({
        data: {
          projectId: p1.project.id,
          milestoneId: ms1.milestone.id,
          title: "Parent Architecture Task",
          estimatedMinutes: 240,
        },
      });
      const childTask = await createProjectTaskFn({
        data: {
          projectId: p1.project.id,
          milestoneId: ms1.milestone.id,
          parentTaskId: parentTask.task.id,
          title: "Subtask: Benchmark pgbench",
          estimatedMinutes: 60,
        },
      });
      expect(childTask.task.parentTaskId).toBe(parentTask.task.id);

      // Reject cross-project milestone and cross-project parentTaskId
      await expect(
        createProjectTaskFn({
          data: { projectId: p1.project.id, milestoneId: ms2.milestone.id, title: "Bad MS" },
        }),
      ).rejects.toThrow(/Milestone does not belong to the specified project/);

      await expect(
        createProjectTaskFn({
          data: {
            projectId: p2.project.id,
            parentTaskId: parentTask.task.id,
            title: "Bad Parent",
          },
        }),
      ).rejects.toThrow(/Parent task does not belong to the specified project/);
    });

    it("PRJ07: Drag/update Kanban task status & edit task details with optimistic lock", async () => {
      const p = await createProjectFn({
        data: { name: `PRJ07 Kanban ${uid}`, clientId: clientAId },
      });
      cleanupProjectIds.push(p.project.id);

      const taskRes = await createProjectTaskFn({
        data: { projectId: p.project.id, title: "Configure pgBackRest" },
      });

      const moved = await updateTaskStatusFn({
        data: {
          id: taskRes.task.id,
          expectedVersion: taskRes.task.version,
          nextStatus: "In Progress",
        },
      });
      expect(moved.task.status).toBe("In Progress");

      // Stale version fails
      await expect(
        updateTaskStatusFn({
          data: {
            id: taskRes.task.id,
            expectedVersion: taskRes.task.version,
            nextStatus: "Done",
          },
        }),
      ).rejects.toThrow(/conflict/i);

      const edited = await updateProjectTaskFn({
        data: {
          id: taskRes.task.id,
          expectedVersion: moved.task.version,
          title: "Configure pgBackRest + S3 Stanza",
          priority: "Urgent",
          status: "Done",
        },
      });
      expect(edited.task.title).toBe("Configure pgBackRest + S3 Stanza");
      expect(edited.task.status).toBe("Done");
      expect(edited.task.completedAt).not.toBeNull();
      expect(edited.task.version).toBe(moved.task.version + 1);
    });

    it("PRJ08: Log billable & non-billable time entries and rollup actualMinutes on task", async () => {
      const p1 = await createProjectFn({ data: { name: `PRJ08 A ${uid}`, clientId: clientAId } });
      const p2 = await createProjectFn({ data: { name: `PRJ08 B ${uid}`, clientId: clientBId } });
      cleanupProjectIds.push(p1.project.id, p2.project.id);

      const t1 = await createProjectTaskFn({
        data: { projectId: p1.project.id, title: "Index Analysis" },
      });
      const t2 = await createProjectTaskFn({
        data: { projectId: p2.project.id, title: "Other Project Task" },
      });

      await logTimeEntryFn({
        data: {
          projectId: p1.project.id,
          taskId: t1.task.id,
          workDate: "2026-12-26",
          durationMinutes: 90,
          isBillable: true,
          description: "EXPLAIN ANALYZE sweep",
        },
      });
      await logTimeEntryFn({
        data: {
          projectId: p1.project.id,
          taskId: t1.task.id,
          workDate: "2026-12-26",
          durationMinutes: 30,
          isBillable: false,
          description: "Internal sync",
        },
      });

      const detail = await getProjectDetailFn({ data: { projectId: p1.project.id } });
      const updatedTask = detail.detail.tasks.find((t) => t.id === t1.task.id);
      expect(updatedTask?.actualMinutes).toBe(120);
      expect(detail.detail.timeEntries).toHaveLength(2);

      // Cross-project task rejected
      await expect(
        logTimeEntryFn({
          data: {
            projectId: p1.project.id,
            taskId: t2.task.id,
            workDate: "2026-12-26",
            durationMinutes: 45,
          },
        }),
      ).rejects.toThrow(/Task does not belong to the specified project/);

      // Non-positive minutes rejected by Zod
      await expect(
        logTimeEntryFn({
          data: {
            projectId: p1.project.id,
            workDate: "2026-12-26",
            durationMinutes: 0,
          },
        }),
      ).rejects.toThrow();
    });

    it("PRJ09: Approve/reject time entry (time:approve vs time:write RBAC separation)", async () => {
      const p = await createProjectFn({
        data: { name: `PRJ09 Time RBAC ${uid}`, clientId: clientAId },
      });
      cleanupProjectIds.push(p.project.id);

      const entry = await logTimeEntryFn({
        data: {
          projectId: p.project.id,
          workDate: "2026-12-26",
          durationMinutes: 120,
          isBillable: true,
        },
      });

      setAdminCookie(viewerToken);
      await expect(
        approveTimeEntryFn({ data: { id: entry.timeEntry.id, decision: "Approved" } }),
      ).rejects.toThrow(/Forbidden: requires time:approve/);

      setAdminCookie(adminToken);
      const approved = await approveTimeEntryFn({
        data: { id: entry.timeEntry.id, decision: "Approved" },
      });
      expect(approved.timeEntry.status).toBe("Approved");
      expect(approved.timeEntry.approvedBy).toBe(adminId);

      const rejected = await approveTimeEntryFn({
        data: { id: entry.timeEntry.id, decision: "Rejected" },
      });
      expect(rejected.timeEntry.status).toBe("Rejected");
    });

    it("PRJ10: Create deliverable, toggle clientVisible, approve, and verify currency-scoped profitability rollup", async () => {
      const p = await createProjectFn({
        data: {
          name: `PRJ10 Financials ${uid}`,
          clientId: clientAId,
          currency: "USD",
          budgetCents: 1_000_000,
        },
      });
      cleanupProjectIds.push(p.project.id);

      const deliv = await createDeliverableFn({
        data: { projectId: p.project.id, title: "Runbook v1", clientVisible: false },
      });
      expect(deliv.deliverable.clientVisible).toBe(false);

      const approvedDeliv = await updateDeliverableFn({
        data: {
          id: deliv.deliverable.id,
          status: "Approved",
          clientVisible: true,
          feedback: "Approved for portal release",
        },
      });
      expect(approvedDeliv.deliverable.clientVisible).toBe(true);
      expect(approvedDeliv.deliverable.approvedAt).not.toBeNull();

      // Seed USD active invoice (paid partially), USD Void invoice (excluded), and EUR invoice (excluded)
      const usdInv = await createInvoiceFn({
        data: {
          title: `PRJ10 Active USD ${uid}`,
          clientId: clientAId,
          projectId: p.project.id,
          currency: "USD",
          items: [{ description: "Milestone 1", quantity: 1, unitPriceCents: 600_000 }],
        },
      });
      const voidInv = await createInvoiceFn({
        data: {
          title: `PRJ10 Void USD ${uid}`,
          clientId: clientAId,
          projectId: p.project.id,
          currency: "USD",
          items: [{ description: "Voided", quantity: 1, unitPriceCents: 900_000 }],
        },
      });
      const eurInv = await createInvoiceFn({
        data: {
          title: `PRJ10 EUR ${uid}`,
          clientId: clientAId,
          projectId: p.project.id,
          currency: "EUR",
          items: [{ description: "Foreign currency", quantity: 1, unitPriceCents: 500_000 }],
        },
      });
      cleanupInvoiceIds.push(usdInv.invoice.id, voidInv.invoice.id, eurInv.invoice.id);

      await recordPaymentFn({ data: { invoiceId: usdInv.invoice.id, amountCents: 450_000 } });
      await updateInvoiceStatusFn({
        data: {
          id: voidInv.invoice.id,
          expectedVersion: voidInv.invoice.version,
          nextStatus: "Void",
        },
      });

      const expApproved = await recordExpenseFn({
        data: {
          projectId: p.project.id,
          description: "Approved Cloud Cost",
          currency: "USD",
          amountCents: 120_000,
          incurredDate: "2026-12-26",
        },
      });
      const expPending = await recordExpenseFn({
        data: {
          projectId: p.project.id,
          description: "Pending Cost",
          currency: "USD",
          amountCents: 50_000,
          incurredDate: "2026-12-26",
        },
      });
      const expEur = await recordExpenseFn({
        data: {
          projectId: p.project.id,
          description: "EUR Cost",
          currency: "EUR",
          amountCents: 80_000,
          incurredDate: "2026-12-26",
        },
      });
      cleanupExpenseIds.push(expApproved.expense.id, expPending.expense.id, expEur.expense.id);
      await reviewExpenseFn({ data: { id: expApproved.expense.id, decision: "Approved" } });
      await reviewExpenseFn({ data: { id: expEur.expense.id, decision: "Approved" } });

      const detail = await getProjectDetailFn({ data: { projectId: p.project.id } });
      expect(detail.detail.financials.currency).toBe("USD");
      expect(detail.detail.financials.invoicedCents).toBe(600_000);
      expect(detail.detail.financials.collectedCents).toBe(450_000);
      expect(detail.detail.financials.approvedExpensesCents).toBe(120_000);
      expect(detail.detail.financials.budgetRemainingCents).toBe(880_000);
      expect(detail.detail.financials.marginCents).toBe(330_000);
    });

    // =========================================================================
    // 5.2 FINANCE & ACCOUNTING (FIN01-FIN10)
    // =========================================================================

    it("FIN01: Create draft invoice with multi-line items, discount & tax bps in exact integer cents", async () => {
      const totals = computeInvoiceTotals(
        [
          { quantity: 2, unitPriceCents: 150_000 },
          { quantity: 3, unitPriceCents: 25_000 },
        ],
        25_000,
        825,
      );
      expect(totals).toEqual({
        subtotalCents: 375_000,
        discountCents: 25_000,
        taxCents: 28_875,
        totalCents: 378_875,
      });

      const res = await createInvoiceFn({
        data: {
          title: `FIN01 Multi-line ${uid}`,
          clientId: clientAId,
          currency: "USD",
          discountCents: 25_000,
          taxRateBps: 825,
          items: [
            { description: "Architecture", quantity: 2, unitPriceCents: 150_000 },
            { description: "Tuning Hours", quantity: 3, unitPriceCents: 25_000 },
          ],
        },
      });
      cleanupInvoiceIds.push(res.invoice.id);

      expect(res.invoice.referenceCode).toMatch(/^INV-\d+$/);
      expect(res.invoice.status).toBe("Draft");
      expect(res.invoice.totalCents).toBe(378_875);
      const download = () => downloadInvoicePdfFn({ data: { invoiceId: res.invoice.id } });
      const pdf = await download();
      expect(pdf.filename).toBe(res.invoice.referenceCode + ".pdf");
      const { PDFDocument } = await import("pdf-lib");
      expect((await PDFDocument.load(pdf.bytes)).getPageCount()).toBeGreaterThan(0);
      setAdminCookie(viewerToken);
      await expect(download()).rejects.toThrow(/Forbidden/);
    });

    it("FIN02: Edit draft invoice line items & terms via updateDraftInvoiceFn; reject editing non-Draft", async () => {
      const created = await createInvoiceFn({
        data: {
          title: `FIN02 Draft ${uid}`,
          clientId: clientAId,
          items: [{ description: "Initial", quantity: 1, unitPriceCents: 100_000 }],
        },
      });
      cleanupInvoiceIds.push(created.invoice.id);

      const edited = await updateDraftInvoiceFn({
        data: {
          id: created.invoice.id,
          expectedVersion: created.invoice.version,
          title: `FIN02 Updated ${uid}`,
          dueDate: "2027-02-28",
          paymentTerms: "Net 15",
          discountCents: 10_000,
          taxRateBps: 500,
          items: [
            { description: "Updated Item A", quantity: 2, unitPriceCents: 100_000 },
            { description: "Updated Item B", quantity: 1, unitPriceCents: 50_000 },
          ],
        },
      });
      expect(edited.invoice.title).toBe(`FIN02 Updated ${uid}`);
      expect(edited.invoice.subtotalCents).toBe(250_000);
      expect(edited.invoice.totalCents).toBe(252_000); // (250k - 10k) * 1.05
      expect(edited.invoice.version).toBe(created.invoice.version + 1);

      const approved = await updateInvoiceStatusFn({
        data: {
          id: created.invoice.id,
          expectedVersion: edited.invoice.version,
          nextStatus: "Approved",
        },
      });

      await expect(
        updateDraftInvoiceFn({
          data: {
            id: created.invoice.id,
            expectedVersion: approved.invoice.version,
            title: "Illegal non-draft edit",
          },
        }),
      ).rejects.toThrow(/Only Draft invoices can be edited/);
    });

    it("FIN03: Enforce RBAC split (finance:read can draft, only finance:approve can approve/send/pay/void)", async () => {
      setAdminCookie(adminToken); // Administrator has finance:read, NOT finance:approve
      const inv = await createInvoiceFn({
        data: {
          title: `FIN03 RBAC ${uid}`,
          clientId: clientAId,
          items: [{ description: "Service", quantity: 1, unitPriceCents: 200_000 }],
        },
      });
      cleanupInvoiceIds.push(inv.invoice.id);

      const exp = await recordExpenseFn({
        data: {
          description: "FIN03 Expense",
          amountCents: 10_000,
          incurredDate: "2026-12-26",
        },
      });
      cleanupExpenseIds.push(exp.expense.id);

      await expect(
        updateInvoiceStatusFn({
          data: {
            id: inv.invoice.id,
            expectedVersion: inv.invoice.version,
            nextStatus: "Approved",
          },
        }),
      ).rejects.toThrow(/Forbidden: requires finance:approve/);

      await expect(
        recordPaymentFn({ data: { invoiceId: inv.invoice.id, amountCents: 50_000 } }),
      ).rejects.toThrow(/Forbidden: requires finance:approve/);

      await expect(
        reviewExpenseFn({ data: { id: exp.expense.id, decision: "Approved" } }),
      ).rejects.toThrow(/Forbidden: requires finance:approve/);
    });

    it("FIN04: Invoice state transition graph (Draft -> Approved -> Sent -> Archived) + invalid shortcut & version rejection", async () => {
      const inv = await createInvoiceFn({
        data: {
          title: `FIN04 Graph ${uid}`,
          clientId: clientAId,
          items: [{ description: "Advisory", quantity: 1, unitPriceCents: 100_000 }],
        },
      });
      cleanupInvoiceIds.push(inv.invoice.id);

      // Shortcut Draft -> Sent rejected
      await expect(
        updateInvoiceStatusFn({
          data: { id: inv.invoice.id, expectedVersion: inv.invoice.version, nextStatus: "Sent" },
        }),
      ).rejects.toThrow(/Invalid invoice status transition/);

      const approved = await updateInvoiceStatusFn({
        data: { id: inv.invoice.id, expectedVersion: inv.invoice.version, nextStatus: "Approved" },
      });
      // Stale version rejected
      await expect(
        updateInvoiceStatusFn({
          data: { id: inv.invoice.id, expectedVersion: inv.invoice.version, nextStatus: "Sent" },
        }),
      ).rejects.toThrow(/conflict/i);

      const sent = await updateInvoiceStatusFn({
        data: { id: inv.invoice.id, expectedVersion: approved.invoice.version, nextStatus: "Sent" },
      });
      expect(sent.invoice.status).toBe("Sent");
      expect(sent.invoice.issuedAt).not.toBeNull();

      const archived = await updateInvoiceStatusFn({
        data: { id: inv.invoice.id, expectedVersion: sent.invoice.version, nextStatus: "Archived" },
      });
      expect(archived.invoice.status).toBe("Archived");
    });

    it("FIN05: Record partial payment -> Partially Paid + prevent Void / Draft revert once paid", async () => {
      const inv = await createInvoiceFn({
        data: {
          title: `FIN05 Partial ${uid}`,
          clientId: clientAId,
          items: [{ description: "Implementation", quantity: 1, unitPriceCents: 500_000 }],
        },
      });
      cleanupInvoiceIds.push(inv.invoice.id);

      const approved = await updateInvoiceStatusFn({
        data: { id: inv.invoice.id, expectedVersion: inv.invoice.version, nextStatus: "Approved" },
      });
      await updateInvoiceStatusFn({
        data: { id: inv.invoice.id, expectedVersion: approved.invoice.version, nextStatus: "Sent" },
      });

      const paid = await recordPaymentFn({
        data: { invoiceId: inv.invoice.id, amountCents: 200_000, method: "ACH" },
      });
      expect(paid.invoice.status).toBe("Partially Paid");
      expect(paid.invoice.paidCents).toBe(200_000);

      await expect(
        updateInvoiceStatusFn({
          data: { id: inv.invoice.id, expectedVersion: paid.invoice.version, nextStatus: "Void" },
        }),
      ).rejects.toThrow(/Cannot void or revert an invoice that has recorded payments/);

      await expect(
        updateInvoiceStatusFn({
          data: { id: inv.invoice.id, expectedVersion: paid.invoice.version, nextStatus: "Draft" },
        }),
      ).rejects.toThrow(/Cannot void or revert an invoice that has recorded payments/);
    });

    it("serializes competing payments within the outstanding balance", async () => {
      const { invoice } = await createInvoiceFn({
        data: {
          title: "Concurrent payments",
          clientId: clientAId,
          items: [{ description: "Service", quantity: 1, unitPriceCents: 10000 }],
        },
      });
      cleanupInvoiceIds.push(invoice.id);
      const approved = await updateInvoiceStatusFn({
        data: { id: invoice.id, expectedVersion: invoice.version, nextStatus: "Approved" },
      });
      await updateInvoiceStatusFn({
        data: { id: invoice.id, expectedVersion: approved.invoice.version, nextStatus: "Sent" },
      });
      const pay = () =>
        recordPaymentFn({
          data: { invoiceId: invoice.id, amountCents: 6000, method: "Synthetic" },
        });
      const outcomes = await Promise.allSettled([pay(), pay()]);
      expect(outcomes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      const { getInvoiceDetail } = await import("@/db/repositories/finance.repository");
      const current = await getInvoiceDetail(invoice.id);
      expect(current?.invoice.paidCents).toBe(6000);
      expect(current?.payments).toHaveLength(1);
    });
    it("FIN06: Record final payment -> Paid + reject overpayment exceeding balance", async () => {
      const inv = await createInvoiceFn({
        data: {
          title: `FIN06 Final ${uid}`,
          clientId: clientAId,
          items: [{ description: "Audit", quantity: 1, unitPriceCents: 300_000 }],
        },
      });
      cleanupInvoiceIds.push(inv.invoice.id);

      const p1 = await recordPaymentFn({
        data: { invoiceId: inv.invoice.id, amountCents: 120_000 },
      });
      await expect(
        recordPaymentFn({ data: { invoiceId: inv.invoice.id, amountCents: 200_000 } }),
      ).rejects.toThrow(/exceeds outstanding/i);

      const p2 = await recordPaymentFn({
        data: { invoiceId: inv.invoice.id, amountCents: 180_000 },
      });
      expect(p2.invoice.status).toBe("Paid");
      expect(p2.invoice.paidCents).toBe(300_000);
      expect(p2.invoice.version).toBe(p1.invoice.version + 1);
    });

    it("FIN07: Void unpaid invoice -> Void -> Archived (terminal state)", async () => {
      const inv = await createInvoiceFn({
        data: {
          title: `FIN07 Voidable ${uid}`,
          clientId: clientAId,
          items: [{ description: "Cancelled scope", quantity: 1, unitPriceCents: 100_000 }],
        },
      });
      cleanupInvoiceIds.push(inv.invoice.id);

      const voided = await updateInvoiceStatusFn({
        data: { id: inv.invoice.id, expectedVersion: inv.invoice.version, nextStatus: "Void" },
      });
      expect(voided.invoice.status).toBe("Void");

      const archived = await updateInvoiceStatusFn({
        data: {
          id: inv.invoice.id,
          expectedVersion: voided.invoice.version,
          nextStatus: "Archived",
        },
      });
      expect(archived.invoice.status).toBe("Archived");

      await expect(
        updateInvoiceStatus(inv.invoice.id, archived.invoice.version, "Draft", superId),
      ).rejects.toThrow(/Invalid invoice status transition/);
    });

    it("FIN08: Submit operational expense linked to project (Pending) + audit log", async () => {
      const proj = await createProjectFn({
        data: { name: `FIN08 Project ${uid}`, clientId: clientAId },
      });
      cleanupProjectIds.push(proj.project.id);

      setAdminCookie(adminToken);
      const res = await recordExpenseFn({
        data: {
          projectId: proj.project.id,
          category: "Cloud & Infrastructure",
          vendor: "AWS",
          description: `RDS Bench Cluster ${uid}`,
          currency: "USD",
          amountCents: 42_500,
          incurredDate: "2026-12-26",
        },
      });
      cleanupExpenseIds.push(res.expense.id);

      expect(res.expense.status).toBe("Pending");
      expect(res.expense.projectId).toBe(proj.project.id);
      expect(res.expense.amountCents).toBe(42_500);

      const logs = await getDb()
        .select()
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.entityId, res.expense.id),
            eq(auditLogs.action, "finance.expense_submitted"),
          ),
        );
      expect(logs).toHaveLength(1);
    });

    it("FIN09: Approve/reject expense (finance:approve) and reflect in net cashflow (Rejected excluded)", async () => {
      const inv = await createInvoiceFn({
        data: {
          title: `FIN09 Revenue ${uid}`,
          clientId: clientAId,
          currency: "CAD",
          items: [{ description: "CAD Retainer", quantity: 1, unitPriceCents: 400_000 }],
        },
      });
      cleanupInvoiceIds.push(inv.invoice.id);
      await recordPaymentFn({ data: { invoiceId: inv.invoice.id, amountCents: 400_000 } });

      const expOk = await recordExpenseFn({
        data: {
          description: `FIN09 Approved ${uid}`,
          currency: "CAD",
          amountCents: 55_000,
          incurredDate: "2026-12-26",
        },
      });
      const expRej = await recordExpenseFn({
        data: {
          description: `FIN09 Rejected ${uid}`,
          currency: "CAD",
          amountCents: 99_000,
          incurredDate: "2026-12-26",
        },
      });
      cleanupExpenseIds.push(expOk.expense.id, expRej.expense.id);

      await reviewExpenseFn({ data: { id: expOk.expense.id, decision: "Approved" } });
      await reviewExpenseFn({ data: { id: expRej.expense.id, decision: "Rejected" } });

      const bi = await getBusinessIntelligenceFn({ data: { days: 30, currency: "CAD" } });
      expect(bi.finance?.approvedExpensesCents).toBeGreaterThanOrEqual(55_000);
      expect(bi.finance?.netCashflowCents).toBe(
        (bi.finance?.collectedCents ?? 0) - (bi.finance?.approvedExpensesCents ?? 0),
      );

      const report = await getFinanceReportData("CAD");
      const decRow = report.monthlySeries.find((m) => m.month === "2026-12");
      expect(decRow).toBeDefined();
      expect(decRow?.expensesCents).toBeGreaterThanOrEqual(55_000);
      // Rejected 99_000 must NOT be included
      expect(decRow?.expensesCents).toBeLessThan(55_000 + 99_000);
    });

    it("FIN10: Currency-scoped finance reports (USD vs EUR), overdue invoices, topClients & topProjects", async () => {
      const pEur = await createProjectFn({
        data: { name: `FIN10 EUR Project ${uid}`, clientId: clientBId, currency: "EUR" },
      });
      cleanupProjectIds.push(pEur.project.id);

      const eurInv = await createInvoiceFn({
        data: {
          title: `FIN10 Overdue EUR ${uid}`,
          clientId: clientBId,
          projectId: pEur.project.id,
          currency: "EUR",
          dueDate: "2020-01-10",
          items: [{ description: "EUR Audit", quantity: 1, unitPriceCents: 650_000 }],
        },
      });
      const usdInv = await createInvoiceFn({
        data: {
          title: `FIN10 Overdue USD ${uid}`,
          clientId: clientAId,
          currency: "USD",
          dueDate: "2020-01-10",
          items: [{ description: "USD Audit", quantity: 1, unitPriceCents: 220_000 }],
        },
      });
      cleanupInvoiceIds.push(eurInv.invoice.id, usdInv.invoice.id);

      const eurReport = await getFinanceReportData("EUR");
      const usdReport = await getFinanceReportData("USD");

      expect(eurReport.overdueInvoices.some((i) => i.id === eurInv.invoice.id)).toBe(true);
      expect(eurReport.overdueInvoices.some((i) => i.id === usdInv.invoice.id)).toBe(false);
      expect(eurReport.topClients.some((c) => c.clientId === clientBId)).toBe(true);
      expect(eurReport.topProjects.some((p) => p.projectId === pEur.project.id)).toBe(true);

      expect(usdReport.overdueInvoices.some((i) => i.id === usdInv.invoice.id)).toBe(true);
      expect(usdReport.overdueInvoices.some((i) => i.id === eurInv.invoice.id)).toBe(false);
    });

    // =========================================================================
    // 5.3 CLIENT PORTAL (CPT01-CPT10)
    // =========================================================================

    it("CPT01: Admin provisions portal user with local scrypt password (zero emails sent) + audit log", async () => {
      const email = `cpt01-${uid}@example.com`;
      const res = await createPortalAdminUserFn({
        data: {
          email,
          fullName: "CPT01 Portal User",
          password: "PortalUserPass!2026",
          clientId: clientAId,
          role: "Client Administrator",
        },
      });
      cleanupPortalUserIds.push(res.user.id);

      expect(res.user.email).toBe(email);
      const [dbUser] = await getDb()
        .select()
        .from(clientUsers)
        .where(eq(clientUsers.id, res.user.id));
      expect(dbUser?.passwordHash.startsWith("scrypt:")).toBe(true);

      const logs = await getDb()
        .select()
        .from(auditLogs)
        .where(
          and(eq(auditLogs.entityId, res.user.id), eq(auditLogs.action, "portal_user.created")),
        );
      expect(logs).toHaveLength(1);
    });

    it("CPT02: Portal login rate limiting (10 failures -> 11th locked) + generic error (no enumeration)", async () => {
      const email = `cpt02-${uid}@example.com`;
      const pass = "ValidPortalPass!2026";
      const created = await createClientPortalUser({
        email,
        fullName: "CPT02 Target",
        password: pass,
        clientId: clientAId,
      });
      cleanupPortalUserIds.push(created.id);

      mockCookies.clear();
      for (let i = 0; i < 10; i++) {
        const res = await loginClientPortalFn({ data: { email, password: `wrong-${i}` } });
        expect(res).toEqual({ ok: false, error: "Invalid email or password." });
      }
      const locked = await loginClientPortalFn({ data: { email, password: pass } });
      expect(locked).toEqual({
        ok: false,
        error: "Too many failed login attempts. Please try again in 15 minutes.",
      });

      const unknownEmail = `unknown-cpt02-${uid}@example.com`;
      expect(await loginClientPortalFn({ data: { email: unknownEmail, password: "bad" } })).toEqual(
        { ok: false, error: "Invalid email or password." },
      );
    });

    it("CPT03: Strict cookie realm isolation (unity_admin_session vs unity_client_session)", async () => {
      const email = `cpt03-${uid}@example.com`;
      const pass = "RealmIsolation!2026";
      const user = await createClientPortalUser({
        email,
        fullName: "CPT03 Realm",
        password: pass,
        clientId: clientAId,
      });
      cleanupPortalUserIds.push(user.id);

      // Admin cookie rejected on portal fns
      setAdminCookie(superToken);
      expect(await getPortalSessionFn()).toEqual({ authenticated: false });
      await expect(getPortalDashboardFn()).rejects.toThrow("Unauthorized");

      // Client cookie rejected on admin fns
      const sess = await createClientSession(email, pass);
      expect(sess).not.toBeNull();
      setClientCookie(sess!.token);
      await expect(getProjectsWorkspaceFn()).rejects.toThrow("Unauthorized");
      await expect(getFinanceWorkspaceFn()).rejects.toThrow("Unauthorized");
      await expect(getSupportWorkspaceFn()).rejects.toThrow("Unauthorized");
      await expect(getHrWorkspaceFn()).rejects.toThrow("Unauthorized");
      await expect(listPortalAdminWorkspaceFn()).rejects.toThrow("Unauthorized");
      await expect(getMyTasksFn()).rejects.toThrow("Unauthorized");
      await expect(getCalendarEventsFn()).rejects.toThrow("Unauthorized");
      await expect(getBusinessIntelligenceFn()).rejects.toThrow("Unauthorized");
    });

    it("rejects expired portal sessions and rejects replay of a logged-out token", async () => {
      const email = `lifecycle-${uid}@example.invalid`;
      const password = crypto.randomUUID();
      const user = await createClientPortalUser({
        email,
        password,
        fullName: "Synthetic lifecycle",
        clientId: clientAId,
      });
      cleanupPortalUserIds.push(user.id);
      const expired = await createClientSession(email, password);
      setClientCookie(expired!.token);
      expect((await getPortalSessionFn()).authenticated).toBe(true);
      await getDb()
        .update(clientSessions)
        .set({ expiresAt: new Date(0) })
        .where(eq(clientSessions.clientUserId, user.id));
      await expect(getPortalDashboardFn()).rejects.toThrow("Unauthorized");
      const fresh = await createClientSession(email, password);
      setClientCookie(fresh!.token);
      expect((await getPortalSessionFn()).authenticated).toBe(true);
      await logoutClientPortalFn();
      expect(mockCookies.has("unity_client_session")).toBe(false);
      setClientCookie(fresh!.token);
      await expect(getPortalDashboardFn()).rejects.toThrow("Unauthorized");
    });

    it("CPT04: Multi-org portal user switches active client organization; non-member org rejected", async () => {
      const email = `cpt04-${uid}@example.com`;
      const pass = "MultiOrgPass!2026";
      const user = await createClientPortalUser({
        email,
        fullName: "CPT04 MultiOrg",
        password: pass,
        clientId: clientAId,
      });
      cleanupPortalUserIds.push(user.id);
      await addPortalMembershipFn({
        data: { clientUserId: user.id, clientId: clientBId, role: "Client User" },
      });

      const sess = await createClientSession(email, pass);
      setClientCookie(sess!.token);

      const switched = await switchPortalClientFn({ data: { clientId: clientBId } });
      expect(switched.activeClient.id).toBe(clientBId);

      await expect(switchPortalClientFn({ data: { clientId: clientCId } })).rejects.toThrow(
        /Forbidden: not a member/,
      );
    });

    it("CPT05: Cross-tenant isolation on projects, invoices (Draft hidden), deliverables (clientVisible only), contracts & proposals", async () => {
      const email = `cpt05-${uid}@example.com`;
      const pass = "TenantScopePass!2026";
      const user = await createClientPortalUser({
        email,
        fullName: "CPT05 Tenant",
        password: pass,
        clientId: clientAId,
      });
      cleanupPortalUserIds.push(user.id);

      const projA = await createProject({ name: `CPT05 A ${uid}`, clientId: clientAId });
      const projB = await createProject({ name: `CPT05 B ${uid}`, clientId: clientBId });
      cleanupProjectIds.push(projA.id, projB.id);

      const hiddenA = await createDeliverable({
        projectId: projA.id,
        title: `Hidden A ${uid}`,
        clientVisible: false,
      });
      const visibleA = await createDeliverable({
        projectId: projA.id,
        title: `Visible A ${uid}`,
        clientVisible: true,
      });
      const visibleB = await createDeliverable({
        projectId: projB.id,
        title: `Visible B ${uid}`,
        clientVisible: true,
      });

      const draftInvA = await createInvoiceFn({
        data: {
          title: `CPT05 Draft A ${uid}`,
          clientId: clientAId,
          items: [{ description: "Draft", quantity: 1, unitPriceCents: 10_000 }],
        },
      });
      const sentInvA = await createInvoiceFn({
        data: {
          title: `CPT05 Sent A ${uid}`,
          clientId: clientAId,
          items: [{ description: "Sent", quantity: 1, unitPriceCents: 20_000 }],
        },
      });
      const sentInvB = await createInvoiceFn({
        data: {
          title: `CPT05 Sent B ${uid}`,
          clientId: clientBId,
          items: [{ description: "Sent B", quantity: 1, unitPriceCents: 30_000 }],
        },
      });
      cleanupInvoiceIds.push(draftInvA.invoice.id, sentInvA.invoice.id, sentInvB.invoice.id);
      const appA = await updateInvoiceStatusFn({
        data: {
          id: sentInvA.invoice.id,
          expectedVersion: sentInvA.invoice.version,
          nextStatus: "Approved",
        },
      });
      await updateInvoiceStatusFn({
        data: {
          id: sentInvA.invoice.id,
          expectedVersion: appA.invoice.version,
          nextStatus: "Sent",
        },
      });
      const appB = await updateInvoiceStatusFn({
        data: {
          id: sentInvB.invoice.id,
          expectedVersion: sentInvB.invoice.version,
          nextStatus: "Approved",
        },
      });
      await updateInvoiceStatusFn({
        data: {
          id: sentInvB.invoice.id,
          expectedVersion: appB.invoice.version,
          nextStatus: "Sent",
        },
      });

      const draftCtrA = `cpt05-ctr-draft-${uid}`;
      const sentCtrA = `cpt05-ctr-sent-${uid}`;
      const sentCtrB = `cpt05-ctr-b-${uid}`;
      cleanupContractIds.push(draftCtrA, sentCtrA, sentCtrB);
      await getDb()
        .insert(contracts)
        .values([
          {
            id: draftCtrA,
            clientId: clientAId,
            title: "Draft Internal Contract",
            category: "Client Services Agreement",
            status: "Draft",
          },
          {
            id: sentCtrA,
            clientId: clientAId,
            title: "Sent Client A Contract",
            category: "Client Services Agreement",
            status: "Sent",
          },
          {
            id: sentCtrB,
            clientId: clientBId,
            title: "Sent Client B Contract",
            category: "Client Services Agreement",
            status: "Sent",
          },
        ]);

      const propDraftA = await createProposalFn({
        data: {
          title: `CPT05 Draft Prop A ${uid}`,
          clientId: clientAId,
          lineItems: [{ title: "Item", quantity: 1, unitPriceCents: 100_000 }],
        },
      });
      const propSentA = await createProposalFn({
        data: {
          title: `CPT05 Sent Prop A ${uid}`,
          clientId: clientAId,
          notes: "INTERNAL_PROPOSAL_NOTE_SECRET",
          lineItems: [{ title: "Item", quantity: 1, unitPriceCents: 100_000 }],
        },
      });
      cleanupProposalIds.push(propDraftA.proposal.id, propSentA.proposal.id);
      const rev = await transitionProposalFn({
        data: {
          proposalId: propSentA.proposal.id,
          toStatus: "In Review",
          expectedVersion: propSentA.proposal.version,
        },
      });
      const pApp = await transitionProposalFn({
        data: {
          proposalId: propSentA.proposal.id,
          toStatus: "Approved",
          expectedVersion: rev.proposal.version,
        },
      });
      await transitionProposalFn({
        data: {
          proposalId: propSentA.proposal.id,
          toStatus: "Sent",
          expectedVersion: pApp.proposal.version,
        },
      });

      const sess = await createClientSession(email, pass);
      setClientCookie(sess!.token);
      const dash = await getPortalDashboardFn();

      expect(dash.summary.projects.some((p) => p.id === projA.id)).toBe(true);
      expect(dash.summary.projects.some((p) => p.id === projB.id)).toBe(false);
      expect(dash.summary.deliverables.some((d) => d.id === visibleA.id)).toBe(true);
      expect(
        dash.summary.deliverables.some((d) => d.id === hiddenA.id || d.id === visibleB.id),
      ).toBe(false);
      expect(dash.summary.invoices.some((i) => i.id === sentInvA.invoice.id)).toBe(true);
      expect(
        dash.summary.invoices.some(
          (i) => i.id === draftInvA.invoice.id || i.id === sentInvB.invoice.id,
        ),
      ).toBe(false);
      expect(dash.summary.contracts.map((c) => c.id)).toContain(sentCtrA);
      expect(dash.summary.contracts.map((c) => c.id)).not.toContain(draftCtrA);
      expect(dash.summary.contracts.map((c) => c.id)).not.toContain(sentCtrB);
      expect(dash.summary.proposals.map((p) => p.id)).toContain(propSentA.proposal.id);
      expect(dash.summary.proposals.map((p) => p.id)).not.toContain(propDraftA.proposal.id);
      const propProj = dash.summary.proposals.find((p) => p.id === propSentA.proposal.id) as Record<
        string,
        unknown
      >;
      expect(propProj["notes"]).toBeUndefined();
    });

    it("CPT06: Portal invoice line-item detail (getPortalInvoiceDetailFn) returns safe items/payments; rejects Draft & foreign client", async () => {
      const email = `cpt06-${uid}@example.com`;
      const pass = "PortalInvDetail!2026";
      const user = await createClientPortalUser({
        email,
        fullName: "CPT06 User",
        password: pass,
        clientId: clientAId,
      });
      cleanupPortalUserIds.push(user.id);

      const invA = await createInvoiceFn({
        data: {
          title: `CPT06 Inv A ${uid}`,
          clientId: clientAId,
          notes: "PRIVATE_ADMIN_INVOICE_NOTE",
          items: [
            { description: "Line 1", quantity: 1, unitPriceCents: 150_000 },
            { description: "Line 2", quantity: 2, unitPriceCents: 25_000 },
          ],
        },
      });
      const draftA = await createInvoiceFn({
        data: {
          title: `CPT06 Draft A ${uid}`,
          clientId: clientAId,
          items: [{ description: "Hidden", quantity: 1, unitPriceCents: 50_000 }],
        },
      });
      const invB = await createInvoiceFn({
        data: {
          title: `CPT06 Inv B ${uid}`,
          clientId: clientBId,
          items: [{ description: "Foreign", quantity: 1, unitPriceCents: 90_000 }],
        },
      });
      cleanupInvoiceIds.push(invA.invoice.id, draftA.invoice.id, invB.invoice.id);

      await recordPaymentFn({ data: { invoiceId: invA.invoice.id, amountCents: 50_000 } });
      await recordPaymentFn({ data: { invoiceId: invB.invoice.id, amountCents: 90_000 } });

      const sess = await createClientSession(email, pass);
      setClientCookie(sess!.token);

      const detail = await getPortalInvoiceDetailFn({ data: { invoiceId: invA.invoice.id } });
      expect(detail.items).toHaveLength(2);
      expect(detail.payments).toHaveLength(1);
      expect((detail.invoice as Record<string, unknown>)["notes"]).toBeUndefined();

      await expect(
        getPortalInvoiceDetailFn({ data: { invoiceId: draftA.invoice.id } }),
      ).rejects.toThrow("Invoice not found");
      await expect(
        getPortalInvoiceDetailFn({ data: { invoiceId: invB.invoice.id } }),
      ).rejects.toThrow("Invoice not found");
    });

    it("CPT07: Portal deliverable review by Client Administrator (actorUserId: null in audit_logs); rejects Client User / hidden / foreign", async () => {
      const adminPortalEmail = `cpt07-adm-${uid}@example.com`;
      const memberPortalEmail = `cpt07-usr-${uid}@example.com`;
      const pass = "PortalDelivReview!2026";

      const admUser = await createClientPortalUser({
        email: adminPortalEmail,
        fullName: "CPT07 Client Admin",
        password: pass,
        clientId: clientAId,
        role: "Client Administrator",
      });
      const stdUser = await createClientPortalUser({
        email: memberPortalEmail,
        fullName: "CPT07 Client User",
        password: pass,
        clientId: clientAId,
        role: "Client User",
      });
      cleanupPortalUserIds.push(admUser.id, stdUser.id);

      const projA = await createProject({ name: `CPT07 A ${uid}`, clientId: clientAId });
      const projB = await createProject({ name: `CPT07 B ${uid}`, clientId: clientBId });
      cleanupProjectIds.push(projA.id, projB.id);

      const visA = await createDeliverable({
        projectId: projA.id,
        title: "CPT07 Visible Deliverable",
        clientVisible: true,
      });
      await updateDeliverable(visA.id, { status: "Submitted" });

      const hidA = await createDeliverable({
        projectId: projA.id,
        title: "CPT07 Hidden Deliverable",
        clientVisible: false,
      });
      await updateDeliverable(hidA.id, { status: "Submitted" });

      const visB = await createDeliverable({
        projectId: projB.id,
        title: "CPT07 Foreign Deliverable",
        clientVisible: true,
      });
      await updateDeliverable(visB.id, { status: "Submitted" });

      // Client User cannot review
      const usrSess = await createClientSession(memberPortalEmail, pass);
      setClientCookie(usrSess!.token);
      await expect(
        reviewPortalDeliverableFn({
          data: { deliverableId: visA.id, decision: "Approved" },
        }),
      ).rejects.toThrow(/Forbidden: requires Client Administrator/);

      // Client Administrator cannot review hidden or foreign deliverable
      const admSess = await createClientSession(adminPortalEmail, pass);
      setClientCookie(admSess!.token);
      await expect(
        reviewPortalDeliverableFn({
          data: { deliverableId: hidA.id, decision: "Approved" },
        }),
      ).rejects.toThrow("Deliverable not found");
      await expect(
        reviewPortalDeliverableFn({
          data: { deliverableId: visB.id, decision: "Approved" },
        }),
      ).rejects.toThrow("Deliverable not found");

      // Valid review succeeds and writes audit_logs with actorUserId = null
      const reviewed = await reviewPortalDeliverableFn({
        data: {
          deliverableId: visA.id,
          decision: "Approved",
          feedback: "Verified and accepted by client sponsor",
        },
      });
      expect(reviewed.deliverable.status).toBe("Approved");
      expect(reviewed.deliverable.approvedBy).toBe(`client:${admUser.id}`);

      const [log] = await getDb()
        .select()
        .from(auditLogs)
        .where(
          and(eq(auditLogs.entityId, visA.id), eq(auditLogs.action, "portal_deliverable.reviewed")),
        );
      expect(log).toBeDefined();
      expect(log?.actorUserId).toBeNull();
      expect((log?.metadata as Record<string, unknown>)["clientUserId"]).toBe(admUser.id);
    });

    it("CPT08: Portal user creates support ticket linked to own project; foreign projectId rejected; >15 tickets/10m rate-limited", async () => {
      const email = `cpt08-${uid}@example.com`;
      const pass = "PortalTicketRate!2026";
      const user = await createClientPortalUser({
        email,
        fullName: "CPT08 User",
        password: pass,
        clientId: clientAId,
      });
      cleanupPortalUserIds.push(user.id);

      const projA = await createProject({ name: `CPT08 A ${uid}`, clientId: clientAId });
      const projB = await createProject({ name: `CPT08 B ${uid}`, clientId: clientBId });
      cleanupProjectIds.push(projA.id, projB.id);

      const sess = await createClientSession(email, pass);
      setClientCookie(sess!.token);

      await expect(
        createPortalTicketFn({
          data: { subject: "Foreign project link", projectId: projB.id },
        }),
      ).rejects.toThrow("Project not found for this client organization.");

      const t1 = await createPortalTicketFn({
        data: {
          subject: `CPT08 Own Project Ticket ${uid}`,
          projectId: projA.id,
          priority: "Critical",
        },
      });
      cleanupTicketIds.push(t1.ticket.id);
      expect(t1.ticket.referenceCode).toMatch(/^TKT-\d+$/);
      expect(t1.ticket.slaDueAt).not.toBeNull();

      // Create 13 more tickets (1 rejected + t1 + 13 = 15 allowed), then 16th hits rate limit
      for (let i = 0; i < 13; i++) {
        const res = await createPortalTicketFn({
          data: { subject: `CPT08 Burst ${i} ${uid}` },
        });
        cleanupTicketIds.push(res.ticket.id);
      }

      await expect(
        createPortalTicketFn({ data: { subject: `CPT08 Rate Limited ${uid}` } }),
      ).rejects.toThrow(/Too many support requests/);
    });

    it("CPT09: Portal ticket thread hides isInternalNote=true; client reply reopens Waiting for Customer -> In Progress; Closed blocked", async () => {
      const email = `cpt09-${uid}@example.com`;
      const pass = "PortalReplyThread!2026";
      const user = await createClientPortalUser({
        email,
        fullName: "CPT09 User",
        password: pass,
        clientId: clientAId,
      });
      cleanupPortalUserIds.push(user.id);

      setAdminCookie(superToken);
      const tkt = await createSupportTicketFn({
        data: { clientId: clientAId, subject: `CPT09 Thread ${uid}`, priority: "High" },
      });
      cleanupTicketIds.push(tkt.ticket.id);

      await addSupportMessageFn({
        data: { ticketId: tkt.ticket.id, body: "INTERNAL_ONLY_SECRET", isInternalNote: true },
      });
      await addSupportMessageFn({
        data: {
          ticketId: tkt.ticket.id,
          body: "Please share your connection pool settings.",
          isInternalNote: false,
        },
      });
      await updateSupportTicketStatusFn({
        data: {
          id: tkt.ticket.id,
          expectedVersion: tkt.ticket.version,
          nextStatus: "Waiting for Customer",
        },
      });

      const sess = await createClientSession(email, pass);
      setClientCookie(sess!.token);

      const detail = await getPortalTicketDetailFn({ data: { ticketId: tkt.ticket.id } });
      expect(detail.messages).toHaveLength(1);
      expect(detail.messages[0]?.body).not.toContain("INTERNAL_ONLY_SECRET");

      const replied = await replyPortalTicketFn({
        data: { ticketId: tkt.ticket.id, body: "Pool size is 200." },
      });
      expect(replied.ticket?.status).toBe("In Progress");

      // Close ticket and verify reply blocked
      await getDb()
        .update(supportTickets)
        .set({ status: "Closed" })
        .where(eq(supportTickets.id, tkt.ticket.id));
      await expect(
        addClientPortalTicketReply(clientAId, user.id, "CPT09 User", tkt.ticket.id, "After close"),
      ).rejects.toThrow("Cannot reply to a closed ticket.");
    });

    it("CPT10: Membership removal / suspension / password reset revokes or reassigns active client_sessions", async () => {
      const email = `cpt10-${uid}@example.com`;
      const pass1 = "InitialSecretPass!2026";
      const pass2 = "ResetSecretPass!2026";

      const created = await createPortalAdminUserFn({
        data: {
          email,
          fullName: "CPT10 Lifecycle",
          password: pass1,
          clientId: clientAId,
        },
      });
      cleanupPortalUserIds.push(created.user.id);
      await addPortalMembershipFn({
        data: { clientUserId: created.user.id, clientId: clientBId },
      });

      const sess = await createClientSession(email, pass1);
      setClientCookie(sess!.token);
      await switchPortalClientFn({ data: { clientId: clientBId } });

      // Remove active org clientB -> session reassigns to clientA
      setAdminCookie(superToken);
      await removePortalMembershipFn({
        data: { clientUserId: created.user.id, clientId: clientBId },
      });
      const ctxAfterRemoveB = await getClientPortalSessionContext(sess!.token);
      expect(ctxAfterRemoveB?.activeClient.id).toBe(clientAId);

      // Suspend user -> session invalidated
      await updatePortalUserStatusFn({
        data: { clientUserId: created.user.id, status: "Suspended" },
      });
      expect(await getClientPortalSessionContext(sess!.token)).toBeNull();

      // Reactivate, login, reset password -> old session invalidated, new password works
      await updatePortalUserStatusFn({
        data: { clientUserId: created.user.id, status: "Active" },
      });
      const sess2 = await createClientSession(email, pass1);
      expect(sess2).not.toBeNull();
      await resetPortalUserPasswordFn({
        data: { clientUserId: created.user.id, newPassword: pass2 },
      });
      expect(await getClientPortalSessionContext(sess2!.token)).toBeNull();

      const sess3 = await createClientSession(email, pass2);
      expect(sess3).not.toBeNull();

      // Remove last membership -> deletes all sessions
      await removePortalMembershipFn({
        data: { clientUserId: created.user.id, clientId: clientAId },
      });
      expect(await getClientPortalSessionContext(sess3!.token)).toBeNull();
    });

    // =========================================================================
    // 5.4 CUSTOMER SUPPORT (SUP01-SUP05)
    // =========================================================================

    it("SUP01: Create support ticket with priority-based slaDueAt & cross-client project guard", async () => {
      const base = new Date("2026-12-26T12:00:00.000Z");
      expect(computeSlaDueAt("Critical", base).toISOString()).toBe("2026-12-26T14:00:00.000Z");
      expect(computeSlaDueAt("Urgent", base).toISOString()).toBe("2026-12-26T16:00:00.000Z");
      expect(computeSlaDueAt("High", base).toISOString()).toBe("2026-12-26T20:00:00.000Z");
      expect(computeSlaDueAt("Medium", base).toISOString()).toBe("2026-12-27T12:00:00.000Z");
      expect(computeSlaDueAt("Low", base).toISOString()).toBe("2026-12-29T12:00:00.000Z");

      const projB = await createProject({ name: `SUP01 Proj B ${uid}`, clientId: clientBId });
      cleanupProjectIds.push(projB.id);

      await expect(
        createSupportTicketFn({
          data: {
            clientId: clientAId,
            projectId: projB.id,
            subject: "Cross-client project link",
            priority: "Critical",
          },
        }),
      ).rejects.toThrow("Project does not belong to the specified client");

      const tkt = await createSupportTicketFn({
        data: {
          clientId: clientBId,
          projectId: projB.id,
          subject: `SUP01 Critical Incident ${uid}`,
          priority: "Critical",
        },
      });
      cleanupTicketIds.push(tkt.ticket.id);
      expect(tkt.ticket.slaDueAt).not.toBeNull();
    });

    it("SUP02: Staff assignment (support:manage) with optimistic locking (Open -> Assigned)", async () => {
      const tkt = await createSupportTicketFn({
        data: { clientId: clientAId, subject: `SUP02 Assign ${uid}`, priority: "Medium" },
      });
      cleanupTicketIds.push(tkt.ticket.id);

      setAdminCookie(viewerToken);
      await expect(
        assignSupportTicketFn({
          data: {
            id: tkt.ticket.id,
            expectedVersion: tkt.ticket.version,
            assignedUserId: adminId,
          },
        }),
      ).rejects.toThrow(/Forbidden: requires support:manage/);

      setAdminCookie(superToken);
      const assigned = await assignSupportTicketFn({
        data: {
          id: tkt.ticket.id,
          expectedVersion: tkt.ticket.version,
          assignedUserId: adminId,
        },
      });
      expect(assigned.ticket.status).toBe("Assigned");
      expect(assigned.ticket.assignedUserId).toBe(adminId);

      await expect(
        assignSupportTicketFn({
          data: {
            id: tkt.ticket.id,
            expectedVersion: tkt.ticket.version,
            assignedUserId: superId,
          },
        }),
      ).rejects.toThrow(/conflict/i);
    });

    it("SUP03: Ticket status workflow (Assigned -> In Progress -> Waiting for Customer -> Resolved -> Closed)", async () => {
      const tkt = await createSupportTicketFn({
        data: {
          clientId: clientAId,
          subject: `SUP03 Workflow ${uid}`,
          assignedUserId: adminId,
        },
      });
      cleanupTicketIds.push(tkt.ticket.id);
      expect(tkt.ticket.status).toBe("Assigned");

      const s1 = await updateSupportTicketStatusFn({
        data: { id: tkt.ticket.id, expectedVersion: tkt.ticket.version, nextStatus: "In Progress" },
      });
      const s2 = await updateSupportTicketStatusFn({
        data: {
          id: tkt.ticket.id,
          expectedVersion: s1.ticket.version,
          nextStatus: "Waiting for Customer",
        },
      });
      const s3 = await updateSupportTicketStatusFn({
        data: { id: tkt.ticket.id, expectedVersion: s2.ticket.version, nextStatus: "Resolved" },
      });
      expect(s3.ticket.resolvedAt).not.toBeNull();

      const s4 = await updateSupportTicketStatusFn({
        data: { id: tkt.ticket.id, expectedVersion: s3.ticket.version, nextStatus: "Closed" },
      });
      expect(s4.ticket.closedAt).not.toBeNull();
      expect(s4.ticket.version).toBe(tkt.ticket.version + 4);
    });

    it("SUP04: Staff internal note vs client-visible reply isolation", async () => {
      const tkt = await createSupportTicketFn({
        data: { clientId: clientAId, subject: `SUP04 Isolation ${uid}` },
      });
      cleanupTicketIds.push(tkt.ticket.id);

      await addSupportMessageFn({
        data: { ticketId: tkt.ticket.id, body: "SUP04_INTERNAL_SECRET", isInternalNote: true },
      });
      await addSupportMessageFn({
        data: { ticketId: tkt.ticket.id, body: "SUP04 Public Update", isInternalNote: false },
      });

      const staffDetail = await getSupportTicketDetailFn({ data: { ticketId: tkt.ticket.id } });
      expect(staffDetail.detail.messages).toHaveLength(2);

      const publicDetail = await getTicketDetail(tkt.ticket.id, { includeInternalNotes: false });
      expect(publicDetail?.messages).toHaveLength(1);
      expect(publicDetail?.messages[0]?.body).toBe("SUP04 Public Update");
    });

    it("SUP05: AI ticket triage & grounded draft reply (triageSupportTicketFn) without auto-sending or leaking notes", async () => {
      const tkt = await createSupportTicketFn({
        data: {
          clientId: clientAId,
          subject: `SUP05 Slow PostgreSQL query timeout ${uid}`,
          description: "Production reporting query latency spiked to 45s.",
          priority: "High",
        },
      });
      cleanupTicketIds.push(tkt.ticket.id);

      await addSupportMessageFn({
        data: {
          ticketId: tkt.ticket.id,
          body: "INTERNAL_NEVER_LEAK_SUP05",
          isInternalNote: true,
        },
      });

      const triageRes = await triageSupportTicketFn({ data: { ticketId: tkt.ticket.id } });
      expect(triageRes.ok).toBe(true);
      expect(triageRes.triage.draftReply).toContain(tkt.ticket.referenceCode);
      expect(triageRes.triage.draftReply).not.toContain("INTERNAL_NEVER_LEAK_SUP05");
      expect(triageRes.triage.summary).not.toContain("INTERNAL_NEVER_LEAK_SUP05");

      // Advisory only: no message inserted automatically
      const detail = await getSupportTicketDetailFn({ data: { ticketId: tkt.ticket.id } });
      expect(detail.detail.messages).toHaveLength(1);
    });

    // =========================================================================
    // 5.5 HUMAN RESOURCES (HR01-HR05)
    // =========================================================================

    it("HR01: List employees joined from hiring cases + update employee status/manager/tasks (updateEmployeeProfileFn)", async () => {
      const before = await getHrWorkspaceFn();
      expect(before.employees.some((e) => e.personnelId === baseAppId)).toBe(true);

      const updated = await updateEmployeeProfileFn({
        data: {
          personnelId: baseAppId,
          status: "On Leave",
          manager: "CTO",
          tasks: ["Security Training", "Cluster Access", "On-Call Handover"],
        },
      });
      expect(updated.profile.status).toBe("On Leave");
      expect(updated.profile.manager).toBe("CTO");
      expect(updated.profile.tasks).toHaveLength(3);

      // Restore to Active for downstream scenarios
      const restored = await updateEmployeeProfileFn({
        data: { personnelId: baseAppId, status: "Active" },
      });
      expect(restored.profile.status).toBe("Active");
    });

    it("HR02: Record & upsert daily attendance (personnelId + workDate) + reject invalid personnel/minutes", async () => {
      const workDate = "2026-12-26";
      const first = await recordAttendanceFn({
        data: {
          personnelId: baseAppId,
          workDate,
          status: "Present",
          minutesWorked: 420,
          notes: "Morning shift",
        },
      });
      const second = await recordAttendanceFn({
        data: {
          personnelId: baseAppId,
          workDate,
          status: "Remote",
          minutesWorked: 480,
          notes: "Updated full day",
        },
      });
      expect(second.record.id).toBe(first.record.id);
      expect(second.record.status).toBe("Remote");
      expect(second.record.minutesWorked).toBe(480);

      await expect(
        recordAttendance({ personnelId: `missing-${uid}`, workDate, minutesWorked: 60 }),
      ).rejects.toThrow("Employee personnel record not found");
      await expect(
        recordAttendanceFn({
          data: { personnelId: baseAppId, workDate, status: "Present", minutesWorked: -10 },
        }),
      ).rejects.toThrow();
    });

    it("HR03: Create leave request with endDate >= startDate guard + approve/reject (hr:manage)", async () => {
      await expect(
        createLeaveRequestFn({
          data: {
            personnelId: baseAppId,
            category: "Annual",
            startDate: "2027-03-10",
            endDate: "2027-03-08",
            daysRequested: 2,
          },
        }),
      ).rejects.toThrow(/End date cannot be earlier than start date/);

      await expect(
        createLeaveRequest({
          personnelId: `missing-${uid}`,
          startDate: "2027-03-10",
          endDate: "2027-03-12",
        }),
      ).rejects.toThrow("Employee personnel record not found");

      const req = await createLeaveRequestFn({
        data: {
          personnelId: baseAppId,
          category: "Annual",
          startDate: "2027-03-10",
          endDate: "2027-03-12",
          daysRequested: 3,
          reason: "PTO",
        },
      });
      expect(req.leaveRequest.status).toBe("Pending");

      const approved = await reviewLeaveRequestFn({
        data: { id: req.leaveRequest.id, decision: "Approved" },
      });
      expect(approved.leaveRequest.status).toBe("Approved");
      expect(approved.leaveRequest.reviewedBy).toBe(superId);
      expect(approved.leaveRequest.reviewedAt).not.toBeNull();
    });

    it("HR04: Attach employee document enforcing storageKey path traversal guard & MIME allowlist", async () => {
      for (const badKey of [
        "../secret.pdf",
        "https://evil.test/a.pdf",
        "employee-docs\\a.pdf",
        "employee-docs/a\0b.pdf",
      ]) {
        await expect(
          createEmployeeDocumentFn({
            data: {
              personnelId: baseAppId,
              title: "Bad Key",
              storageKey: badKey,
              mimeType: "application/pdf",
            },
          }),
        ).rejects.toThrow(/Invalid storageKey/);
      }

      await expect(
        createEmployeeDocumentFn({
          data: {
            personnelId: baseAppId,
            title: "Bad Mime",
            storageKey: "employee-docs/bad.html",
            mimeType: "text/html",
          },
        }),
      ).rejects.toThrow(/Unsupported document MIME type/);

      const doc = await createEmployeeDocumentFn({
        data: {
          personnelId: baseAppId,
          title: "HR04 Signed Offer",
          category: "Contract",
          storageKey: `employee-docs/hr04-offer-${uid}.pdf`,
          mimeType: "application/pdf",
        },
      });
      const list = await listEmployeeDocumentsFn({ data: { personnelId: baseAppId } });
      expect(list.documents.some((d) => d.id === doc.document.id)).toBe(true);
    });

    it("HR05: HR RBAC boundaries (Viewer/Lead Manager denied hr:read; Calendar exposes HR leave only with hr:read)", async () => {
      await createLeaveRequestFn({
        data: {
          personnelId: baseAppId,
          category: "Annual",
          startDate: "2026-12-28",
          endDate: "2026-12-29",
          daysRequested: 2,
        },
      });

      setAdminCookie(viewerToken);
      await expect(getHrWorkspaceFn()).rejects.toThrow(/Forbidden: requires hr:read/);
      const viewerCal = await getCalendarEventsFn({ data: { month: "2026-12" } });
      expect(viewerCal.permissions.hr).toBe(false);
      expect(viewerCal.events.some((e) => e.source === "leave_request")).toBe(false);

      setAdminCookie(leadMgrToken);
      await expect(getHrWorkspaceFn()).rejects.toThrow(/Forbidden: requires hr:read/);
      const lmCal = await getCalendarEventsFn({ data: { month: "2026-12" } });
      expect(lmCal.permissions.hr).toBe(false);
      expect(lmCal.events.some((e) => e.source === "leave_request")).toBe(false);

      setAdminCookie(adminToken);
      const adminCal = await getCalendarEventsFn({ data: { month: "2026-12" } });
      expect(adminCal.permissions.hr).toBe(true);
      expect(adminCal.events.some((e) => e.source === "leave_request")).toBe(true);
    });

    // =========================================================================
    // 5.6 CROSS-MODULE INTEGRATIONS (INT01-INT10)
    // =========================================================================

    it("INT01: Public Lead -> CRM Lead -> Opportunity -> Accepted Proposal -> Draft Invoice (createInvoiceFromSourceFn)", async () => {
      const leadId = `int01-lead-${uid}`;
      cleanupLeadIds.push(leadId);

      mockCookies.clear();
      await submitLeadFn({
        data: {
          id: leadId,
          title: `INT01 Lead ${uid}`,
          subtitle: `INT01 Enterprise ${uid}`,
          category: "Database & Cloud",
          status: "New",
          content: "Looking for PostgreSQL 16 enterprise upgrade.",
          date: "Dec 26, 2026",
          image: "",
          email: `int01-${uid}@example.com`,
          role: "VP Data",
          source: "Website Form",
        },
      });

      setAdminCookie(superToken);
      const converted = await convertLeadToClientFn({
        data: { leadId, industry: "FinTech" },
      });
      const convertedAgain = await convertLeadToClientFn({ data: { leadId } });
      expect(convertedAgain.client.id).toBe(converted.client.id);
      expect(convertedAgain.alreadyConverted).toBe(true);
      cleanupClientIds.push(converted.client.id);
      if (converted.client.organizationId) cleanupOrgIds.push(converted.client.organizationId);

      const oppRes = await createOpportunityFromLeadFn({
        data: {
          leadId,
          title: `INT01 Opportunity ${uid}`,
          valueCents: 1_200_000,
          currency: "USD",
          organizationId: converted.client.organizationId ?? null,
        },
      });
      cleanupOppIds.push(oppRes.opportunity.id);

      const propRes = await createProposalFn({
        data: {
          title: `INT01 Proposal ${uid}`,
          clientId: converted.client.id,
          opportunityId: oppRes.opportunity.id,
          organizationId: converted.client.organizationId ?? null,
          currency: "USD",
          taxRateBps: 500,
          milestones: [
            { title: "Discovery", percentage: 50 },
            { title: "Go-Live", percentage: 50 },
          ],
          lineItems: [{ title: "PG16 Architecture", quantity: 1, unitPriceCents: 1_200_000 }],
        },
      });
      cleanupProposalIds.push(propRes.proposal.id);

      const r1 = await transitionProposalFn({
        data: {
          proposalId: propRes.proposal.id,
          toStatus: "In Review",
          expectedVersion: propRes.proposal.version,
        },
      });
      const r2 = await transitionProposalFn({
        data: {
          proposalId: propRes.proposal.id,
          toStatus: "Approved",
          expectedVersion: r1.proposal.version,
        },
      });
      const r3 = await transitionProposalFn({
        data: {
          proposalId: propRes.proposal.id,
          toStatus: "Sent",
          expectedVersion: r2.proposal.version,
        },
      });
      const r4 = await transitionProposalFn({
        data: {
          proposalId: propRes.proposal.id,
          toStatus: "Accepted",
          expectedVersion: r3.proposal.version,
        },
      });
      expect(r4.proposal.status).toBe("Accepted");

      const invRes = await createInvoiceFromSourceFn({
        data: { sourceType: "proposal", sourceId: propRes.proposal.id },
      });
      cleanupInvoiceIds.push(invRes.invoice.id);
      expect(invRes.invoice.clientId).toBe(converted.client.id);
      expect(invRes.invoice.proposalId).toBe(propRes.proposal.id);
      expect(invRes.invoice.totalCents).toBe(1_260_000);
      expect(invRes.invoice.status).toBe("Draft");
    });

    it("INT02: Accepted Proposal / Approved or Signed Contract -> Create Project (createProjectFromSourceFn)", async () => {
      const prop = await createProposalFn({
        data: {
          title: `INT02 Proposal ${uid}`,
          clientId: clientAId,
          currency: "USD",
          milestones: [
            { title: "Phase 1 Assessment", targetDate: "2027-01-15" },
            { title: "Phase 2 Cutover", targetDate: "2027-02-15" },
          ],
          lineItems: [{ title: "Migration", quantity: 1, unitPriceCents: 900_000 }],
        },
      });
      cleanupProposalIds.push(prop.proposal.id);

      // Non-accepted proposal rejected
      await expect(
        createProjectFromSourceFn({
          data: { sourceType: "proposal", sourceId: prop.proposal.id },
        }),
      ).rejects.toThrow(/Only Accepted proposals/);

      const s1 = await transitionProposalFn({
        data: {
          proposalId: prop.proposal.id,
          toStatus: "In Review",
          expectedVersion: prop.proposal.version,
        },
      });
      const s2 = await transitionProposalFn({
        data: {
          proposalId: prop.proposal.id,
          toStatus: "Approved",
          expectedVersion: s1.proposal.version,
        },
      });
      const s3 = await transitionProposalFn({
        data: {
          proposalId: prop.proposal.id,
          toStatus: "Sent",
          expectedVersion: s2.proposal.version,
        },
      });
      await transitionProposalFn({
        data: {
          proposalId: prop.proposal.id,
          toStatus: "Accepted",
          expectedVersion: s3.proposal.version,
        },
      });

      const fromProp = await createProjectFromSourceFn({
        data: { sourceType: "proposal", sourceId: prop.proposal.id },
      });
      cleanupProjectIds.push(fromProp.project.id);
      expect(fromProp.project.proposalId).toBe(prop.proposal.id);
      expect(fromProp.project.clientId).toBe(clientAId);
      expect(fromProp.createdMilestonesCount).toBe(2);
      const duplicateProposalProjects = await Promise.all([
        createProjectFromSourceFn({ data: { sourceType: "proposal", sourceId: prop.proposal.id } }),
        createProjectFromSourceFn({ data: { sourceType: "proposal", sourceId: prop.proposal.id } }),
      ]);
      expect(duplicateProposalProjects.every((r) => r.project.id === fromProp.project.id)).toBe(
        true,
      );
      expect(duplicateProposalProjects.every((r) => r.alreadyCreated)).toBe(true);

      // Also test Approved contract -> Project
      const ctrId = `int02-ctr-${uid}`;
      cleanupContractIds.push(ctrId);
      await getDb()
        .insert(contracts)
        .values({
          id: ctrId,
          clientId: clientAId,
          category: "Client Services Agreement",
          title: `INT02 Contract ${uid}`,
          status: "Approved",
          currency: "USD",
          contractAmountUsd: 5500,
        });

      const fromCtr = await createProjectFromSourceFn({
        data: { sourceType: "contract", sourceId: ctrId },
      });
      cleanupProjectIds.push(fromCtr.project.id);
      expect(fromCtr.project.contractId).toBe(ctrId);
      expect(fromCtr.project.budgetCents).toBe(550_000);
      const duplicateContractProject = await createProjectFromSourceFn({
        data: { sourceType: "contract", sourceId: ctrId },
      });
      expect(duplicateContractProject.project.id).toBe(fromCtr.project.id);
      expect(duplicateContractProject.alreadyCreated).toBe(true);
    });

    it("INT03: Project Approved Billable Time -> Create Draft Invoice (createInvoiceFromProjectTimeFn)", async () => {
      const proj = await createProjectFn({
        data: { name: `INT03 Time Billing ${uid}`, clientId: clientAId, currency: "USD" },
      });
      cleanupProjectIds.push(proj.project.id);

      const t = await createProjectTaskFn({
        data: { projectId: proj.project.id, title: "Query Tuning" },
      });

      // Zero approved billable time rejected
      await expect(
        createInvoiceFromProjectTimeFn({
          data: { projectId: proj.project.id, hourlyRateCents: 20_000 },
        }),
      ).rejects.toThrow(/No approved billable time entries found/);

      const tApprovedBillable = await logTimeEntryFn({
        data: {
          projectId: proj.project.id,
          taskId: t.task.id,
          workDate: "2026-12-26",
          durationMinutes: 90, // 1.5h @ $200/hr = $300 = 30,000 cents
          isBillable: true,
          description: "Vacuum & index rebuild",
        },
      });
      const tNonBillable = await logTimeEntryFn({
        data: {
          projectId: proj.project.id,
          workDate: "2026-12-26",
          durationMinutes: 60,
          isBillable: false,
        },
      });
      const tPendingBillable = await logTimeEntryFn({
        data: {
          projectId: proj.project.id,
          workDate: "2026-12-26",
          durationMinutes: 60,
          isBillable: true,
        },
      });

      await approveTimeEntryFn({
        data: { id: tApprovedBillable.timeEntry.id, decision: "Approved" },
      });
      await approveTimeEntryFn({ data: { id: tNonBillable.timeEntry.id, decision: "Approved" } });
      expect(tPendingBillable.timeEntry.status).toBe("Logged");

      const invRes = await createInvoiceFromProjectTimeFn({
        data: {
          projectId: proj.project.id,
          hourlyRateCents: 20_000,
          taxRateBps: 1000, // 10%
        },
      });
      cleanupInvoiceIds.push(invRes.invoice.id);

      expect(invRes.invoice.projectId).toBe(proj.project.id);
      expect(invRes.invoice.subtotalCents).toBe(30_000);
      expect(invRes.invoice.taxCents).toBe(3_000);
      expect(invRes.invoice.totalCents).toBe(33_000);
    });

    it("INT04: Invoice Paid + Approved Project Expenses -> Finance Report & BI Net Cashflow & projectMargins", async () => {
      const proj = await createProjectFn({
        data: {
          name: `INT04 Margin ${uid}`,
          clientId: clientAId,
          currency: "GBP",
          budgetCents: 800_000,
        },
      });
      cleanupProjectIds.push(proj.project.id);

      const inv = await createInvoiceFn({
        data: {
          title: `INT04 GBP Inv ${uid}`,
          clientId: clientAId,
          projectId: proj.project.id,
          currency: "GBP",
          items: [{ description: "UK Advisory", quantity: 1, unitPriceCents: 500_000 }],
        },
      });
      cleanupInvoiceIds.push(inv.invoice.id);
      await recordPaymentFn({ data: { invoiceId: inv.invoice.id, amountCents: 500_000 } });

      const exp = await recordExpenseFn({
        data: {
          projectId: proj.project.id,
          description: "INT04 Approved GBP Expense",
          currency: "GBP",
          amountCents: 125_000,
          incurredDate: "2026-12-26",
        },
      });
      cleanupExpenseIds.push(exp.expense.id);
      await reviewExpenseFn({ data: { id: exp.expense.id, decision: "Approved" } });

      const bi = await getBusinessIntelligenceFn({ data: { days: 30, currency: "GBP" } });
      expect(bi.finance?.collectedCents).toBeGreaterThanOrEqual(500_000);
      expect(bi.finance?.approvedExpensesCents).toBeGreaterThanOrEqual(125_000);
      expect(bi.finance?.netCashflowCents).toBe(
        (bi.finance?.collectedCents ?? 0) - (bi.finance?.approvedExpensesCents ?? 0),
      );

      const marginRow = bi.projectMargins?.find((m) => m.projectId === proj.project.id);
      expect(marginRow).toBeDefined();
      expect(marginRow?.collectedCents).toBe(500_000);
      expect(marginRow?.approvedExpensesCents).toBe(125_000);
      expect(marginRow?.marginCents).toBe(375_000);
    });

    it("INT05: CRM Client -> Portal User Provisioned -> Client Views Linked Project, Deliverable, Contract/Proposal & Sent Invoice", async () => {
      const cliId = `int05-cli-${uid}`;
      cleanupClientIds.push(cliId);
      await getDb()
        .insert(clients)
        .values({
          id: cliId,
          companyName: `INT05 Client ${uid}`,
          email: `int05-cli-${uid}@example.com`,
        });

      const portalEmail = `int05-portal-${uid}@example.com`;
      const portalPass = "Int05PortalPass!2026";
      const pUser = await createPortalAdminUserFn({
        data: {
          email: portalEmail,
          fullName: "INT05 Client Sponsor",
          password: portalPass,
          clientId: cliId,
          role: "Client Administrator",
        },
      });
      cleanupPortalUserIds.push(pUser.user.id);

      const proj = await createProjectFn({
        data: { name: `INT05 Delivery ${uid}`, clientId: cliId },
      });
      cleanupProjectIds.push(proj.project.id);

      const deliv = await createDeliverableFn({
        projectId: proj.project.id,
        data: {
          projectId: proj.project.id,
          title: `INT05 Deliverable ${uid}`,
          clientVisible: true,
        },
      } as never);
      await updateDeliverableFn({
        data: { id: deliv.deliverable.id, status: "Submitted", clientVisible: true },
      });

      const inv = await createInvoiceFn({
        data: {
          title: `INT05 Sent Invoice ${uid}`,
          clientId: cliId,
          projectId: proj.project.id,
          items: [{ description: "Phase 1", quantity: 1, unitPriceCents: 250_000 }],
        },
      });
      cleanupInvoiceIds.push(inv.invoice.id);
      const app = await updateInvoiceStatusFn({
        data: { id: inv.invoice.id, expectedVersion: inv.invoice.version, nextStatus: "Approved" },
      });
      await updateInvoiceStatusFn({
        data: { id: inv.invoice.id, expectedVersion: app.invoice.version, nextStatus: "Sent" },
      });

      const ctrId = `int05-ctr-${uid}`;
      cleanupContractIds.push(ctrId);
      await getDb()
        .insert(contracts)
        .values({
          id: ctrId,
          clientId: cliId,
          title: `INT05 MSA ${uid}`,
          category: "Client Services Agreement",
          status: "Sent",
        });

      const prop = await createProposalFn({
        data: {
          title: `INT05 Proposal ${uid}`,
          clientId: cliId,
          lineItems: [{ title: "Retainer", quantity: 1, unitPriceCents: 150_000 }],
        },
      });
      cleanupProposalIds.push(prop.proposal.id);
      const pr1 = await transitionProposalFn({
        data: {
          proposalId: prop.proposal.id,
          toStatus: "In Review",
          expectedVersion: prop.proposal.version,
        },
      });
      const pr2 = await transitionProposalFn({
        data: {
          proposalId: prop.proposal.id,
          toStatus: "Approved",
          expectedVersion: pr1.proposal.version,
        },
      });
      await transitionProposalFn({
        data: {
          proposalId: prop.proposal.id,
          toStatus: "Sent",
          expectedVersion: pr2.proposal.version,
        },
      });

      const sess = await createClientSession(portalEmail, portalPass);
      setClientCookie(sess!.token);

      const dash = await getPortalDashboardFn();
      expect(dash.summary.projects.map((p) => p.id)).toContain(proj.project.id);
      expect(dash.summary.deliverables.map((d) => d.id)).toContain(deliv.deliverable.id);
      expect(dash.summary.invoices.map((i) => i.id)).toContain(inv.invoice.id);
      expect(dash.summary.contracts.map((c) => c.id)).toContain(ctrId);
      expect(dash.summary.proposals.map((p) => p.id)).toContain(prop.proposal.id);
    });

    it("INT06: Client Portal Ticket -> Staff Internal Note + Triage + Client Reply -> Resolved", async () => {
      const portalEmail = `int06-${uid}@example.com`;
      const portalPass = "Int06TicketPass!2026";
      const pUser = await createPortalAdminUserFn({
        data: {
          email: portalEmail,
          fullName: "INT06 Portal User",
          password: portalPass,
          clientId: clientAId,
        },
      });
      cleanupPortalUserIds.push(pUser.user.id);

      // Client creates ticket
      const sess = await createClientSession(portalEmail, portalPass);
      setClientCookie(sess!.token);
      const created = await createPortalTicketFn({
        data: {
          subject: `INT06 Connection Pool Saturation ${uid}`,
          description: "PgBouncer waiting clients spiked.",
          priority: "High",
        },
      });
      cleanupTicketIds.push(created.ticket.id);

      // Staff adds internal note, runs AI triage, replies publicly, and moves to Waiting for Customer
      setAdminCookie(superToken);
      await addSupportMessageFn({
        data: {
          ticketId: created.ticket.id,
          body: "INTERNAL_INT06_STAFF_NOTE",
          isInternalNote: true,
        },
      });
      const triage = await triageSupportTicketFn({ data: { ticketId: created.ticket.id } });
      expect(triage.triage.draftReply).not.toContain("INTERNAL_INT06_STAFF_NOTE");

      await addSupportMessageFn({
        data: {
          ticketId: created.ticket.id,
          body: triage.triage.draftReply,
          isInternalNote: false,
        },
      });
      const tktRow = (await getSupportTicketDetailFn({ data: { ticketId: created.ticket.id } }))
        .detail.ticket;
      const waiting = await updateSupportTicketStatusFn({
        data: {
          id: created.ticket.id,
          expectedVersion: tktRow.version,
          nextStatus: "Waiting for Customer",
        },
      });

      // Client checks thread (internal note hidden) and replies -> In Progress
      setClientCookie(sess!.token);
      const portalDetail = await getPortalTicketDetailFn({ data: { ticketId: created.ticket.id } });
      expect(portalDetail.messages.some((m) => m.body.includes("INTERNAL_INT06_STAFF_NOTE"))).toBe(
        false,
      );

      const replied = await replyPortalTicketFn({
        data: { ticketId: created.ticket.id, body: "Confirmed max_client_conn = 500." },
      });
      expect(replied.ticket?.status).toBe("In Progress");

      // Staff resolves ticket
      setAdminCookie(superToken);
      const refreshed = (await getSupportTicketDetailFn({ data: { ticketId: created.ticket.id } }))
        .detail.ticket;
      const resolved = await updateSupportTicketStatusFn({
        data: {
          id: created.ticket.id,
          expectedVersion: refreshed.version,
          nextStatus: "Resolved",
        },
      });
      expect(resolved.ticket.status).toBe("Resolved");
      expect(resolved.ticket.version).toBeGreaterThan(waiting.ticket.version);
    });

    it("INT07: Project Tasks + CRM Tasks -> /admin/my-tasks & /admin/calendar live sync + quick toggle", async () => {
      const proj = await createProjectFn({
        data: { name: `INT07 Sync ${uid}`, clientId: clientAId },
      });
      cleanupProjectIds.push(proj.project.id);

      const pTask = await createProjectTaskFn({
        data: {
          projectId: proj.project.id,
          title: `INT07 Project Task ${uid}`,
          assignedUserId: leadMgrId,
          dueDate: "2026-12-26",
        },
      });

      const crmTaskId = `int07-crm-${uid}`;
      cleanupCrmTaskIds.push(crmTaskId);
      await getDb()
        .insert(crmTasks)
        .values({
          id: crmTaskId,
          title: `INT07 CRM Task ${uid}`,
          assignedUserId: leadMgrId,
          dueAt: new Date("2026-12-26T10:00:00.000Z"),
          priority: "High",
        });

      setAdminCookie(leadMgrToken);
      const mine = await getMyTasksFn({ data: { scope: "mine" } });
      expect(mine.projectTasks.some((t) => t.id === pTask.task.id)).toBe(true);
      expect(mine.crmTasks.some((t) => t.id === crmTaskId)).toBe(true);

      await quickToggleCrmTaskFn({ data: { taskId: crmTaskId, completed: true } });
      const mineAfter = await getMyTasksFn({ data: { scope: "mine" } });
      expect(mineAfter.crmTasks.find((t) => t.id === crmTaskId)?.completedAt).not.toBeNull();

      const cal = await getCalendarEventsFn({ data: { month: "2026-12" } });
      expect(cal.events.some((e) => e.id === `ct-${crmTaskId}`)).toBe(true);
      // Lead Manager lacks projects:read, so project tasks are excluded for Lead Manager
      expect(cal.events.some((e) => e.id === `pt-${pTask.task.id}`)).toBe(false);

      // Super Admin sees both in calendar
      setAdminCookie(superToken);
      const superCal = await getCalendarEventsFn({ data: { month: "2026-12" } });
      expect(superCal.events.some((e) => e.id === `pt-${pTask.task.id}`)).toBe(true);
      expect(superCal.events.some((e) => e.id === `ct-${crmTaskId}`)).toBe(true);
    });

    it("INT08: Job Application -> AI Screening -> Hiring Transition -> HR Employee -> Project Member", async () => {
      const jobId = `int08-job-${uid}`;
      const appId = `int08-app-${uid}`;
      const ctrId = `int08-ctr-${uid}`;
      const candEmail = `int08-cand-${uid}@example.com`;
      cleanupJobIds.push(jobId);
      cleanupAppIds.push(appId);
      cleanupContractIds.push(ctrId);
      cleanupCandidateEmails.push(candEmail);

      const db = getDb();
      await db.insert(jobPostings).values({
        id: jobId,
        title: `Staff PostgreSQL Architect ${uid}`,
        category: "Database Engineering",
        status: "Published",
        content: "PostgreSQL, replication, AWS RDS, query tuning, high availability.",
      });
      await db.insert(jobApplications).values({
        id: appId,
        jobId,
        jobTitle: `Staff PostgreSQL Architect ${uid}`,
        candidateName: `Riley Candidate ${uid}`,
        candidateEmail: candEmail,
        resumeFilename: "riley-postgresql-dba-architect-resume.pdf",
        coverNote:
          "8 years database engineering managing PostgreSQL replication on AWS RDS, high availability clusters, and query tuning.",
        status: "New",
      });

      // 1. AI Screening
      const screened = await screenHiringCaseFn({ data: { applicationId: appId } });
      expect(screened.screening.score).toBeGreaterThanOrEqual(65);
      expect(screened.screening.shortlisted).toBe(true);

      const [appAfterScreen] = await db
        .select()
        .from(jobApplications)
        .where(eq(jobApplications.id, appId));
      expect(appAfterScreen?.aiScore).toBe(screened.screening.score);

      // 2. Hiring state transition with refreshed revision=1
      const client = await getPgPool().connect();
      try {
        await client.query("BEGIN");
        const nextStage = await operate(
          client as unknown as PoolClient,
          { userId: superId, email: superEmail, role: "Super Admin", isAuthorizedSignatory: false },
          { id: appId, revision: 1, action: "Review", fields: {} },
        );
        await client.query("COMMIT");
        expect(nextStage).toBe("Reviewed");
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client.release();
      }

      // 3. Signed Employment Contract + Finalized HR Personnel -> Assign to Project
      await db.insert(contracts).values({
        id: ctrId,
        category: "Employment Agreement",
        title: `INT08 Offer ${uid}`,
        status: "Signed",
      });
      await db
        .update(hiringCases)
        .set({ contract: ctrId, recruiter: superId })
        .where(eq(hiringCases.application, appId));
      await db.insert(personnel).values({
        application: appId,
        contract: ctrId,
        manager: "VP Engineering",
        start: "2026-12-26",
        engagement: "Full-time",
        tasks: ["Security Onboarding"],
        status: "Active",
      });

      const employees = await listEmployees();
      expect(employees.some((e) => e.personnelId === appId)).toBe(true);

      const proj = await createProjectFn({
        data: { name: `INT08 Staffed Project ${uid}`, clientId: clientAId },
      });
      cleanupProjectIds.push(proj.project.id);

      const memberRes = await addProjectMemberFn({
        data: {
          projectId: proj.project.id,
          personnelId: appId,
          memberRole: "Principal DBA",
          allocationPct: 100,
        },
      });
      expect(memberRes.member.personnelId).toBe(appId);

      const detail = await getProjectDetailFn({ data: { projectId: proj.project.id } });
      expect(detail.detail.members.some((m) => m.personnelId === appId)).toBe(true);
    });

    it("INT09: Executive BI RBAC & crm:view_values P0 Masking across all 5 modules + projectMargins + AI Executive Briefing", async () => {
      // Viewer: leads:read, projects:read, support:read — NO crm:view_values, NO finance:read, NO hr:read
      setAdminCookie(viewerToken);
      const viewerBi = await getBusinessIntelligenceFn({ data: { days: 30, currency: "USD" } });
      expect(viewerBi.crm?.canViewValues).toBe(false);
      expect(viewerBi.crm?.pipelineValueByCurrency).toBeNull();
      expect(viewerBi.finance).toBeNull();
      expect(viewerBi.hr).toBeNull();
      expect(viewerBi.projectMargins).toBeNull();

      const viewerBriefing = await generateBiBriefingFn({ data: { days: 30, currency: "USD" } });
      const viewerText = [
        viewerBriefing.briefing.headline,
        ...viewerBriefing.briefing.highlights,
        ...viewerBriefing.briefing.risks,
      ].join("\n");
      expect(viewerText).not.toContain("Finance (");
      expect(viewerText).not.toContain("People/HR:");

      // Super Admin: full 5 modules + projectMargins + AI Executive Briefing
      setAdminCookie(superToken);
      const superBi = await getBusinessIntelligenceFn({ data: { days: 30, currency: "USD" } });
      expect(superBi.crm?.canViewValues).toBe(true);
      expect(superBi.projects).not.toBeNull();
      expect(superBi.finance).not.toBeNull();
      expect(superBi.support).not.toBeNull();
      expect(superBi.hr).not.toBeNull();
      expect(Array.isArray(superBi.projectMargins)).toBe(true);

      const superBriefing = await generateBiBriefingFn({ data: { days: 30, currency: "USD" } });
      expect(superBriefing.ok).toBe(true);
      expect(superBriefing.briefing.highlights.length).toBeGreaterThan(0);
    });

    it("INT10: Multi-Instance CMS SSE (AUD-004) in-process PG LISTEN/NOTIFY delivery, echo suppression & isPublicSafeEvent filtering", async () => {
      expect(isPublicSafeEvent("content.published")).toBe(true);
      expect(isPublicSafeEvent("content.updated")).toBe(false);
      expect(isPublicSafeEvent("lead.created")).toBe(false);

      const dbUrl = getTestDbUrl();
      const prevDbUrl = process.env["DATABASE_URL"];
      process.env["DATABASE_URL"] = dbUrl;

      const localEvents: CmsEventPayload[] = [];
      const unsub = subscribeCmsUpdates((p) => localEvents.push(p));
      const observer = new pg.Client({ connectionString: dbUrl });
      const publisher = new pg.Client({ connectionString: dbUrl });

      try {
        expect(await ensurePgCmsListener()).toBe(true);
        await observer.connect();
        await observer.query(`LISTEN ${CMS_PG_CHANNEL}`);
        await publisher.connect();

        let resolveObserved!: (payload: string) => void;
        const observedPromise = new Promise<string>((res) => {
          resolveObserved = res;
        });
        observer.on("notification", (msg) => {
          if (msg.payload?.includes('"content.published"')) {
            resolveObserved(msg.payload);
          }
        });

        await emitCmsUpdateAndWait("content.published");
        const wirePayload = await Promise.race([
          observedPromise,
          new Promise<never>((_, rej) =>
            setTimeout(() => rej(new Error("INT10 PG NOTIFY observer timeout")), 4000),
          ),
        ]);
        const parsed = JSON.parse(wirePayload) as { instanceId: string; type: string };
        expect(parsed.instanceId).toBe(getCmsInstanceId());
        expect(parsed.type).toBe("content.published");

        // Echo suppression: local instance receives only once
        await new Promise((r) => setTimeout(r, 100));
        expect(localEvents.filter((e) => e.type === "content.published")).toHaveLength(1);

        // Remote instance NOTIFY arrives locally
        let resolveRemote!: (p: CmsEventPayload) => void;
        const remotePromise = new Promise<CmsEventPayload>((res) => {
          resolveRemote = res;
        });
        const unsubRemote = subscribeCmsUpdates((p) => {
          if (p.type === "settings.updated") resolveRemote(p);
        });
        try {
          const ts = Date.now();
          await publisher.query("SELECT pg_notify($1, $2)", [
            CMS_PG_CHANNEL,
            JSON.stringify({ instanceId: "int10-remote-b", type: "settings.updated", ts }),
          ]);
          const delivered = await Promise.race([
            remotePromise,
            new Promise<never>((_, rej) =>
              setTimeout(() => rej(new Error("INT10 remote NOTIFY timeout")), 4000),
            ),
          ]);
          expect(delivered).toEqual({ type: "settings.updated", ts });
        } finally {
          unsubRemote();
        }
      } finally {
        unsub();
        await observer.end().catch(() => {});
        await publisher.end().catch(() => {});
        await closeCmsEventsListener();
        if (prevDbUrl === undefined) delete process.env["DATABASE_URL"];
        else process.env["DATABASE_URL"] = prevDbUrl;
      }
    });
  },
);

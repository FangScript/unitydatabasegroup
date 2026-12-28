import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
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

import { closeDbPool, getDb } from "@/db/client.server";
import { authenticateAdmin, clearRateLimit, hashPassword } from "@/db/repositories/auth.repository";
import {
  addClientMembership,
  addClientPortalTicketReply,
  createClientPortalUser,
  getClientPortalSessionContext,
  getClientPortalTicketDetail,
  removeClientMembership,
  resetClientPortalUserPassword,
  switchClientPortalOrganization,
  updateClientPortalUserStatus,
} from "@/db/repositories/client-portal.repository";
import {
  createInvoice,
  getFinanceReportData,
  getInvoiceDetail,
  reviewExpense,
  updateInvoiceStatus,
} from "@/db/repositories/finance.repository";
import {
  createEmployeeDocument,
  createLeaveRequest,
  getHrMetrics,
  listEmployees,
  recordAttendance,
} from "@/db/repositories/hr.repository";
import {
  approveTimeEntry,
  createDeliverable,
  createMilestone,
  createProject,
  createProjectTask,
  logTimeEntry,
  updateDeliverable,
  updateMilestoneStatus,
  updateProjectTaskDetails,
} from "@/db/repositories/projects.repository";
import { assignTicket, createTicket, getTicketDetail } from "@/db/repositories/support.repository";
import {
  adminUsers,
  auditLogs,
  candidates,
  clients,
  clientSessions,
  clientUsers,
  contracts,
  crmTasks,
  hiringCases,
  hiringEvents,
  hiringMail,
  invoices,
  jobApplications,
  jobPostings,
  payments,
  personnel,
  projects,
  supportTickets,
} from "@/db/schema";
import {
  getBusinessIntelligenceFn,
  getCalendarEventsFn,
  getMyTasksFn,
  parseStrictIsoDate,
  quickToggleCrmTaskFn,
} from "@/lib/enterprise-workspace";
import {
  createInvoiceFn,
  getFinanceWorkspaceFn,
  getInvoiceDetailFn,
  recordExpenseFn,
  recordPaymentFn,
  reviewExpenseFn,
  updateInvoiceStatusFn,
} from "@/lib/finance-admin";
import {
  ALLOWED_EMPLOYEE_DOC_MIME_TYPES,
  createEmployeeDocumentFn,
  createLeaveRequestFn,
  getHrWorkspaceFn,
  listEmployeeDocumentsFn,
  recordAttendanceFn,
  reviewLeaveRequestFn,
} from "@/lib/hr-admin";
import {
  addPortalMembershipFn,
  createPortalAdminUserFn,
  createPortalTicketFn,
  getPortalDashboardFn,
  getPortalSessionFn,
  getPortalTicketDetailFn,
  listPortalAdminWorkspaceFn,
  loginClientPortalFn,
  logoutClientPortalFn,
  removePortalMembershipFn,
  replyPortalTicketFn,
  resetPortalUserPasswordFn,
  switchPortalClientFn,
  updatePortalUserStatusFn,
} from "@/lib/portal-server";
import {
  approveTimeEntryFn,
  createDeliverableFn,
  createMilestoneFn,
  createProjectFn,
  createProjectTaskFn,
  getProjectsWorkspaceFn,
  logTimeEntryFn,
  updateDeliverableFn,
  updateMilestoneStatusFn,
  updateProjectTaskFn,
} from "@/lib/projects-admin";
import { hasPermission, type Permission } from "@/lib/rbac";
import {
  addSupportMessageFn,
  assignSupportTicketFn,
  createSupportTicketFn,
  getSupportTicketDetailFn,
  getSupportWorkspaceFn,
} from "@/lib/support-admin";

describe("Enterprise Vertical (Wave 3) — Pure Validators, Date Guards & RBAC Projections", () => {
  it("validates strict ISO YYYY-MM-DD dates and rejects calendar rollovers or malformed strings", () => {
    expect(parseStrictIsoDate("2026-12-26")).toBe("2026-12-26");
    expect(parseStrictIsoDate(" 2024-02-29 ")).toBe("2024-02-29"); // leap year valid

    const invalidInputs = [
      "",
      "   ",
      null,
      undefined,
      "2026-02-30",
      "2026-02-29", // 2026 is not a leap year
      "2026-13-01",
      "2026-00-10",
      "2026-04-31",
      "2026/12/26",
      "2026-12-26T10:00:00Z",
      "TBD",
    ];
    for (const raw of invalidInputs) {
      expect(parseStrictIsoDate(raw)).toBeNull();
    }
  });

  it("exposes expected employee document MIME allowlist", () => {
    expect(ALLOWED_EMPLOYEE_DOC_MIME_TYPES).toEqual([
      "application/pdf",
      "text/plain",
      "image/png",
      "image/jpeg",
      "image/webp",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ]);
  });

  it("enforces Wave 3 RBAC matrix across Projects, Finance, Support, HR, and BI monetary projections", () => {
    const cases: Array<{ role: string; perm: Permission; expected: boolean }> = [
      // Finance split: read vs approve
      { role: "Super Admin", perm: "finance:read", expected: true },
      { role: "Super Admin", perm: "finance:approve", expected: true },
      { role: "Administrator", perm: "finance:read", expected: true },
      { role: "Administrator", perm: "finance:approve", expected: false },
      { role: "Lead Manager", perm: "finance:read", expected: false },
      { role: "Viewer", perm: "finance:read", expected: false },

      // Projects & Time
      { role: "Super Admin", perm: "projects:manage", expected: true },
      { role: "Administrator", perm: "projects:manage", expected: true },
      { role: "Administrator", perm: "time:approve", expected: true },
      { role: "Viewer", perm: "projects:read", expected: true },
      { role: "Viewer", perm: "projects:write", expected: false },
      { role: "Viewer", perm: "projects:manage", expected: false },
      { role: "Viewer", perm: "time:write", expected: false },
      { role: "Viewer", perm: "time:approve", expected: false },
      { role: "Lead Manager", perm: "projects:read", expected: false },

      // Support
      { role: "Super Admin", perm: "support:manage", expected: true },
      { role: "Administrator", perm: "support:write", expected: true },
      { role: "Administrator", perm: "support:manage", expected: true },
      { role: "Viewer", perm: "support:read", expected: true },
      { role: "Viewer", perm: "support:write", expected: false },
      { role: "Viewer", perm: "support:manage", expected: false },
      { role: "Content Editor", perm: "support:read", expected: false },

      // HR
      { role: "Super Admin", perm: "hr:read", expected: true },
      { role: "Super Admin", perm: "hr:manage", expected: true },
      { role: "Administrator", perm: "hr:read", expected: true },
      { role: "Administrator", perm: "hr:manage", expected: true },
      { role: "Lead Manager", perm: "hr:read", expected: false },
      { role: "Viewer", perm: "hr:read", expected: false },
      { role: "Viewer", perm: "hr:manage", expected: false },

      // BI CRM monetary value projection
      { role: "Lead Manager", perm: "crm:view_values", expected: true },
      { role: "Viewer", perm: "leads:read", expected: true },
      { role: "Viewer", perm: "crm:view_values", expected: false },
    ];

    for (const c of cases) {
      expect(hasPermission(c.role, c.perm)).toBe(c.expected);
    }
  });

  it("accepts zero-argument optional filters on GET workspace server functions without Zod errors", async () => {
    mockCookies.clear();
    const zeroArgGetters = [
      () => getProjectsWorkspaceFn(),
      () => getFinanceWorkspaceFn(),
      () => getSupportWorkspaceFn(),
      () => getHrWorkspaceFn(),
      () => listPortalAdminWorkspaceFn(),
      () => getMyTasksFn(),
      () => getCalendarEventsFn(),
      () => getBusinessIntelligenceFn(),
    ];

    for (const invoke of zeroArgGetters) {
      await expect(invoke()).rejects.toThrow(/Unauthorized|PostgreSQL DATABASE_URL is required/);
    }
  });
});

const HAS_TEST_DB = Boolean(process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"]);

describe.skipIf(!HAS_TEST_DB)("Enterprise Vertical (Wave 3) — PostgreSQL 16 Integration", () => {
  const uid = crypto.randomBytes(4).toString("hex");
  const superId = `w3-super-${uid}`;
  const superEmail = `w3-super-${uid}@unity.test`;
  const adminId = `w3-admin-${uid}`;
  const adminEmail = `w3-admin-${uid}@unity.test`;
  const leadMgrId = `w3-lm-${uid}`;
  const leadMgrEmail = `w3-lm-${uid}@unity.test`;
  const viewerId = `w3-viewer-${uid}`;
  const viewerEmail = `w3-viewer-${uid}@unity.test`;

  const clientAId = `w3-cli-a-${uid}`;
  const clientBId = `w3-cli-b-${uid}`;

  const jobId = `w3-job-${uid}`;
  const appId = `w3-app-${uid}`;
  const contractId = `w3-ctr-${uid}`;

  let superToken = "";
  let adminToken = "";
  let leadMgrToken = "";
  let viewerToken = "";

  const createdProjectIds: string[] = [];
  const createdInvoiceIds: string[] = [];
  const createdTicketIds: string[] = [];
  const createdPortalUserIds: string[] = [];
  const createdCrmTaskIds: string[] = [];
  const createdExpenseIds: string[] = [];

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
    const pass = "Wave3StrongPass!2026";
    const passwordHash = hashPassword(pass);

    await db.insert(adminUsers).values([
      {
        id: superId,
        name: "Wave3 Super Admin",
        email: superEmail,
        role: "Super Admin",
        status: "Active",
        passwordHash,
      },
      {
        id: adminId,
        name: "Wave3 Administrator",
        email: adminEmail,
        role: "Administrator",
        status: "Active",
        passwordHash,
      },
      {
        id: leadMgrId,
        name: "Wave3 Lead Manager",
        email: leadMgrEmail,
        role: "Lead Manager",
        status: "Active",
        passwordHash,
      },
      {
        id: viewerId,
        name: "Wave3 Viewer",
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
      throw new Error("Failed to authenticate synthetic Wave 3 admin users.");
    }
    superToken = sAuth.token;
    adminToken = aAuth.token;
    leadMgrToken = lAuth.token;
    viewerToken = vAuth.token;

    await db.insert(clients).values([
      {
        id: clientAId,
        companyName: `Alpha Tenant ${uid}`,
        email: `alpha-${uid}@example.com`,
      },
      {
        id: clientBId,
        companyName: `Beta Tenant ${uid}`,
        email: `beta-${uid}@example.com`,
      },
    ]);

    // Seed valid HR personnel chain (0009_hiring triggers auto-create candidate_profiles, hiring_cases, hiring_events & hiring_mail)
    await db.insert(jobPostings).values({
      id: jobId,
      title: `Database Reliability Engineer ${uid}`,
      status: "Published",
    });
    await db.insert(jobApplications).values({
      id: appId,
      jobId,
      jobTitle: `Database Reliability Engineer ${uid}`,
      candidateName: `Jordan Personnel ${uid}`,
      candidateEmail: `jordan-hr-${uid}@example.com`,
      status: "New",
    });
    await db.insert(contracts).values({
      id: contractId,
      category: "Employment",
      title: `Employment Agreement ${uid}`,
      status: "Signed",
    });
    await db
      .update(hiringCases)
      .set({ recruiter: superId, contract: contractId })
      .where(eq(hiringCases.application, appId));
    await db.insert(personnel).values({
      application: appId,
      contract: contractId,
      manager: "Director of Engineering",
      start: "2026-01-15",
      engagement: "Full-time",
      tasks: ["Security Onboarding"],
      status: "Active",
    });
  });

  beforeEach(() => {
    setAdminCookie(superToken);
  });

  afterAll(async () => {
    const db = getDb();
    try {
      if (createdCrmTaskIds.length > 0) {
        await db.delete(crmTasks).where(inArray(crmTasks.id, createdCrmTaskIds));
      }
      if (createdTicketIds.length > 0) {
        await db.delete(supportTickets).where(inArray(supportTickets.id, createdTicketIds));
      }
      if (createdInvoiceIds.length > 0) {
        await db.delete(payments).where(inArray(payments.invoiceId, createdInvoiceIds));
        await db.delete(invoices).where(inArray(invoices.id, createdInvoiceIds));
      }
      if (createdExpenseIds.length > 0) {
        const { expenses } = await import("@/db/schema");
        await db.delete(expenses).where(inArray(expenses.id, createdExpenseIds));
      }
      if (createdProjectIds.length > 0) {
        await db.delete(projects).where(inArray(projects.id, createdProjectIds));
      }
      if (createdPortalUserIds.length > 0) {
        await db
          .delete(clientSessions)
          .where(inArray(clientSessions.clientUserId, createdPortalUserIds));
        await db.delete(clientUsers).where(inArray(clientUsers.id, createdPortalUserIds));
      }
      await db.delete(personnel).where(eq(personnel.application, appId));
      await db.delete(hiringMail).where(eq(hiringMail.application, appId));
      await db.delete(hiringEvents).where(eq(hiringEvents.application, appId));
      await db.delete(hiringCases).where(eq(hiringCases.application, appId));
      await db.delete(contracts).where(eq(contracts.id, contractId));
      await db.delete(candidates).where(eq(candidates.email, `jordan-hr-${uid}@example.com`));
      await db.delete(jobApplications).where(eq(jobApplications.id, appId));
      await db.delete(jobPostings).where(eq(jobPostings.id, jobId));
      await db.delete(clients).where(inArray(clients.id, [clientAId, clientBId]));
      await db
        .delete(auditLogs)
        .where(inArray(auditLogs.actorUserId, [superId, adminId, leadMgrId, viewerId]));
      await db
        .delete(adminUsers)
        .where(inArray(adminUsers.id, [superId, adminId, leadMgrId, viewerId]));
    } finally {
      await closeDbPool();
    }
  });

  it("Projects: enforces cross-FK guards, task detail updates, milestone lifecycle, time approvals, deliverables, and RBAC", async () => {
    const db = getDb();
    const p1Res = await createProjectFn({
      data: {
        name: `Alpha HA Cluster ${uid}`,
        clientId: clientAId,
        priority: "High",
        budgetCents: 1_500_000,
        startDate: "2026-12-01",
        targetDate: "2027-01-31",
      },
    });
    const p2Res = await createProjectFn({
      data: {
        name: `Beta DR Cluster ${uid}`,
        clientId: clientBId,
      },
    });
    createdProjectIds.push(p1Res.project.id, p2Res.project.id);

    const msP1 = await createMilestoneFn({
      data: { projectId: p1Res.project.id, title: "Phase 1 Cutover", dueDate: "2026-12-28" },
    });
    const msP2 = await createMilestone({
      projectId: p2Res.project.id,
      title: "Other Project Milestone",
    });

    // Cross-FK guard: milestone from p2 rejected on p1 task & deliverable
    await expect(
      createProjectTaskFn({
        data: {
          projectId: p1Res.project.id,
          milestoneId: msP2.id,
          title: "Illegal cross-project task",
        },
      }),
    ).rejects.toThrow(/Milestone does not belong to the specified project/);

    await expect(
      createDeliverable({
        projectId: p1Res.project.id,
        milestoneId: msP2.id,
        title: "Illegal cross-project deliverable",
      }),
    ).rejects.toThrow(/Milestone does not belong to the specified project/);

    const taskP1 = await createProjectTaskFn({
      data: {
        projectId: p1Res.project.id,
        milestoneId: msP1.milestone.id,
        title: "Configure streaming replication",
        assignedUserId: adminId,
        dueDate: "2026-12-27",
        estimatedMinutes: 180,
      },
    });
    const taskP2 = await createProjectTask({
      projectId: p2Res.project.id,
      title: "Beta task",
    });

    // Cross-FK guard: parentTaskId & time-entry taskId from another project rejected
    await expect(
      createProjectTask({
        projectId: p1Res.project.id,
        parentTaskId: taskP2.id,
        title: "Illegal child task",
      }),
    ).rejects.toThrow(/Parent task does not belong to the specified project/);

    await expect(
      logTimeEntryFn({
        data: {
          projectId: p1Res.project.id,
          taskId: taskP2.id,
          workDate: "2026-12-26",
          durationMinutes: 60,
        },
      }),
    ).rejects.toThrow(/Task does not belong to the specified project/);

    // updateProjectTaskDetails rejects cross-project milestoneId and enforces optimistic concurrency
    await expect(
      updateProjectTaskDetails(taskP1.task.id, taskP1.task.version, { milestoneId: msP2.id }),
    ).rejects.toThrow(/Milestone does not belong to the specified project/);

    const updatedTask = await updateProjectTaskFn({
      data: {
        id: taskP1.task.id,
        expectedVersion: taskP1.task.version,
        title: "Configure synchronous replication",
        priority: "Urgent",
        status: "Done",
      },
    });
    expect(updatedTask.task.version).toBe(taskP1.task.version + 1);
    expect(updatedTask.task.status).toBe("Done");
    expect(updatedTask.task.completedAt).not.toBeNull();

    await expect(
      updateProjectTaskFn({
        data: {
          id: taskP1.task.id,
          expectedVersion: taskP1.task.version, // stale
          title: "Stale update",
        },
      }),
    ).rejects.toThrow(/conflict/i);

    // updateMilestoneStatus lifecycle
    const msInProg = await updateMilestoneStatusFn({
      data: { id: msP1.milestone.id, nextStatus: "In Progress" },
    });
    expect(msInProg.milestone.status).toBe("In Progress");
    expect(msInProg.milestone.completedAt).toBeNull();

    const msCompleted = await updateMilestoneStatus(msP1.milestone.id, "Completed");
    expect(msCompleted.completedAt).not.toBeNull();

    // Time entry logging & approval + Viewer RBAC denial
    const logged = await logTimeEntryFn({
      data: {
        projectId: p1Res.project.id,
        taskId: taskP1.task.id,
        workDate: "2026-12-26",
        durationMinutes: 90,
        isBillable: true,
        description: "Replication verification",
      },
    });

    setAdminCookie(viewerToken);
    const viewerWs = await getProjectsWorkspaceFn();
    expect(viewerWs.permissions.canRead).toBe(true);
    expect(viewerWs.permissions.canWrite).toBe(false);
    expect(viewerWs.permissions.canApproveTime).toBe(false);
    await expect(
      approveTimeEntryFn({ data: { id: logged.timeEntry.id, decision: "Approved" } }),
    ).rejects.toThrow(/Forbidden: requires time:approve/);

    setAdminCookie(adminToken);
    const approvedTime = await approveTimeEntryFn({
      data: { id: logged.timeEntry.id, decision: "Approved" },
    });
    expect(approvedTime.timeEntry.status).toBe("Approved");
    expect(approvedTime.timeEntry.approvedBy).toBe(adminId);

    const directReject = await approveTimeEntry(logged.timeEntry.id, "Rejected", superId);
    expect(directReject.status).toBe("Rejected");

    // Deliverable clientVisible & status approval
    const deliv = await createDeliverableFn({
      data: {
        projectId: p1Res.project.id,
        milestoneId: msP1.milestone.id,
        title: "HA Architecture Dossier",
        clientVisible: false,
      },
    });
    expect(deliv.deliverable.clientVisible).toBe(false);

    const publishedDeliv = await updateDeliverableFn({
      data: {
        id: deliv.deliverable.id,
        status: "Approved",
        clientVisible: true,
        feedback: "Signed off by principal architect",
      },
    });
    expect(publishedDeliv.deliverable.clientVisible).toBe(true);
    expect(publishedDeliv.deliverable.status).toBe("Approved");
    expect(publishedDeliv.deliverable.approvedAt).not.toBeNull();

    const revertedDeliv = await updateDeliverable(deliv.deliverable.id, {
      status: "Changes Requested",
      clientVisible: false,
    });
    expect(revertedDeliv.clientVisible).toBe(false);
    expect(revertedDeliv.approvedAt).toBeNull();

    // Audit log check
    const logs = await db
      .select()
      .from(auditLogs)
      .where(
        and(eq(auditLogs.entityId, p1Res.project.id), eq(auditLogs.action, "project.created")),
      );
    expect(logs.length).toBeGreaterThanOrEqual(1);
  });

  it("Finance: enforces transition graph, paid-invoice void/draft guard, RBAC split, expenses, and currency-scoped reports", async () => {
    // Administrator (finance:read only) can create draft invoices and submit expenses, but cannot approve/pay/void
    setAdminCookie(adminToken);
    const invRes = await createInvoiceFn({
      data: {
        title: `Managed DBA Retainer ${uid}`,
        clientId: clientAId,
        currency: "USD",
        issueDate: "2026-12-01",
        dueDate: "2020-01-15", // overdue once Approved/Sent
        items: [{ description: "Monthly DBA", quantity: 1, unitPriceCents: 500_000 }],
      },
    });
    createdInvoiceIds.push(invRes.invoice.id);

    await expect(
      updateInvoiceStatusFn({
        data: {
          id: invRes.invoice.id,
          expectedVersion: invRes.invoice.version,
          nextStatus: "Approved",
        },
      }),
    ).rejects.toThrow(/Forbidden: requires finance:approve/);

    const expRes = await recordExpenseFn({
      data: {
        category: "Cloud Infra",
        description: `AWS Snapshot ${uid}`,
        currency: "USD",
        amountCents: 25_000,
        incurredDate: "2026-12-20",
      },
    });
    createdExpenseIds.push(expRes.expense.id);

    await expect(
      reviewExpenseFn({ data: { id: expRes.expense.id, decision: "Approved" } }),
    ).rejects.toThrow(/Forbidden: requires finance:approve/);

    // Super Admin (finance:approve) exercises transition graph
    setAdminCookie(superToken);

    // Invalid shortcut: Draft -> Sent rejected
    await expect(
      updateInvoiceStatusFn({
        data: {
          id: invRes.invoice.id,
          expectedVersion: invRes.invoice.version,
          nextStatus: "Sent",
        },
      }),
    ).rejects.toThrow(/Invalid invoice status transition from Draft to Sent/);

    const approved = await updateInvoiceStatusFn({
      data: {
        id: invRes.invoice.id,
        expectedVersion: invRes.invoice.version,
        nextStatus: "Approved",
      },
    });
    expect(approved.invoice.status).toBe("Approved");
    expect(approved.invoice.approvedBy).toBe(superId);

    const sent = await updateInvoiceStatusFn({
      data: {
        id: invRes.invoice.id,
        expectedVersion: approved.invoice.version,
        nextStatus: "Sent",
      },
    });
    expect(sent.invoice.status).toBe("Sent");
    expect(sent.invoice.issuedAt).not.toBeNull();

    // Stale version conflict check
    await expect(
      updateInvoiceStatus(invRes.invoice.id, approved.invoice.version, "Void", superId),
    ).rejects.toThrow(/conflict/i);

    // Record partial payment -> Partially Paid, then guard against Void / Draft
    const partialPay = await recordPaymentFn({
      data: {
        invoiceId: invRes.invoice.id,
        amountCents: 200_000,
        method: "ACH",
        referenceCode: `ACH-${uid}`,
      },
    });
    expect(partialPay.invoice.status).toBe("Partially Paid");

    await expect(
      updateInvoiceStatusFn({
        data: {
          id: invRes.invoice.id,
          expectedVersion: partialPay.invoice.version,
          nextStatus: "Void",
        },
      }),
    ).rejects.toThrow(/Cannot void or revert an invoice that has recorded payments/);

    await expect(
      updateInvoiceStatusFn({
        data: {
          id: invRes.invoice.id,
          expectedVersion: partialPay.invoice.version,
          nextStatus: "Draft",
        },
      }),
    ).rejects.toThrow(/Cannot void or revert an invoice that has recorded payments/);

    // Complete payment -> Paid -> Void still rejected, Archived allowed
    const finalPay = await recordPaymentFn({
      data: {
        invoiceId: invRes.invoice.id,
        amountCents: 300_000,
        method: "Wire",
      },
    });
    expect(finalPay.invoice.status).toBe("Paid");

    await expect(
      updateInvoiceStatus(invRes.invoice.id, finalPay.invoice.version, "Void", superId),
    ).rejects.toThrow(/Cannot void or revert an invoice that has recorded payments/);

    // Void path on an unpaid invoice
    const unpaidInv = await createInvoice({
      title: `Unpaid Voidable ${uid}`,
      clientId: clientAId,
      currency: "USD",
      dueDate: "2020-02-01", // overdue
      items: [{ description: "Audit", quantity: 1, unitPriceCents: 100_000 }],
    });
    createdInvoiceIds.push(unpaidInv.id);

    // Create an EUR invoice to verify strict currency scoping in getFinanceReportData
    const eurInv = await createInvoice({
      title: `EUR Isolated ${uid}`,
      clientId: clientBId,
      currency: "EUR",
      dueDate: "2020-03-01",
      items: [{ description: "EU Advisory", quantity: 1, unitPriceCents: 750_000 }],
    });
    createdInvoiceIds.push(eurInv.id);

    // getInvoiceDetailFn
    const detailRes = await getInvoiceDetailFn({ data: { invoiceId: invRes.invoice.id } });
    expect(detailRes.items).toHaveLength(1);
    expect(detailRes.payments).toHaveLength(2);
    expect(await getInvoiceDetail("non-existent-inv")).toBeNull();

    // reviewExpenseFn
    const reviewedExp = await reviewExpenseFn({
      data: { id: expRes.expense.id, decision: "Approved" },
    });
    expect(reviewedExp.expense.status).toBe("Approved");
    await expect(reviewExpense("non-existent-exp", "Rejected", superId)).rejects.toThrow(
      /Expense not found/,
    );

    // Currency-scoped finance report & overdue calculation
    const usdReport = await getFinanceReportData("USD");
    expect(usdReport.currency).toBe("USD");
    expect(usdReport.overdueInvoices.some((i) => i.id === unpaidInv.id)).toBe(true);
    expect(usdReport.overdueInvoices.some((i) => i.id === invRes.invoice.id)).toBe(false); // Paid
    expect(usdReport.overdueInvoices.some((i) => i.id === eurInv.id)).toBe(false); // EUR excluded

    const eurReport = await getFinanceReportData("EUR");
    expect(eurReport.overdueInvoices.some((i) => i.id === eurInv.id)).toBe(true);
    expect(eurReport.overdueInvoices.some((i) => i.id === unpaidInv.id)).toBe(false);

    // Transition unpaid invoice to Void -> Archived (terminal)
    const voided = await updateInvoiceStatus(unpaidInv.id, unpaidInv.version, "Void", superId);
    expect(voided.status).toBe("Void");
    const archived = await updateInvoiceStatus(unpaidInv.id, voided.version, "Archived", superId);
    expect(archived.status).toBe("Archived");
    await expect(
      updateInvoiceStatus(unpaidInv.id, archived.version, "Draft", superId),
    ).rejects.toThrow(/Invalid invoice status transition/);
  });

  it("Support: enforces assignTicket concurrency and staff vs Client Portal internal-note/tenant isolation", async () => {
    const tktRes = await createSupportTicketFn({
      data: {
        clientId: clientAId,
        subject: `WAL Archiver Latency ${uid}`,
        priority: "High",
        description: "Replication lag spike",
      },
    });
    createdTicketIds.push(tktRes.ticket.id);
    expect(tktRes.ticket.status).toBe("Open");

    // Viewer cannot assign tickets (support:manage)
    setAdminCookie(viewerToken);
    await expect(
      assignSupportTicketFn({
        data: {
          id: tktRes.ticket.id,
          expectedVersion: tktRes.ticket.version,
          assignedUserId: adminId,
        },
      }),
    ).rejects.toThrow(/Forbidden: requires support:manage/);

    // Assign with optimistic concurrency
    setAdminCookie(superToken);
    const assigned = await assignSupportTicketFn({
      data: {
        id: tktRes.ticket.id,
        expectedVersion: tktRes.ticket.version,
        assignedUserId: adminId,
      },
    });
    expect(assigned.ticket.status).toBe("Assigned");
    expect(assigned.ticket.assignedUserId).toBe(adminId);
    expect(assigned.ticket.version).toBe(tktRes.ticket.version + 1);

    await expect(assignTicket(tktRes.ticket.id, tktRes.ticket.version, superId)).rejects.toThrow(
      /conflict/i,
    );

    // Add internal note and public staff reply
    await addSupportMessageFn({
      data: {
        ticketId: tktRes.ticket.id,
        body: "INTERNAL: Check NVMe queue depth on replica-2",
        isInternalNote: true,
      },
    });
    await addSupportMessageFn({
      data: {
        ticketId: tktRes.ticket.id,
        body: "We are analyzing your WAL throughput and will update shortly.",
        isInternalNote: false,
      },
    });

    // Staff detail includes internal notes
    const staffDetail = await getSupportTicketDetailFn({ data: { ticketId: tktRes.ticket.id } });
    expect(staffDetail.detail.messages).toHaveLength(2);
    expect(staffDetail.detail.messages.some((m) => m.isInternalNote)).toBe(true);
    expect(
      (await getTicketDetail(tktRes.ticket.id, { includeInternalNotes: true }))?.messages,
    ).toHaveLength(2);

    // Client Portal detail hides internal notes for clientA and returns null for clientB
    const portalClientADetail = await getClientPortalTicketDetail(clientAId, tktRes.ticket.id);
    expect(portalClientADetail).not.toBeNull();
    expect(portalClientADetail?.messages).toHaveLength(1);
    expect(portalClientADetail?.messages[0]?.body).not.toContain("INTERNAL:");

    const portalClientBDetail = await getClientPortalTicketDetail(clientBId, tktRes.ticket.id);
    expect(portalClientBDetail).toBeNull();
  });

  it("HR: validates personnelId existence, lists employees/metrics, and validates employee documents", async () => {
    const missingPersonnel = `missing-pers-${uid}`;
    await expect(
      createLeaveRequest({
        personnelId: missingPersonnel,
        startDate: "2026-12-28",
        endDate: "2026-12-29",
      }),
    ).rejects.toThrow("Employee personnel record not found");

    await expect(
      recordAttendance({
        personnelId: missingPersonnel,
        workDate: "2026-12-26",
      }),
    ).rejects.toThrow("Employee personnel record not found");

    await expect(
      createEmployeeDocument({
        personnelId: missingPersonnel,
        title: "Missing Doc",
        storageKey: "employee-docs/missing.pdf",
      }),
    ).rejects.toThrow("Employee personnel record not found");

    // Viewer denied HR access
    setAdminCookie(viewerToken);
    await expect(getHrWorkspaceFn()).rejects.toThrow(/Forbidden: requires hr:read/);

    // Administrator can read and manage HR
    setAdminCookie(adminToken);
    const employees = await listEmployees();
    const match = employees.find((e) => e.personnelId === appId);
    expect(match).toBeDefined();
    expect(match?.candidateName).toBe(`Jordan Personnel ${uid}`);
    expect(match?.contractId).toBe(contractId);

    const today = new Date().toISOString().slice(0, 10);
    await recordAttendanceFn({
      data: {
        personnelId: appId,
        workDate: today,
        status: "Present",
        minutesWorked: 480,
        notes: "On-site shift",
      },
    });

    const leaveRes = await createLeaveRequestFn({
      data: {
        personnelId: appId,
        category: "Annual",
        startDate: "2027-01-10",
        endDate: "2027-01-12",
        daysRequested: 3,
        reason: "Family travel",
      },
    });
    expect(leaveRes.leaveRequest.status).toBe("Pending");

    const metricsBefore = await getHrMetrics();
    expect(metricsBefore.totalPersonnel).toBeGreaterThanOrEqual(1);
    expect(metricsBefore.pendingLeaveRequests).toBeGreaterThanOrEqual(1);
    expect(metricsBefore.attendanceRecordsToday).toBeGreaterThanOrEqual(1);

    const reviewedLeave = await reviewLeaveRequestFn({
      data: { id: leaveRes.leaveRequest.id, decision: "Approved" },
    });
    expect(reviewedLeave.leaveRequest.status).toBe("Approved");

    // StorageKey & MIME validation in createEmployeeDocumentFn
    const badStorageKeys = [
      "../etc/passwd",
      "employee-docs/../secret.pdf",
      "https://evil.example.com/offer.pdf",
      "javascript:alert(1)",
      "data:text/plain,hello",
      "employee-docs\\win.pdf",
      "/private/offer.pdf",
    ];
    for (const badKey of badStorageKeys) {
      await expect(
        createEmployeeDocumentFn({
          data: {
            personnelId: appId,
            title: "Bad Key Doc",
            storageKey: badKey,
            mimeType: "application/pdf",
          },
        }),
      ).rejects.toThrow(/Invalid storageKey/);
    }

    await expect(
      createEmployeeDocumentFn({
        data: {
          personnelId: appId,
          title: "Bad Mime Doc",
          storageKey: "employee-docs/script.html",
          mimeType: "text/html",
        },
      }),
    ).rejects.toThrow(/Unsupported document MIME type/);

    const validDoc = await createEmployeeDocumentFn({
      data: {
        personnelId: appId,
        title: "Signed NDA Copy",
        category: "Compliance",
        storageKey: `employee-docs/nda-${uid}.pdf`,
        mimeType: "application/pdf",
      },
    });
    expect(validDoc.document.storageKey).toBe(`employee-docs/nda-${uid}.pdf`);

    const docsList = await listEmployeeDocumentsFn({ data: { personnelId: appId } });
    expect(docsList.documents.some((d) => d.id === validDoc.document.id)).toBe(true);
  });

  it("Client Portal: enforces lifecycle, duplicate/missing guards, org switch, membership removal, status/password revocation, ticket replies, and strict session isolation", async () => {
    const portalEmail = `portal-user-${uid}@example.com`;
    const initialPassword = "PortalInitialPass!2026";
    const resetPassword = "PortalResetPass!2026";

    // Admin creates portal user for clientA (Super Admin has users:manage)
    setAdminCookie(superToken);
    const created = await createPortalAdminUserFn({
      data: {
        email: portalEmail,
        fullName: "Taylor Portal",
        password: initialPassword,
        clientId: clientAId,
        role: "Client Administrator",
      },
    });
    createdPortalUserIds.push(created.user.id);

    // Duplicate email & missing client guards
    await expect(
      createClientPortalUser({
        email: portalEmail.toUpperCase(),
        fullName: "Dup",
        password: initialPassword,
        clientId: clientAId,
      }),
    ).rejects.toThrow("A portal user with this email already exists.");

    await expect(
      createClientPortalUser({
        email: `other-${uid}@example.com`,
        fullName: "No Org",
        password: initialPassword,
        clientId: `missing-cli-${uid}`,
      }),
    ).rejects.toThrow("Client organization not found.");

    // addClientMembership duplicate / missing guards + adding clientB
    await expect(
      addClientMembership({ clientUserId: created.user.id, clientId: clientAId }),
    ).rejects.toThrow("User is already a member of this client organization.");

    await expect(
      addClientMembership({ clientUserId: `missing-u-${uid}`, clientId: clientBId }),
    ).rejects.toThrow("Portal user not found.");

    await expect(
      addClientMembership({ clientUserId: created.user.id, clientId: `missing-c-${uid}` }),
    ).rejects.toThrow("Client organization not found.");

    await addPortalMembershipFn({
      data: { clientUserId: created.user.id, clientId: clientBId, role: "Client User" },
    });

    // Strict session isolation: unity_admin_session CANNOT authenticate /portal endpoints
    setAdminCookie(superToken);
    expect(await getPortalSessionFn()).toEqual({ authenticated: false });
    await expect(getPortalDashboardFn()).rejects.toThrow("Unauthorized");

    // Client login sets unity_client_session (and NOT unity_admin_session)
    mockCookies.clear();
    const badLogin = await loginClientPortalFn({
      data: { email: portalEmail, password: "wrong-password" },
    });
    expect(badLogin).toEqual({ ok: false, error: "Invalid email or password." });

    const goodLogin = await loginClientPortalFn({
      data: { email: portalEmail, password: initialPassword },
    });
    expect(goodLogin.ok).toBe(true);
    const clientToken = mockCookies.get("unity_client_session");
    expect(clientToken).toBeTruthy();
    expect(mockCookies.get("unity_admin_session")).toBeUndefined();

    // Strict session isolation: unity_client_session CANNOT authenticate /admin endpoints
    await expect(getProjectsWorkspaceFn()).rejects.toThrow("Unauthorized");
    await expect(getFinanceWorkspaceFn()).rejects.toThrow("Unauthorized");
    await expect(getSupportWorkspaceFn()).rejects.toThrow("Unauthorized");
    await expect(listPortalAdminWorkspaceFn()).rejects.toThrow("Unauthorized");
    await expect(getMyTasksFn()).rejects.toThrow("Unauthorized");

    // getClientPortalSessionContext & switchClientPortalOrganization
    const sessCtx = await getPortalSessionFn();
    expect(sessCtx.authenticated).toBe(true);
    if (sessCtx.authenticated) {
      expect(sessCtx.activeClient.id).toBe(clientAId);
      expect(sessCtx.memberships.map((m) => m.clientId)).toEqual(
        expect.arrayContaining([clientAId, clientBId]),
      );
      expect((sessCtx.user as Record<string, unknown>)["passwordHash"]).toBeUndefined();
    }

    const switched = await switchPortalClientFn({ data: { clientId: clientBId } });
    expect(switched.activeClient.id).toBe(clientBId);

    // Create tickets in clientB & clientA to verify tenant isolation, Waiting -> In Progress, and Closed guard
    const clientBTicket = await createPortalTicketFn({
      data: { subject: `Portal Beta Ticket ${uid}`, priority: "Medium" },
    });
    createdTicketIds.push(clientBTicket.ticket.id);

    const clientATicket = await createTicket({
      clientId: clientAId,
      subject: `Alpha Waiting Ticket ${uid}`,
      priority: "High",
    });
    createdTicketIds.push(clientATicket.id);

    // Move clientATicket to Waiting for Customer (with internal note hidden from client)
    const db = getDb();
    await db
      .update(supportTickets)
      .set({ status: "Waiting for Customer" })
      .where(eq(supportTickets.id, clientATicket.id));

    // While activeClient is clientB, viewing or replying to clientA's ticket must throw "Ticket not found"
    await expect(getPortalTicketDetailFn({ data: { ticketId: clientATicket.id } })).rejects.toThrow(
      "Ticket not found",
    );
    await expect(
      replyPortalTicketFn({ data: { ticketId: clientATicket.id, body: "Cross-tenant attempt" } }),
    ).rejects.toThrow("Ticket not found");

    // Admin removes clientB membership -> activeClientId in client_sessions must reassign to clientA!
    setAdminCookie(superToken);
    const removeBRes = await removePortalMembershipFn({
      data: { clientUserId: created.user.id, clientId: clientBId },
    });
    expect(removeBRes.remainingMemberships).toHaveLength(1);

    setClientCookie(clientToken!);
    const afterRemoveCtx = await getClientPortalSessionContext(clientToken);
    expect(afterRemoveCtx?.activeClient.id).toBe(clientAId);

    // Client replies to Waiting for Customer ticket -> transitions to In Progress
    const replyRes = await replyPortalTicketFn({
      data: { ticketId: clientATicket.id, body: "Attached requested pg_stat_activity output." },
    });
    expect(replyRes.ticket?.status).toBe("In Progress");

    // Close ticket and verify replies to Closed tickets are rejected
    await db
      .update(supportTickets)
      .set({ status: "Closed" })
      .where(eq(supportTickets.id, clientATicket.id));
    await expect(
      addClientPortalTicketReply(
        clientAId,
        created.user.id,
        "Taylor Portal",
        clientATicket.id,
        "Reply after close",
      ),
    ).rejects.toThrow("Cannot reply to a closed ticket.");

    // Suspending user revokes active sessions
    setAdminCookie(superToken);
    await updatePortalUserStatusFn({
      data: { clientUserId: created.user.id, status: "Suspended" },
    });
    expect(await getClientPortalSessionContext(clientToken)).toBeNull();

    // Reactivate, login again, then reset password -> revokes session; new password works
    await updateClientPortalUserStatus({ clientUserId: created.user.id, status: "Active" });
    mockCookies.clear();
    await loginClientPortalFn({ data: { email: portalEmail, password: initialPassword } });
    const preResetToken = mockCookies.get("unity_client_session");
    expect(preResetToken).toBeTruthy();

    setAdminCookie(superToken);
    await resetPortalUserPasswordFn({
      data: { clientUserId: created.user.id, newPassword: resetPassword },
    });
    expect(await getClientPortalSessionContext(preResetToken)).toBeNull();

    mockCookies.clear();
    expect(
      await loginClientPortalFn({ data: { email: portalEmail, password: initialPassword } }),
    ).toEqual({ ok: false, error: "Invalid email or password." });
    const reLogin = await loginClientPortalFn({
      data: { email: portalEmail, password: resetPassword },
    });
    expect(reLogin.ok).toBe(true);
    const activeTokenBeforeFinalRemove = mockCookies.get("unity_client_session");
    expect(activeTokenBeforeFinalRemove).toBeTruthy();

    // Removing last membership clears all client_sessions
    await removeClientMembership({ clientUserId: created.user.id, clientId: clientAId });
    expect(await getClientPortalSessionContext(activeTokenBeforeFinalRemove)).toBeNull();

    // Explicit logout clears cookie
    setClientCookie(activeTokenBeforeFinalRemove!);
    await logoutClientPortalFn();
    expect(mockCookies.get("unity_client_session")).toBeUndefined();
  });

  it("Enterprise Workspace (My Tasks, Calendar, BI): enforces live queries, invalid date filtering, and P0 crm:view_values masking", async () => {
    const db = getDb();

    // Seed a project with one valid dueDate task and one invalid dueDate task, plus a CRM task
    const proj = await createProject({
      name: `BI & Calendar Project ${uid}`,
      clientId: clientAId,
    });
    createdProjectIds.push(proj.id);

    await createProjectTask({
      projectId: proj.id,
      title: `Valid Calendar Task ${uid}`,
      assignedUserId: viewerId,
      dueDate: "2026-12-26",
    });
    await createProjectTask({
      projectId: proj.id,
      title: `Malformed Date Task ${uid}`,
      assignedUserId: viewerId,
      dueDate: "2026-02-30",
    });

    const crmTaskId = `w3-crm-tsk-${uid}`;
    createdCrmTaskIds.push(crmTaskId);
    await db.insert(crmTasks).values({
      id: crmTaskId,
      title: `CRM Follow-up ${uid}`,
      assignedUserId: leadMgrId,
      dueAt: new Date("2026-12-26T14:00:00.000Z"),
      priority: "High",
    });

    // My Tasks + quick toggle
    setAdminCookie(leadMgrToken);
    const myTasks = await getMyTasksFn({ data: { scope: "mine" } });
    expect(myTasks.crmTasks.some((t) => t.id === crmTaskId)).toBe(true);
    expect(myTasks.permissions.canWriteCrmTasks).toBe(true);

    const toggled = await quickToggleCrmTaskFn({ data: { taskId: crmTaskId, completed: true } });
    expect(toggled.task.completedAt).not.toBeNull();

    // Calendar ignores invalid 2026-02-30 date while returning valid 2026-12-26 event
    setAdminCookie(viewerToken);
    const cal = await getCalendarEventsFn({ data: { month: "2026-12" } });
    expect(cal.events.some((e) => e.title === `Valid Calendar Task ${uid}`)).toBe(true);
    expect(cal.events.some((e) => e.title === `Malformed Date Task ${uid}`)).toBe(false);

    // BI: Viewer has leads:read, projects:read, support:read, NO crm:view_values, NO finance:read, NO hr:read
    const viewerBi = await getBusinessIntelligenceFn();
    expect(viewerBi.finance).toBeNull();
    expect(viewerBi.hr).toBeNull();
    expect(viewerBi.projects).not.toBeNull();
    expect(viewerBi.support).not.toBeNull();
    expect(viewerBi.crm).not.toBeNull();
    expect(viewerBi.crm?.canViewValues).toBe(false);
    expect(viewerBi.crm?.pipelineValueByCurrency).toBeNull();
    expect(viewerBi.crm?.weightedForecastByCurrency).toBeNull();
    expect(viewerBi.crm?.wonValueByCurrency).toBeNull();
    expect(viewerBi.crm?.proposalTotalValueByCurrency).toBeNull();
    for (const st of viewerBi.crm?.opportunitiesByStage ?? []) {
      expect(st.valueCents).toBeNull();
    }

    // BI: Lead Manager has crm:view_values, no projects/finance/support/hr
    setAdminCookie(leadMgrToken);
    const lmBi = await getBusinessIntelligenceFn();
    expect(lmBi.crm?.canViewValues).toBe(true);
    expect(lmBi.crm?.pipelineValueByCurrency).not.toBeNull();
    expect(lmBi.projects).toBeNull();
    expect(lmBi.finance).toBeNull();
    expect(lmBi.support).toBeNull();
    expect(lmBi.hr).toBeNull();

    // BI: Super Admin gets all 5 modules with currency-scoped finance
    setAdminCookie(superToken);
    const superBi = await getBusinessIntelligenceFn({ data: { days: 30, currency: "USD" } });
    expect(superBi.crm).not.toBeNull();
    expect(superBi.projects).not.toBeNull();
    expect(superBi.finance?.currency).toBe("USD");
    expect(superBi.support).not.toBeNull();
    expect(superBi.hr).not.toBeNull();
  });
});

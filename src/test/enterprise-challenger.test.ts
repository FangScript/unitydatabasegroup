import crypto from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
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
import { convertLeadToClient } from "@/db/repositories/crm.repository";
import { authenticateAdmin, clearRateLimit, hashPassword } from "@/db/repositories/auth.repository";
import {
  addClientPortalTicketReply,
  createClientPortalTicket,
  createClientPortalUser,
  createClientSession,
  getClientPortalSessionContext,
  getClientPortalSummary,
  getClientPortalTicketDetail,
  switchClientPortalOrganization,
} from "@/db/repositories/client-portal.repository";
import {
  createInvoice,
  getInvoiceDetail,
  recordPayment,
  updateInvoiceStatus,
} from "@/db/repositories/finance.repository";
import {
  createEmployeeDocument,
  createLeaveRequest,
  recordAttendance,
} from "@/db/repositories/hr.repository";
import {
  createDeliverable,
  createMilestone,
  createProject,
  createProjectFromSource,
  createProjectTask,
  getProjectDetail,
  updateDeliverable,
  updateDeliverableWithAudit,
  updateMilestoneStatus,
  updateProjectStatus,
  updateTaskStatus,
} from "@/db/repositories/projects.repository";
import {
  assignTicket,
  createTicket,
  updateTicketStatus,
} from "@/db/repositories/support.repository";
import {
  adminUsers,
  auditLogs,
  candidates,
  clients,
  clientSessions,
  clientUsers,
  contracts,
  crmOpportunities,
  crmTasks,
  hiringCases,
  hiringEvents,
  hiringMail,
  invoices,
  jobApplications,
  jobPostings,
  leads,
  payments,
  personnel,
  projectMembers,
  projects,
  supportTickets,
  timeEntries,
} from "@/db/schema";
import {
  getBusinessIntelligenceFn,
  getCalendarEventsFn,
  getMyTasksFn,
  quickToggleCrmTaskFn,
} from "@/lib/enterprise-workspace";
import {
  createInvoiceFn,
  getFinanceWorkspaceFn,
  recordPaymentFn,
  updateInvoiceStatusFn,
} from "@/lib/finance-admin";
import {
  createEmployeeDocumentFn,
  createLeaveRequestFn,
  getHrWorkspaceFn,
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
  removePortalMembershipFn,
  replyPortalTicketFn,
  switchPortalClientFn,
} from "@/lib/portal-server";
import {
  createProjectFn,
  getProjectDetailFn,
  getProjectsWorkspaceFn,
  updateProjectStatusFn,
  updateProjectTaskFn,
  updateTaskStatusFn,
} from "@/lib/projects-admin";
import {
  assignSupportTicketFn,
  getSupportTicketDetailFn,
  getSupportWorkspaceFn,
  updateSupportTicketStatusFn,
} from "@/lib/support-admin";

const HAS_TEST_DB = Boolean(process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"]);

describe.skipIf(!HAS_TEST_DB)(
  "Enterprise Challenger — Concurrency, Security & Boundary Probes",
  () => {
    const uid = crypto.randomBytes(4).toString("hex");
    const superId = `ch-super-${uid}`;
    const superEmail = `ch-super-${uid}@unity.test`;
    const adminId = `ch-admin-${uid}`;
    const adminEmail = `ch-admin-${uid}@unity.test`;
    const leadMgrId = `ch-lm-${uid}`;
    const leadMgrEmail = `ch-lm-${uid}@unity.test`;
    const editorId = `ch-ed-${uid}`;
    const editorEmail = `ch-ed-${uid}@unity.test`;
    const viewerId = `ch-view-${uid}`;
    const viewerEmail = `ch-view-${uid}@unity.test`;

    const clientAId = `ch-cli-a-${uid}`;
    const clientBId = `ch-cli-b-${uid}`;
    const clientCId = `ch-cli-c-${uid}`;

    const jobId = `ch-job-${uid}`;
    const appId = `ch-app-${uid}`;
    const contractId = `ch-ctr-${uid}`;

    let superToken = "";
    let adminToken = "";
    let leadMgrToken = "";
    let editorToken = "";
    let viewerToken = "";

    const createdProjectIds: string[] = [];
    const createdInvoiceIds: string[] = [];
    const createdTicketIds: string[] = [];
    const createdPortalUserIds: string[] = [];
    const createdLeadIds: string[] = [];
    const createdOppIds: string[] = [];
    const createdCrmTaskIds: string[] = [];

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
      const pass = "ChallengerStrong!2026";
      const passwordHash = hashPassword(pass);

      await db.insert(adminUsers).values([
        {
          id: superId,
          name: "Challenger Super Admin",
          email: superEmail,
          role: "Super Admin",
          status: "Active",
          passwordHash,
        },
        {
          id: adminId,
          name: "Challenger Administrator",
          email: adminEmail,
          role: "Administrator",
          status: "Active",
          passwordHash,
        },
        {
          id: leadMgrId,
          name: "Challenger Lead Manager",
          email: leadMgrEmail,
          role: "Lead Manager",
          status: "Active",
          passwordHash,
        },
        {
          id: editorId,
          name: "Challenger Content Editor",
          email: editorEmail,
          role: "Content Editor",
          status: "Active",
          passwordHash,
        },
        {
          id: viewerId,
          name: "Challenger Viewer",
          email: viewerEmail,
          role: "Viewer",
          status: "Active",
          passwordHash,
        },
      ]);

      for (const email of [superEmail, adminEmail, leadMgrEmail, editorEmail, viewerEmail]) {
        clearRateLimit(`${email}|unknown`);
      }

      const [sAuth, aAuth, lAuth, eAuth, vAuth] = await Promise.all([
        authenticateAdmin(superEmail, pass, {}, db),
        authenticateAdmin(adminEmail, pass, {}, db),
        authenticateAdmin(leadMgrEmail, pass, {}, db),
        authenticateAdmin(editorEmail, pass, {}, db),
        authenticateAdmin(viewerEmail, pass, {}, db),
      ]);

      if (!sAuth.ok || !aAuth.ok || !lAuth.ok || !eAuth.ok || !vAuth.ok) {
        throw new Error("Failed to authenticate challenger admin users.");
      }
      superToken = sAuth.token;
      adminToken = aAuth.token;
      leadMgrToken = lAuth.token;
      editorToken = eAuth.token;
      viewerToken = vAuth.token;

      await db.insert(clients).values([
        { id: clientAId, companyName: `Challenger Alpha ${uid}`, email: `ch-a-${uid}@example.com` },
        { id: clientBId, companyName: `Challenger Beta ${uid}`, email: `ch-b-${uid}@example.com` },
        { id: clientCId, companyName: `Challenger Gamma ${uid}`, email: `ch-c-${uid}@example.com` },
      ]);

      await db.insert(jobPostings).values({
        id: jobId,
        title: `Challenger Engineer ${uid}`,
        status: "Published",
      });
      await db.insert(jobApplications).values({
        id: appId,
        jobId,
        jobTitle: `Challenger Engineer ${uid}`,
        candidateName: `Alex Challenger ${uid}`,
        candidateEmail: `alex-ch-${uid}@example.com`,
        status: "New",
      });
      await db.insert(contracts).values({
        id: contractId,
        category: "Employment",
        title: `Challenger Employment ${uid}`,
        status: "Signed",
      });
      await db
        .update(hiringCases)
        .set({ recruiter: superId, contract: contractId })
        .where(eq(hiringCases.application, appId));
      await db.insert(personnel).values({
        application: appId,
        contract: contractId,
        manager: "VP Engineering",
        start: "2026-02-01",
        engagement: "Full-time",
        tasks: ["Security Setup"],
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
        if (createdOppIds.length > 0) {
          await db.delete(crmOpportunities).where(inArray(crmOpportunities.id, createdOppIds));
        }
        if (createdLeadIds.length > 0) {
          await db.delete(leads).where(inArray(leads.id, createdLeadIds));
        }
        if (createdTicketIds.length > 0) {
          await db.delete(supportTickets).where(inArray(supportTickets.id, createdTicketIds));
        }
        if (createdInvoiceIds.length > 0) {
          await db.delete(payments).where(inArray(payments.invoiceId, createdInvoiceIds));
          await db.delete(invoices).where(inArray(invoices.id, createdInvoiceIds));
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
        await db.delete(candidates).where(eq(candidates.email, `alex-ch-${uid}@example.com`));
        await db.delete(jobApplications).where(eq(jobApplications.id, appId));
        await db.delete(jobPostings).where(eq(jobPostings.id, jobId));
        await db.delete(clients).where(inArray(clients.id, [clientAId, clientBId, clientCId]));
        await db
          .delete(auditLogs)
          .where(inArray(auditLogs.actorUserId, [superId, adminId, leadMgrId, editorId, viewerId]));
        await db
          .delete(adminUsers)
          .where(inArray(adminUsers.id, [superId, adminId, leadMgrId, editorId, viewerId]));
      } finally {
        await closeDbPool();
      }
    });

    it("1. Concurrency & Optimistic Locking: rejects simultaneous stale updates on project, project_task, invoice, and support_ticket without silent overwrite", async () => {
      // --- Project ---
      const proj = await createProject({ name: `Race Project ${uid}`, clientId: clientAId });
      createdProjectIds.push(proj.id);

      const projResults = await Promise.allSettled([
        updateProjectStatusFn({
          data: { id: proj.id, expectedVersion: proj.version, nextStatus: "Active" },
        }),
        updateProjectStatusFn({
          data: { id: proj.id, expectedVersion: proj.version, nextStatus: "On Hold" },
        }),
        updateProjectStatus(proj.id, proj.version, "Cancelled"),
      ]);
      expect(projResults.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(projResults.filter((r) => r.status === "rejected")).toHaveLength(2);
      await expect(updateProjectStatus(proj.id, proj.version, "Completed")).rejects.toThrow(
        /conflict/i,
      );

      // --- Project Task (both updateTaskStatusFn and updateProjectTaskFn) ---
      const task = await createProjectTask({ projectId: proj.id, title: `Race Task ${uid}` });
      const taskResults = await Promise.allSettled([
        updateTaskStatusFn({
          data: { id: task.id, expectedVersion: task.version, nextStatus: "In Progress" },
        }),
        updateProjectTaskFn({
          data: {
            id: task.id,
            expectedVersion: task.version,
            title: "Contending detail overwrite",
            status: "Review",
          },
        }),
        updateTaskStatus(task.id, task.version, "Blocked"),
      ]);
      expect(taskResults.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(taskResults.filter((r) => r.status === "rejected")).toHaveLength(2);

      // --- Invoice status & concurrent recordPayment ---
      const inv = await createInvoice({
        title: `Race Invoice ${uid}`,
        clientId: clientAId,
        items: [{ description: "Cluster audit", quantity: 1, unitPriceCents: 100_000 }],
      });
      createdInvoiceIds.push(inv.id);

      const invStatusResults = await Promise.allSettled([
        updateInvoiceStatusFn({
          data: { id: inv.id, expectedVersion: inv.version, nextStatus: "Approved" },
        }),
        updateInvoiceStatus(inv.id, inv.version, "Void", superId),
      ]);
      expect(invStatusResults.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(invStatusResults.filter((r) => r.status === "rejected")).toHaveLength(1);

      // Create a fresh invoice to race two 60,000-cent payments on a 100,000-cent invoice
      const payInv = await createInvoice({
        title: `Race Payment Invoice ${uid}`,
        clientId: clientAId,
        items: [{ description: "Retainer", quantity: 1, unitPriceCents: 100_000 }],
      });
      createdInvoiceIds.push(payInv.id);

      const payResults = await Promise.allSettled([
        recordPaymentFn({ data: { invoiceId: payInv.id, amountCents: 60_000, method: "ACH" } }),
        recordPayment({ invoiceId: payInv.id, amountCents: 60_000, method: "Wire" }),
      ]);
      expect(payResults.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(payResults.filter((r) => r.status === "rejected")).toHaveLength(1);

      const payDetail = await getInvoiceDetail(payInv.id);
      expect(payDetail?.invoice.paidCents).toBe(60_000);
      expect(payDetail?.invoice.status).toBe("Partially Paid");
      expect(payDetail?.payments).toHaveLength(1);

      // --- Support Ticket (status + assign) ---
      const tkt = await createTicket({ clientId: clientAId, subject: `Race Ticket ${uid}` });
      createdTicketIds.push(tkt.id);

      const tktResults = await Promise.allSettled([
        updateSupportTicketStatusFn({
          data: { id: tkt.id, expectedVersion: tkt.version, nextStatus: "In Progress" },
        }),
        assignSupportTicketFn({
          data: { id: tkt.id, expectedVersion: tkt.version, assignedUserId: adminId },
        }),
        updateTicketStatus(tkt.id, tkt.version, "Resolved"),
        assignTicket(tkt.id, tkt.version, superId),
      ]);
      expect(tktResults.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(tktResults.filter((r) => r.status === "rejected")).toHaveLength(3);
    });

    it("1b. Project completion blocks pending work and archival preserves linked history", async () => {
      const project = await createProject({ name: `Archival Project ${uid}`, clientId: clientAId });
      createdProjectIds.push(project.id);
      const milestone = await createMilestone({ projectId: project.id, title: "Acceptance" });
      const task = await createProjectTask({
        projectId: project.id,
        milestoneId: milestone.id,
        title: "Verify cutover",
      });
      const deliverable = await createDeliverable({
        projectId: project.id,
        milestoneId: milestone.id,
        title: "Final report",
      });
      const invoice = await createInvoice({
        title: `Archival Invoice ${uid}`,
        clientId: clientAId,
        projectId: project.id,
        items: [{ description: "Delivery", quantity: 1, unitPriceCents: 50_000 }],
      });
      createdInvoiceIds.push(invoice.id);
      const active = await updateProjectStatus(project.id, project.version, "Active");
      const review = await updateProjectStatus(project.id, active.version, "Under Review");
      await expect(updateProjectStatus(project.id, review.version, "Completed")).rejects.toThrow(
        /Complete all tasks, milestones, and deliverables/,
      );
      await expect(updateProjectStatus(project.id, review.version, "Archived")).rejects.toThrow(
        /Invalid project status transition/,
      );
      await updateTaskStatus(task.id, task.version, "Done");
      await updateMilestoneStatus(milestone.id, "Completed");
      await updateDeliverable(deliverable.id, { status: "Approved" });
      const completed = await updateProjectStatus(project.id, review.version, "Completed");
      expect(completed.completedAt).toBeTruthy();
      await expect(updateProjectStatus(project.id, review.version, "Archived")).rejects.toThrow(
        /conflict/i,
      );
      const archived = await updateProjectStatus(project.id, completed.version, "Archived");
      expect(archived.archivedAt).toBeTruthy();
      expect(archived.completedAt).toEqual(completed.completedAt);
      expect((await getProjectDetail(project.id))?.financials.invoicedCents).toBeGreaterThanOrEqual(
        50_000,
      );
      expect((await getInvoiceDetail(invoice.id))?.invoice.projectId).toBe(project.id);
      await expect(updateProjectStatus(project.id, archived.version, "Active")).rejects.toThrow(
        /Invalid project status transition/,
      );
    });

    it("2a. Portal Brute Force Rate Limit & Strict Cookie Realm Isolation (Admin vs Client)", async () => {
      const email = `bruteforce-${uid}@example.com`;
      const password = "BruteForceValidPass!2026";
      const created = await createClientPortalUser({
        email,
        fullName: "Brute Force Target",
        password,
        clientId: clientAId,
      });
      createdPortalUserIds.push(created.id);

      mockCookies.clear();
      // 10 failed attempts return generic invalid credentials error
      for (let i = 0; i < 10; i++) {
        const res = await loginClientPortalFn({
          data: { email: i % 2 === 0 ? email : email.toUpperCase(), password: `wrong-${i}` },
        });
        expect(res).toEqual({ ok: false, error: "Invalid email or password." });
      }

      // 11th attempt is rate-limited even with the CORRECT password and mixed casing
      const lockedRes = await loginClientPortalFn({
        data: { email: `  ${email.toUpperCase()}  `, password },
      });
      expect(lockedRes).toEqual({
        ok: false,
        error: "Too many failed login attempts. Please try again in 15 minutes.",
      });
      expect(mockCookies.get("unity_client_session")).toBeUndefined();

      // Non-existent email returns identical generic errors and rate limit (no user enumeration)
      const ghostEmail = `ghost-${uid}@example.com`;
      for (let i = 0; i < 10; i++) {
        expect(await loginClientPortalFn({ data: { email: ghostEmail, password: "bad" } })).toEqual(
          {
            ok: false,
            error: "Invalid email or password.",
          },
        );
      }
      expect(await loginClientPortalFn({ data: { email: ghostEmail, password: "bad" } })).toEqual({
        ok: false,
        error: "Too many failed login attempts. Please try again in 15 minutes.",
      });

      // Cross-cookie attack 1: Super Admin unity_admin_session against ALL portal endpoints
      setAdminCookie(superToken);
      expect(await getPortalSessionFn()).toEqual({ authenticated: false });
      await expect(getPortalDashboardFn()).rejects.toThrow("Unauthorized");
      await expect(getPortalTicketDetailFn({ data: { ticketId: "tkt-any" } })).rejects.toThrow(
        "Unauthorized",
      );
      await expect(createPortalTicketFn({ data: { subject: "Admin abuse" } })).rejects.toThrow(
        "Unauthorized",
      );
      await expect(
        replyPortalTicketFn({ data: { ticketId: "tkt-any", body: "Admin abuse" } }),
      ).rejects.toThrow("Unauthorized");
      await expect(switchPortalClientFn({ data: { clientId: clientAId } })).rejects.toThrow(
        "Unauthorized",
      );

      // Cross-cookie attack 2: valid unity_client_session against ALL admin endpoints
      const sessionRes = await createClientSession(email, password);
      expect(sessionRes).not.toBeNull();
      setClientCookie(sessionRes!.token);

      await expect(getProjectsWorkspaceFn()).rejects.toThrow("Unauthorized");
      await expect(getProjectDetailFn({ data: { projectId: "prj-any" } })).rejects.toThrow(
        "Unauthorized",
      );
      await expect(createProjectFn({ data: { name: "Client injection" } })).rejects.toThrow(
        "Unauthorized",
      );
      await expect(getFinanceWorkspaceFn()).rejects.toThrow("Unauthorized");
      await expect(
        createInvoiceFn({
          data: { title: "Evil", items: [{ description: "x", quantity: 1, unitPriceCents: 1 }] },
        }),
      ).rejects.toThrow("Unauthorized");
      await expect(getSupportWorkspaceFn()).rejects.toThrow("Unauthorized");
      await expect(getSupportTicketDetailFn({ data: { ticketId: "tkt-any" } })).rejects.toThrow(
        "Unauthorized",
      );
      await expect(getHrWorkspaceFn()).rejects.toThrow("Unauthorized");
      await expect(listPortalAdminWorkspaceFn()).rejects.toThrow("Unauthorized");
      await expect(
        removePortalMembershipFn({ data: { clientUserId: created.id, clientId: clientAId } }),
      ).rejects.toThrow("Unauthorized");
      await expect(getMyTasksFn()).rejects.toThrow("Unauthorized");
      await expect(
        quickToggleCrmTaskFn({ data: { taskId: "x", completed: true } }),
      ).rejects.toThrow("Unauthorized");
      await expect(getCalendarEventsFn()).rejects.toThrow("Unauthorized");
      await expect(getBusinessIntelligenceFn()).rejects.toThrow("Unauthorized");
    });

    it("2b. Cross-Tenant Portal Isolation & Active Session Cleanup on removePortalMembership", async () => {
      const email = `tenant-ch-${uid}@example.com`;
      const password = "TenantIsolationPass!2026";
      setAdminCookie(superToken);
      const portalUser = await createPortalAdminUserFn({
        data: {
          email,
          fullName: "Multi-Org User",
          password,
          clientId: clientAId,
          role: "Client Administrator",
        },
      });
      createdPortalUserIds.push(portalUser.user.id);
      await addPortalMembershipFn({
        data: { clientUserId: portalUser.user.id, clientId: clientBId, role: "Client User" },
      });

      // Seed tenant A and tenant B resources
      const projA = await createProject({ name: `Alpha Proj ${uid}`, clientId: clientAId });
      const projB = await createProject({ name: `Beta Proj ${uid}`, clientId: clientBId });
      createdProjectIds.push(projA.id, projB.id);

      await createDeliverable({
        projectId: projA.id,
        title: `Alpha Secret Deliverable ${uid}`,
        clientVisible: false,
      });
      await createDeliverable({
        projectId: projA.id,
        title: `Alpha Public Deliverable ${uid}`,
        clientVisible: true,
      });
      await createDeliverable({
        projectId: projB.id,
        title: `Beta Public Deliverable ${uid}`,
        clientVisible: true,
      });

      const draftInvA = await createInvoice({
        title: `Alpha Draft Inv ${uid}`,
        clientId: clientAId,
        items: [{ description: "Draft", quantity: 1, unitPriceCents: 1000 }],
      });
      const invB = await createInvoice({
        title: `Beta Sent Inv ${uid}`,
        clientId: clientBId,
        items: [{ description: "Sent", quantity: 1, unitPriceCents: 2000 }],
      });
      createdInvoiceIds.push(draftInvA.id, invB.id);
      const appB = await updateInvoiceStatus(invB.id, invB.version, "Approved", superId);
      await updateInvoiceStatus(invB.id, appB.version, "Sent", superId);

      const tktB = await createTicket({
        clientId: clientBId,
        projectId: projB.id,
        subject: `Beta Secret Ticket ${uid}`,
      });
      const tktAClosed = await createTicket({
        clientId: clientAId,
        projectId: projA.id,
        subject: `Alpha Closed Ticket ${uid}`,
      });
      createdTicketIds.push(tktB.id, tktAClosed.id);
      await updateTicketStatus(tktAClosed.id, tktAClosed.version, "Closed");

      // Login -> creates session 1 (activeClientId = clientAId) and session 2 (switched to clientBId)
      mockCookies.clear();
      const sess1 = await createClientSession(email, password);
      const sess2 = await createClientSession(email, password);
      expect(sess1).not.toBeNull();
      expect(sess2).not.toBeNull();
      await switchClientPortalOrganization(sess2!.token, clientBId);

      // Using sess1 (active on clientAId)
      setClientCookie(sess1!.token);

      // getClientPortalSummary hides Draft invoices, clientVisible=false deliverables, and all clientB data
      const summaryA = await getClientPortalSummary(clientAId);
      expect(summaryA.projects.some((p) => p.id === projB.id)).toBe(false);
      expect(summaryA.invoices.some((i) => i.id === draftInvA.id || i.id === invB.id)).toBe(false);
      expect(
        summaryA.deliverables.some((d) => d.title.includes("Secret") || d.projectId === projB.id),
      ).toBe(false);
      expect(summaryA.deliverables.some((d) => d.title === `Alpha Public Deliverable ${uid}`)).toBe(
        true,
      );

      // Cross-tenant ticket detail & reply (even though user is a member of clientB, active org is clientA!)
      expect(await getClientPortalTicketDetail(clientAId, tktB.id)).toBeNull();
      await expect(getPortalTicketDetailFn({ data: { ticketId: tktB.id } })).rejects.toThrow(
        "Ticket not found",
      );
      await expect(
        replyPortalTicketFn({ data: { ticketId: tktB.id, body: "Cross-tenant reply" } }),
      ).rejects.toThrow("Ticket not found");

      // Closed ticket reply rejected
      await expect(
        replyPortalTicketFn({ data: { ticketId: tktAClosed.id, body: "Reply to closed" } }),
      ).rejects.toThrow("Cannot reply to a closed ticket.");
      await expect(
        addClientPortalTicketReply(clientAId, portalUser.user.id, "U", tktAClosed.id, "Closed"),
      ).rejects.toThrow("Cannot reply to a closed ticket.");

      // Foreign projectId on ticket creation rejected
      await expect(
        createPortalTicketFn({
          data: { subject: "Cross-tenant project", projectId: projB.id },
        }),
      ).rejects.toThrow("Project not found for this client organization.");
      await expect(
        createClientPortalTicket(clientAId, {
          subject: "Direct cross-tenant",
          projectId: projB.id,
        }),
      ).rejects.toThrow("Project not found for this client organization.");

      // Switching to non-member organization clientCId rejected
      await expect(switchPortalClientFn({ data: { clientId: clientCId } })).rejects.toThrow(
        /Forbidden: not a member/,
      );
      await expect(switchClientPortalOrganization(sess1!.token, clientCId)).rejects.toThrow(
        /Forbidden: not a member/,
      );

      // Remove clientB membership while sess2 points to clientBId -> sess2 must reassign to clientAId!
      setAdminCookie(superToken);
      const remB = await removePortalMembershipFn({
        data: { clientUserId: portalUser.user.id, clientId: clientBId },
      });
      expect(remB.remainingMemberships.map((m) => m.clientId)).toEqual([clientAId]);

      const ctx1 = await getClientPortalSessionContext(sess1!.token);
      const ctx2 = await getClientPortalSessionContext(sess2!.token);
      expect(ctx1?.activeClient.id).toBe(clientAId);
      expect(ctx2?.activeClient.id).toBe(clientAId);

      // Remove last membership (clientAId) -> BOTH sess1 and sess2 must be deleted!
      const remA = await removePortalMembershipFn({
        data: { clientUserId: portalUser.user.id, clientId: clientAId },
      });
      expect(remA.remainingMemberships).toHaveLength(0);
      expect(await getClientPortalSessionContext(sess1!.token)).toBeNull();
      expect(await getClientPortalSessionContext(sess2!.token)).toBeNull();
    });

    it("2c. HR Path Traversal, Null Bytes, MIME Allowlist & Non-Existent Personnel Guards", async () => {
      setAdminCookie(adminToken);

      // Path traversal, URI schemes, backslashes, null bytes
      const maliciousKeys = [
        "../etc/passwd",
        "../../secret.pdf",
        "employee-docs/../secret.pdf",
        "/uploads/../secret.pdf",
        "employee-docs\\evil.pdf",
        "..\\evil.pdf",
        "https://attacker.example.com/payload.pdf",
        "http://127.0.0.1/payload.pdf",
        "javascript:alert(1)",
        "data:application/pdf;base64,AAAA",
        "employee-docs/null\0byte.pdf",
        "/uploads/null\0byte.png",
        "//uploads/protocol-relative.pdf",
        "/etc/shadow",
        "uploads/missing-slash.pdf",
        "employee-docs/space name.pdf",
        "employee-docs/query?a=1.pdf",
      ];
      for (const storageKey of maliciousKeys) {
        await expect(
          createEmployeeDocumentFn({
            data: {
              personnelId: appId,
              title: "Malicious Doc",
              storageKey,
              mimeType: "application/pdf",
            },
          }),
        ).rejects.toThrow(/Invalid storageKey/);
      }

      // Invalid MIME types
      for (const badMime of [
        "text/html",
        "application/javascript",
        "image/svg+xml",
        "application/x-msdownload",
        "",
      ]) {
        await expect(
          createEmployeeDocumentFn({
            data: {
              personnelId: appId,
              title: "Bad MIME",
              storageKey: "employee-docs/safe.pdf",
              mimeType: badMime,
            },
          }),
        ).rejects.toThrow(/Unsupported document MIME type/);
      }

      // Valid uppercase MIME + /uploads/ prefix works
      const okDoc = await createEmployeeDocumentFn({
        data: {
          personnelId: appId,
          title: "Valid Offer",
          storageKey: `/uploads/hr/offer-${uid}.pdf`,
          mimeType: "APPLICATION/PDF",
        },
      });
      expect(okDoc.document.mimeType).toBe("application/pdf");

      // Non-existent personnelId on all HR endpoints & repos
      const ghostPersonnel = `non-existent-pers-${uid}`;
      await expect(
        recordAttendanceFn({
          data: { personnelId: ghostPersonnel, workDate: "2026-12-26", minutesWorked: 480 },
        }),
      ).rejects.toThrow("Employee personnel record not found");
      await expect(
        createLeaveRequestFn({
          data: {
            personnelId: ghostPersonnel,
            startDate: "2026-12-26",
            endDate: "2026-12-27",
            daysRequested: 2,
          },
        }),
      ).rejects.toThrow("Employee personnel record not found");
      await expect(
        createEmployeeDocumentFn({
          data: {
            personnelId: ghostPersonnel,
            title: "Ghost Doc",
            storageKey: "employee-docs/ghost.pdf",
            mimeType: "application/pdf",
          },
        }),
      ).rejects.toThrow("Employee personnel record not found");
      await expect(
        recordAttendance({ personnelId: ghostPersonnel, workDate: "2026-12-26" }),
      ).rejects.toThrow("Employee personnel record not found");
      await expect(
        createLeaveRequest({
          personnelId: ghostPersonnel,
          startDate: "2026-12-26",
          endDate: "2026-12-27",
        }),
      ).rejects.toThrow("Employee personnel record not found");
      await expect(
        createEmployeeDocument({
          personnelId: ghostPersonnel,
          title: "Ghost",
          storageKey: "employee-docs/ghost.pdf",
        }),
      ).rejects.toThrow("Employee personnel record not found");
      await expect(
        reviewLeaveRequestFn({ data: { id: `missing-lv-${uid}`, decision: "Approved" } }),
      ).rejects.toThrow("Leave request not found");
    });

    it("2d. Finance Invoice State Machine Invalid Transitions & recordPayment on Draft Compatibility", async () => {
      const db = getDb();
      setAdminCookie(superToken);

      // 1) Draft -> recordPayment (partial then full) must still work cleanly
      const draftPayInv = await createInvoice({
        title: `Draft Pay Inv ${uid}`,
        clientId: clientAId,
        items: [{ description: "Setup", quantity: 1, unitPriceCents: 100_000 }],
      });
      createdInvoiceIds.push(draftPayInv.id);

      const partial = await recordPaymentFn({
        data: { invoiceId: draftPayInv.id, amountCents: 40_000, method: "ACH" },
      });
      expect(partial.invoice.status).toBe("Partially Paid");

      // Partially Paid -> Draft / Void / Sent rejected
      await expect(
        updateInvoiceStatusFn({
          data: {
            id: draftPayInv.id,
            expectedVersion: partial.invoice.version,
            nextStatus: "Draft",
          },
        }),
      ).rejects.toThrow(/Cannot void or revert an invoice that has recorded payments/);
      await expect(
        updateInvoiceStatusFn({
          data: {
            id: draftPayInv.id,
            expectedVersion: partial.invoice.version,
            nextStatus: "Void",
          },
        }),
      ).rejects.toThrow(/Cannot void or revert an invoice that has recorded payments/);
      await expect(
        updateInvoiceStatusFn({
          data: {
            id: draftPayInv.id,
            expectedVersion: partial.invoice.version,
            nextStatus: "Sent",
          },
        }),
      ).rejects.toThrow(/Invalid invoice status transition from Partially Paid to Sent/);

      // Complete payment -> Paid
      const full = await recordPaymentFn({
        data: { invoiceId: draftPayInv.id, amountCents: 60_000, method: "Wire" },
      });
      expect(full.invoice.status).toBe("Paid");

      // Paid -> Void / Draft / Sent / Approved rejected
      for (const target of ["Void", "Draft", "Sent", "Approved"] as const) {
        await expect(
          updateInvoiceStatusFn({
            data: { id: draftPayInv.id, expectedVersion: full.invoice.version, nextStatus: target },
          }),
        ).rejects.toThrow();
      }

      // Paid -> Archived allowed, then Archived -> Draft / Approved / Sent / Void rejected (terminal)
      const archivedPaid = await updateInvoiceStatusFn({
        data: { id: draftPayInv.id, expectedVersion: full.invoice.version, nextStatus: "Archived" },
      });
      expect(archivedPaid.invoice.status).toBe("Archived");
      for (const target of ["Draft", "Approved", "Sent", "Void"] as const) {
        await expect(
          updateInvoiceStatusFn({
            data: {
              id: draftPayInv.id,
              expectedVersion: archivedPaid.invoice.version,
              nextStatus: target,
            },
          }),
        ).rejects.toThrow(
          /Invalid invoice status transition from Archived|Cannot void or revert an invoice that has recorded payments/,
        );
      }

      // Unpaid Archived invoice: Archived -> Draft specifically fails state transition
      const unpaidArchInv = await createInvoice({
        title: `Unpaid Archived ${uid}`,
        clientId: clientAId,
        items: [{ description: "Consult", quantity: 1, unitPriceCents: 25_000 }],
      });
      createdInvoiceIds.push(unpaidArchInv.id);
      const archivedUnpaid = await updateInvoiceStatusFn({
        data: {
          id: unpaidArchInv.id,
          expectedVersion: unpaidArchInv.version,
          nextStatus: "Archived",
        },
      });
      for (const target of ["Draft", "Approved", "Sent", "Void"] as const) {
        await expect(
          updateInvoiceStatusFn({
            data: {
              id: unpaidArchInv.id,
              expectedVersion: archivedUnpaid.invoice.version,
              nextStatus: target,
            },
          }),
        ).rejects.toThrow(/Invalid invoice status transition from Archived/);
      }

      // 2) Sent invoice with paidCents > 0 -> Void rejected
      const sentPaidInv = await createInvoice({
        title: `Sent With PaidCents ${uid}`,
        clientId: clientAId,
        items: [{ description: "Audit", quantity: 1, unitPriceCents: 50_000 }],
      });
      createdInvoiceIds.push(sentPaidInv.id);
      const appInv = await updateInvoiceStatus(
        sentPaidInv.id,
        sentPaidInv.version,
        "Approved",
        superId,
      );
      const sntInv = await updateInvoiceStatus(sentPaidInv.id, appInv.version, "Sent", superId);
      await db.update(invoices).set({ paidCents: 10_000 }).where(eq(invoices.id, sentPaidInv.id));

      await expect(
        updateInvoiceStatusFn({
          data: { id: sentPaidInv.id, expectedVersion: sntInv.version, nextStatus: "Void" },
        }),
      ).rejects.toThrow(/Cannot void or revert an invoice that has recorded payments/);
      await expect(
        updateInvoiceStatusFn({
          data: { id: sentPaidInv.id, expectedVersion: sntInv.version, nextStatus: "Archived" },
        }),
      ).rejects.toThrow(/Invalid invoice status transition from Sent to Archived/);
    });

    it("2e. BI, Calendar & My Tasks Role Matrix (Viewer, Content Editor, Lead Manager, Administrator, Super Admin)", async () => {
      const db = getDb();

      // Seed cross-module fixtures owned by leadMgrId / superId
      const leadId = `ch-lead-${uid}`;
      const oppId = `ch-opp-${uid}`;
      const crmTaskOtherId = `ch-ct-other-${uid}`;
      const crmTaskViewerId = `ch-ct-view-${uid}`;
      createdLeadIds.push(leadId);
      createdOppIds.push(oppId);
      createdCrmTaskIds.push(crmTaskOtherId, crmTaskViewerId);

      await db.insert(leads).values({
        id: leadId,
        name: `BI Probe Lead ${uid}`,
        email: `bi-lead-${uid}@example.com`,
        assignedUserId: leadMgrId,
        estimatedBudgetCents: 750_000,
      });
      await db.insert(crmOpportunities).values({
        id: oppId,
        title: `BI Probe Opp ${uid}`,
        leadId,
        stage: "Proposal",
        valueCents: 500_000,
        currency: "USD",
        probability: 60,
        ownerUserId: leadMgrId,
      });
      await db.insert(crmTasks).values([
        {
          id: crmTaskOtherId,
          title: `LeadMgr Private CRM Task ${uid}`,
          assignedUserId: leadMgrId,
          dueAt: new Date("2026-12-26T15:00:00.000Z"),
          priority: "High",
        },
        {
          id: crmTaskViewerId,
          title: `Viewer Own CRM Task ${uid}`,
          assignedUserId: viewerId,
          dueAt: new Date("2026-12-26T16:00:00.000Z"),
          priority: "Low",
        },
      ]);

      const proj = await createProject({ name: `Role Matrix Proj ${uid}`, clientId: clientAId });
      createdProjectIds.push(proj.id);
      const otherProjTask = await createProjectTask({
        projectId: proj.id,
        title: `Admin Only Proj Task ${uid}`,
        assignedUserId: adminId,
        dueDate: "2026-12-26",
      });

      // --- 1. Content Editor: zero operational data in BI, Calendar, or My Tasks (scope: all) ---
      setAdminCookie(editorToken);
      const editorBi = await getBusinessIntelligenceFn();
      expect(editorBi.crm).toBeNull();
      expect(editorBi.projects).toBeNull();
      expect(editorBi.finance).toBeNull();
      expect(editorBi.support).toBeNull();
      expect(editorBi.hr).toBeNull();

      const editorCal = await getCalendarEventsFn({ data: { month: "2026-12" } });
      expect(editorCal.events).toEqual([]);

      const editorTasks = await getMyTasksFn({ data: { scope: "all" } });
      expect(editorTasks.projectTasks.some((t) => t.id === otherProjTask.id)).toBe(false);
      expect(
        editorTasks.crmTasks.some((t) => t.id === crmTaskOtherId || t.id === crmTaskViewerId),
      ).toBe(false);

      // --- 2. Viewer: P0 crm:view_values masking, no finance/hr, and NO crm:read_all leak in My Tasks ---
      setAdminCookie(viewerToken);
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

      const viewerCal = await getCalendarEventsFn({ data: { month: "2026-12" } });
      expect(viewerCal.events.some((e) => e.id === `ct-${crmTaskOtherId}`)).toBe(false);
      expect(viewerCal.events.some((e) => e.id === `ct-${crmTaskViewerId}`)).toBe(true);
      expect(
        viewerCal.events.some((e) => e.source === "invoice" || e.source === "leave_request"),
      ).toBe(false);

      const viewerMyTasksAll = await getMyTasksFn({ data: { scope: "all" } });
      expect(viewerMyTasksAll.permissions.canWriteProjectTasks).toBe(false);
      expect(viewerMyTasksAll.permissions.canWriteCrmTasks).toBe(false);
      // Viewer sees assigned project tasks and own CRM tasks, not every project task.
      expect(viewerMyTasksAll.permissions.canReadAllProjects).toBe(false);
      expect(viewerMyTasksAll.projectTasks.some((t) => t.id === otherProjTask.id)).toBe(false);
      expect(viewerMyTasksAll.crmTasks.some((t) => t.id === crmTaskViewerId)).toBe(true);
      expect(viewerMyTasksAll.crmTasks.some((t) => t.id === crmTaskOtherId)).toBe(false);

      await expect(
        quickToggleCrmTaskFn({ data: { taskId: crmTaskViewerId, completed: true } }),
      ).rejects.toThrow(/Forbidden: requires leads:write/);

      // --- 3. Lead Manager: CRM values visible, projects/finance/support/hr null ---
      setAdminCookie(leadMgrToken);
      const lmBi = await getBusinessIntelligenceFn();
      expect(lmBi.crm?.canViewValues).toBe(true);
      expect(lmBi.crm?.pipelineValueByCurrency?.["USD"]).toBeGreaterThanOrEqual(500_000);
      expect(lmBi.projects).toBeNull();
      expect(lmBi.finance).toBeNull();
      expect(lmBi.support).toBeNull();
      expect(lmBi.hr).toBeNull();

      const lmCal = await getCalendarEventsFn({ data: { month: "2026-12" } });
      expect(lmCal.events.some((e) => e.id === `ct-${crmTaskOtherId}`)).toBe(true);
      expect(
        lmCal.events.some(
          (e) =>
            e.source === "project_task" || e.source === "invoice" || e.source === "leave_request",
        ),
      ).toBe(false);

      const lmMyTasksAll = await getMyTasksFn({ data: { scope: "all" } });
      expect(lmMyTasksAll.crmTasks.some((t) => t.id === crmTaskOtherId)).toBe(true);
      expect(lmMyTasksAll.projectTasks.some((t) => t.id === otherProjTask.id)).toBe(false);

      // --- 4. Administrator: all 5 BI modules visible, crmValues=true, finance:approve & users:manage denied ---
      setAdminCookie(adminToken);
      const adminBi = await getBusinessIntelligenceFn();
      expect(adminBi.crm?.canViewValues).toBe(true);
      expect(adminBi.projects).not.toBeNull();
      expect(adminBi.finance).not.toBeNull();
      expect(adminBi.support).not.toBeNull();
      expect(adminBi.hr).not.toBeNull();

      const adminPortalWs = await listPortalAdminWorkspaceFn();
      expect(adminPortalWs.canManage).toBe(false);
      await expect(
        createPortalAdminUserFn({
          data: {
            email: `denied-${uid}@example.com`,
            fullName: "Denied",
            password: "DeniedStrongPass!2026",
            clientId: clientAId,
            role: "Client User",
          },
        }),
      ).rejects.toThrow(/Forbidden: requires users:manage/);

      // --- 5. Super Admin: all 5 BI modules visible and full permissions ---
      setAdminCookie(superToken);
      const superBi = await getBusinessIntelligenceFn({ data: { days: 30, currency: "USD" } });
      const hrWorkspace = await getHrWorkspaceFn();
      const employeeWorkload = hrWorkspace.workloads.find((row) => row.personnelId === appId);
      expect(employeeWorkload).toBeDefined();
      expect(employeeWorkload?.activeProjectCount).toBe(0);
      expect(employeeWorkload?.approvedMinutes).toBe(0);
      expect(superBi.hr?.activeProjectAssignments).toBeGreaterThanOrEqual(0);
      expect(superBi.permissions).toEqual({
        crm: true,
        crmValues: true,
        projects: true,
        finance: true,
        support: true,
        hr: true,
      });
    });

    it("2e.5 rolls back staff deliverable approval if audit persistence fails", async () => {
      const db = getDb();
      const project = await createProject({
        name: `Approval Recovery ${uid}`,
        clientId: clientAId,
      });
      createdProjectIds.push(project.id);
      const deliverable = await createDeliverable({
        projectId: project.id,
        title: `Recovery Deliverable ${uid}`,
      });
      const trigger = `ch_deliverable_fail_${uid}`;
      const triggerFunction = `ch_deliverable_fail_fn_${uid}`;
      await db.execute(
        sql.raw(`
        CREATE FUNCTION ${triggerFunction}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action = 'project.deliverable_updated' AND NEW.entity_id = '${deliverable.id}' THEN
            RAISE EXCEPTION 'controlled deliverable audit failure';
          END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER ${trigger} BEFORE INSERT ON audit_logs
          FOR EACH ROW EXECUTE FUNCTION ${triggerFunction}();
      `),
      );
      try {
        await expect(
          updateDeliverableWithAudit(deliverable.id, { status: "Approved" }, superId),
        ).rejects.toMatchObject({
          cause: { message: expect.stringMatching(/controlled deliverable audit failure/) },
        });
        const detail = await getProjectDetail(project.id);
        expect(detail?.deliverables.find((row) => row.id === deliverable.id)?.status).toBe("Draft");
      } finally {
        await db.execute(
          sql.raw(`DROP TRIGGER ${trigger} ON audit_logs; DROP FUNCTION ${triggerFunction}();`),
        );
      }
      const approved = await updateDeliverableWithAudit(
        deliverable.id,
        { status: "Approved" },
        superId,
      );
      expect(approved.status).toBe("Approved");
      expect(
        await db.select().from(auditLogs).where(eq(auditLogs.entityId, deliverable.id)),
      ).toHaveLength(1);
    });

    it("2e.4 retries a source-linked project after an injected insert failure", async () => {
      const db = getDb();
      const trigger = `ch_project_fail_${uid}`;
      const triggerFunction = `ch_project_fail_fn_${uid}`;
      await db.execute(
        sql.raw(`
        CREATE FUNCTION ${triggerFunction}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.contract_id = '${contractId}' THEN
            RAISE EXCEPTION 'controlled linked project failure';
          END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER ${trigger} BEFORE INSERT ON projects
          FOR EACH ROW EXECUTE FUNCTION ${triggerFunction}();
      `),
      );
      try {
        await expect(
          createProjectFromSource({ sourceType: "contract", sourceId: contractId }),
        ).rejects.toMatchObject({
          cause: { message: expect.stringMatching(/controlled linked project failure/) },
        });
        expect(
          await db.select().from(projects).where(eq(projects.contractId, contractId)),
        ).toHaveLength(0);
      } finally {
        await db.execute(
          sql.raw(`DROP TRIGGER ${trigger} ON projects; DROP FUNCTION ${triggerFunction}();`),
        );
      }
      const first = await createProjectFromSource({ sourceType: "contract", sourceId: contractId });
      createdProjectIds.push(first.project.id);
      const second = await createProjectFromSource({
        sourceType: "contract",
        sourceId: contractId,
      });
      expect(second.project.id).toBe(first.project.id);
      expect(second.alreadyCreated).toBe(true);
    });

    it("2e.3 rolls back lead conversion on a late audit write failure", async () => {
      const db = getDb();
      const leadId = `ch-rollback-lead-${uid}`;
      const email = `ch-rollback-${uid}@example.com`;
      const trigger = `ch_conversion_fail_${uid}`;
      const triggerFunction = `ch_conversion_fail_fn_${uid}`;
      await db.insert(leads).values({ id: leadId, name: "Rollback Lead", email });
      await db.execute(
        sql.raw(`
        CREATE FUNCTION ${triggerFunction}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action = 'crm.client.convert' AND NEW.metadata->>'leadId' = '${leadId}' THEN
            RAISE EXCEPTION 'controlled conversion audit failure';
          END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER ${trigger} BEFORE INSERT ON audit_logs
          FOR EACH ROW EXECUTE FUNCTION ${triggerFunction}();
      `),
      );
      try {
        await expect(convertLeadToClient({ leadId, actorUserId: superId })).rejects.toMatchObject({
          cause: { message: expect.stringMatching(/controlled conversion audit failure/) },
        });
        const [unchanged] = await db.select().from(leads).where(eq(leads.id, leadId));
        expect(unchanged?.convertedClientId).toBeNull();
        expect(await db.select().from(clients).where(eq(clients.email, email))).toHaveLength(0);
      } finally {
        await db.execute(
          sql.raw(`DROP TRIGGER ${trigger} ON audit_logs; DROP FUNCTION ${triggerFunction}();`),
        );
      }
      try {
        const first = await convertLeadToClient({ leadId, actorUserId: superId });
        const second = await convertLeadToClient({ leadId, actorUserId: superId });
        expect(second.client.id).toBe(first.client.id);
        expect(second.alreadyConverted).toBe(true);
      } finally {
        await db.delete(leads).where(eq(leads.id, leadId));
        await db.delete(clients).where(eq(clients.email, email));
      }
    });

    it("2e.2 rolls back invoice creation and payment on injected database failures", async () => {
      const db = getDb();
      const title = `Rollback Invoice ${uid}`;
      const itemTrigger = `ch_item_fail_${uid}`;
      const itemFunction = `ch_item_fail_fn_${uid}`;
      await db.execute(
        sql.raw(`
        CREATE FUNCTION ${itemFunction}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF EXISTS (SELECT 1 FROM invoices WHERE id = NEW.invoice_id AND title = '${title}') THEN
            RAISE EXCEPTION 'controlled invoice item failure';
          END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER ${itemTrigger} BEFORE INSERT ON invoice_items
          FOR EACH ROW EXECUTE FUNCTION ${itemFunction}();
      `),
      );
      try {
        await expect(
          createInvoice({
            title,
            clientId: clientAId,
            items: [{ description: "Recovery Probe", quantity: 1, unitPriceCents: 10000 }],
          }),
        ).rejects.toMatchObject({
          cause: { message: expect.stringMatching(/controlled invoice item failure/) },
        });
        expect(await db.select().from(invoices).where(eq(invoices.title, title))).toHaveLength(0);
      } finally {
        await db.execute(
          sql.raw(`DROP TRIGGER ${itemTrigger} ON invoice_items; DROP FUNCTION ${itemFunction}();`),
        );
      }

      const invoice = await createInvoice({
        title,
        clientId: clientAId,
        items: [{ description: "Recovery Probe", quantity: 1, unitPriceCents: 10000 }],
      });
      createdInvoiceIds.push(invoice.id);
      const paymentTrigger = `ch_payment_fail_${uid}`;
      const paymentFunction = `ch_payment_fail_fn_${uid}`;
      await db.execute(
        sql.raw(`
        CREATE FUNCTION ${paymentFunction}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.invoice_id = '${invoice.id}' THEN
            RAISE EXCEPTION 'controlled payment failure';
          END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER ${paymentTrigger} BEFORE INSERT ON payments
          FOR EACH ROW EXECUTE FUNCTION ${paymentFunction}();
      `),
      );
      try {
        await expect(
          recordPayment({
            invoiceId: invoice.id,
            amountCents: 5000,
            referenceCode: `retry-${uid}`,
          }),
        ).rejects.toMatchObject({
          cause: { message: expect.stringMatching(/controlled payment failure/) },
        });
        expect((await getInvoiceDetail(invoice.id))?.invoice.paidCents).toBe(0);
        expect((await getInvoiceDetail(invoice.id))?.payments).toHaveLength(0);
      } finally {
        await db.execute(
          sql.raw(
            `DROP TRIGGER ${paymentTrigger} ON payments; DROP FUNCTION ${paymentFunction}();`,
          ),
        );
      }
      const retry = await recordPayment({
        invoiceId: invoice.id,
        amountCents: 5000,
        referenceCode: `retry-${uid}`,
      });
      expect(retry.invoice.paidCents).toBe(5000);
      await expect(
        recordPayment({ invoiceId: invoice.id, amountCents: 5000, referenceCode: `retry-${uid}` }),
      ).rejects.toThrow(/Duplicate payment reference/);
      expect((await getInvoiceDetail(invoice.id))?.payments).toHaveLength(1);
    });

    it("2e.1 aggregates persisted personnel assignments, tasks and approved time", async () => {
      const db = getDb();
      const employeeUserId = `ch-employee-${uid}`;
      const project = await createProject({ name: `Workload Project ${uid}`, clientId: clientAId });
      createdProjectIds.push(project.id);
      try {
        await db.insert(adminUsers).values({
          id: employeeUserId,
          name: `Alex Challenger ${uid}`,
          email: `alex-ch-${uid}@example.com`,
          role: "Viewer",
          status: "Active",
          passwordHash: hashPassword("WorkloadStrong!2026"),
        });
        await db.insert(projectMembers).values({
          projectId: project.id,
          personnelId: appId,
          adminUserId: employeeUserId,
          allocationPct: 60,
        });
        const task = await createProjectTask({
          projectId: project.id,
          title: `Assigned Workload Task ${uid}`,
          assignedUserId: employeeUserId,
          dueDate: "2026-12-27",
        });
        await db.insert(timeEntries).values({
          id: `ch-time-${uid}`,
          projectId: project.id,
          taskId: task.id,
          adminUserId: employeeUserId,
          workDate: "2026-12-26",
          durationMinutes: 90,
          status: "Approved",
        });

        setAdminCookie(superToken);
        const hr = await getHrWorkspaceFn();
        const workload = hr.workloads.find((row) => row.personnelId === appId);
        expect(workload).toMatchObject({
          adminUserId: employeeUserId,
          activeProjectCount: 1,
          activeAllocationPct: 60,
          openTaskCount: 1,
          approvedMinutes: 90,
        });
        const bi = await getBusinessIntelligenceFn();
        expect(bi.hr?.activeProjectAssignments).toBeGreaterThanOrEqual(1);
        expect(bi.hr?.approvedWorkloadMinutes).toBeGreaterThanOrEqual(90);

        setAdminCookie(viewerToken);
        await expect(getHrWorkspaceFn()).rejects.toThrow(/Forbidden/);
        const viewerBi = await getBusinessIntelligenceFn();
        expect(viewerBi.hr).toBeNull();

        await db.update(projects).set({ status: "Archived" }).where(eq(projects.id, project.id));
        setAdminCookie(superToken);
        const archived = (await getHrWorkspaceFn()).workloads.find(
          (row) => row.personnelId === appId,
        );
        expect(archived?.activeProjectCount).toBe(0);
        expect(archived?.openTaskCount).toBe(0);
        expect(archived?.approvedMinutes).toBe(90);
      } finally {
        setAdminCookie(superToken);
        await db.delete(projects).where(eq(projects.id, project.id));
        await db.delete(adminUsers).where(eq(adminUsers.id, employeeUserId));
      }
    });

    it("2f. Additional Boundaries: Portal Ticket Rate Limit, HR Date/Upsert Guards, and Support Cross-Client Project Guard", async () => {
      // HR date inversion & attendance upsert
      setAdminCookie(adminToken);
      await expect(
        createLeaveRequestFn({
          data: {
            personnelId: appId,
            startDate: "2026-12-28",
            endDate: "2026-12-20",
            daysRequested: 1,
          },
        }),
      ).rejects.toThrow(/End date cannot be earlier than start date/);

      const att1 = await recordAttendanceFn({
        data: {
          personnelId: appId,
          workDate: "2026-12-25",
          status: "Remote",
          minutesWorked: 240,
          notes: "Initial half-day",
        },
      });
      const att2 = await recordAttendanceFn({
        data: {
          personnelId: appId,
          workDate: "2026-12-25",
          status: "Present",
          minutesWorked: 480,
          notes: "Updated full-day",
        },
      });
      expect(att2.record.id).toBe(att1.record.id);
      expect(att2.record.minutesWorked).toBe(480);
      expect(att2.record.status).toBe("Present");

      // Portal ticket rate limit (>15 requests per 10 min)
      const rateEmail = `tkt-rate-${uid}@example.com`;
      const ratePass = "TicketRatePass!2026";
      const rateUser = await createClientPortalUser({
        email: rateEmail,
        fullName: "Rate Tester",
        password: ratePass,
        clientId: clientAId,
      });
      createdPortalUserIds.push(rateUser.id);
      const rateSess = await createClientSession(rateEmail, ratePass);
      setClientCookie(rateSess!.token);

      for (let i = 0; i < 15; i++) {
        const t = await createPortalTicketFn({
          data: { subject: `Burst Ticket ${i} ${uid}` },
        });
        createdTicketIds.push(t.ticket.id);
      }
      await expect(
        createPortalTicketFn({ data: { subject: `Burst Ticket 16 ${uid}` } }),
      ).rejects.toThrow(/Too many support requests/);

      // Support cross-client project guard & RBAC denials
      setAdminCookie(superToken);
      const projB = await createProject({ name: `Support Guard Proj ${uid}`, clientId: clientBId });
      createdProjectIds.push(projB.id);

      const { createSupportTicketFn, addSupportMessageFn } = await import("@/lib/support-admin");
      await expect(
        createSupportTicketFn({
          data: {
            clientId: clientAId,
            projectId: projB.id,
            subject: "Cross-client project link",
          },
        }),
      ).rejects.toThrow("Project does not belong to the specified client");

      setAdminCookie(viewerToken);
      await expect(
        createSupportTicketFn({
          data: { clientId: clientAId, subject: "Viewer ticket attempt" },
        }),
      ).rejects.toThrow(/Forbidden: requires support:write/);
      await expect(
        addSupportMessageFn({
          data: { ticketId: "tkt-any", body: "Viewer reply attempt" },
        }),
      ).rejects.toThrow(/Forbidden: requires support:write/);

      setAdminCookie(leadMgrToken);
      await expect(getSupportWorkspaceFn()).rejects.toThrow(/Forbidden: requires support:read/);
    });
  },
);

import crypto from "node:crypto";
import { eq, inArray } from "drizzle-orm";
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
import { createInvoice } from "@/db/repositories/finance.repository";
import { createProject } from "@/db/repositories/projects.repository";
import { addTicketMessage, createTicket } from "@/db/repositories/support.repository";
import {
  adminUsers,
  auditLogs,
  candidates,
  clients,
  crmOpportunities,
  crmOrganizations,
  hiringCases,
  hiringEvents,
  hiringMail,
  invoices,
  jobApplications,
  jobPostings,
  leads,
  projects,
  services,
  supportTickets,
} from "@/db/schema";
import {
  assistProposalDraftFn,
  generateBiBriefingFn,
  screenHiringCaseFn,
  triageSupportTicketFn,
} from "@/lib/internal-ai";
import { assistProposalDraftInternal } from "@/lib/internal-ai.server";
import { operate } from "@/server/hiring";

const HAS_TEST_DB = Boolean(process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"]);

describe.skipIf(!HAS_TEST_DB)("Milestone B — Independent Internal AI Capabilities", () => {
  const uid = crypto.randomBytes(4).toString("hex");
  const superId = `ai-super-${uid}`;
  const superEmail = `ai-super-${uid}@unity.test`;
  const leadMgrId = `ai-lm-${uid}`;
  const leadMgrEmail = `ai-lm-${uid}@unity.test`;
  const editorId = `ai-ed-${uid}`;
  const editorEmail = `ai-ed-${uid}@unity.test`;
  const viewerId = `ai-vw-${uid}`;
  const viewerEmail = `ai-vw-${uid}@unity.test`;

  const clientId = `ai-cli-${uid}`;
  const orgId = `ai-org-${uid}`;
  const leadId = `ai-lead-${uid}`;
  const oppId = `ai-opp-${uid}`;
  const serviceId = `ai-svc-${uid}`;
  const jobId = `ai-job-${uid}`;
  const appId = `ai-app-${uid}`;

  let superToken = "";
  let leadMgrToken = "";
  let editorToken = "";
  let viewerToken = "";

  let projectId = "";
  let ticketId = "";
  let invoiceId = "";

  const origGemini = process.env["GEMINI_API_KEY"];
  const origOpenai = process.env["OPENAI_API_KEY"];

  function setAdminCookie(token: string) {
    mockCookies.clear();
    if (token) mockCookies.set("unity_admin_session", token);
  }

  beforeAll(async () => {
    if (!process.env["DATABASE_URL"] && process.env["TEST_DATABASE_URL"]) {
      process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
    }
    delete process.env["GEMINI_API_KEY"];
    delete process.env["OPENAI_API_KEY"];

    const db = getDb();
    const pass = "InternalAiStrong!2026";
    const passwordHash = hashPassword(pass);

    await db.insert(adminUsers).values([
      {
        id: superId,
        name: "AI Super Admin",
        email: superEmail,
        role: "Super Admin",
        status: "Active",
        passwordHash,
      },
      {
        id: leadMgrId,
        name: "AI Lead Manager",
        email: leadMgrEmail,
        role: "Lead Manager",
        status: "Active",
        passwordHash,
      },
      {
        id: editorId,
        name: "AI Content Editor",
        email: editorEmail,
        role: "Content Editor",
        status: "Active",
        passwordHash,
      },
      {
        id: viewerId,
        name: "AI Viewer",
        email: viewerEmail,
        role: "Viewer",
        status: "Active",
        passwordHash,
      },
    ]);

    for (const email of [superEmail, leadMgrEmail, editorEmail, viewerEmail]) {
      clearRateLimit(`${email}|unknown`);
    }

    const [sAuth, lAuth, eAuth, vAuth] = await Promise.all([
      authenticateAdmin(superEmail, pass, {}, db),
      authenticateAdmin(leadMgrEmail, pass, {}, db),
      authenticateAdmin(editorEmail, pass, {}, db),
      authenticateAdmin(viewerEmail, pass, {}, db),
    ]);
    if (!sAuth.ok || !lAuth.ok || !eAuth.ok || !vAuth.ok) {
      throw new Error("Failed to authenticate internal AI test users");
    }
    superToken = sAuth.token;
    leadMgrToken = lAuth.token;
    editorToken = eAuth.token;
    viewerToken = vAuth.token;

    await db.insert(services).values({
      id: serviceId,
      slug: serviceId,
      title: `PostgreSQL High Availability Tuning ${uid}`,
      category: "Database Performance",
      status: "Published",
      description: "Query tuning, failover testing, and PostgreSQL cluster hardening.",
    });

    await db.insert(clients).values({
      id: clientId,
      companyName: `Northwind Data ${uid}`,
      email: `northwind-${uid}@example.com`,
    });

    await db.insert(crmOrganizations).values({
      id: orgId,
      legalName: `Northwind Holdings ${uid}`,
      industry: "FinTech",
    });

    await db.insert(leads).values({
      id: leadId,
      name: "Jordan Lee",
      company: `Northwind Holdings ${uid}`,
      email: `jordan-${uid}@example.com`,
      serviceInterest: "Database Performance",
      serviceDivision: "Database & Cloud",
      message: "Need zero-downtime PostgreSQL 16 migration and query latency reduction.",
      estimatedBudgetCents: 999_888,
      currency: "USD",
    });

    await db.insert(crmOpportunities).values({
      id: oppId,
      title: `Northwind PG16 Cluster Upgrade ${uid}`,
      leadId,
      organizationId: orgId,
      clientId,
      serviceDivision: "Database & Cloud",
      stage: "Proposal",
      valueCents: 888_777,
      currency: "USD",
      probability: 65,
      ownerUserId: leadMgrId,
    });

    await db.insert(jobPostings).values({
      id: jobId,
      title: `Senior PostgreSQL DBA ${uid}`,
      category: "Database Engineering",
      status: "Published",
      content: "Requires 6+ years PostgreSQL, replication, query tuning, AWS RDS, and failover.",
    });

    await db.insert(jobApplications).values({
      id: appId,
      jobId,
      jobTitle: `Senior PostgreSQL DBA ${uid}`,
      candidateName: `Taylor Postgres ${uid}`,
      candidateEmail: `taylor-${uid}@example.com`,
      resumeFilename: "taylor-postgres-dba-resume.pdf",
      coverNote:
        "7 years architecting PostgreSQL replication clusters on AWS RDS with deep query tuning experience.",
      status: "New",
    });

    await db
      .update(hiringCases)
      .set({ details: { round: 1, intakeSource: "careers" } })
      .where(eq(hiringCases.application, appId));

    const proj = await createProject({
      name: `Northwind Migration ${uid}`,
      clientId,
      serviceDivision: "Database & Cloud",
      budgetCents: 1_500_000,
      currency: "USD",
    });
    projectId = proj.id;

    const inv = await createInvoice({
      title: `Overdue Milestone ${uid}`,
      clientId,
      projectId,
      currency: "USD",
      dueDate: "2020-01-01",
      items: [{ description: "Architecture Audit", quantity: 1, unitPriceCents: 350_000 }],
    });
    invoiceId = inv.id;

    const tkt = await createTicket({
      clientId,
      projectId,
      subject: `Production query latency spike on PostgreSQL replica ${uid}`,
      description:
        "Read replica queries experiencing slow latency and lock waits during peak reporting.",
      priority: "High",
      category: "General",
    });
    ticketId = tkt.id;

    await addTicketMessage({
      ticketId,
      authorType: "client",
      authorName: "Jordan Lee",
      body: "Client observation: reporting queries are timing out after 30 seconds.",
      isInternalNote: false,
    });

    await addTicketMessage({
      ticketId,
      authorType: "staff",
      authorId: superId,
      authorName: superEmail,
      body: "INTERNAL_SECRET_DIAGNOSTIC_9942_DO_NOT_LEAK: customer forgot to add composite index.",
      isInternalNote: true,
    });
  });

  beforeEach(() => {
    delete process.env["GEMINI_API_KEY"];
    delete process.env["OPENAI_API_KEY"];
    setAdminCookie(superToken);
  });

  afterAll(async () => {
    if (origGemini !== undefined) process.env["GEMINI_API_KEY"] = origGemini;
    else delete process.env["GEMINI_API_KEY"];
    if (origOpenai !== undefined) process.env["OPENAI_API_KEY"] = origOpenai;
    else delete process.env["OPENAI_API_KEY"];

    const db = getDb();
    try {
      if (ticketId) await db.delete(supportTickets).where(eq(supportTickets.id, ticketId));
      if (invoiceId) await db.delete(invoices).where(eq(invoices.id, invoiceId));
      if (projectId) await db.delete(projects).where(eq(projects.id, projectId));
      await db.delete(crmOpportunities).where(eq(crmOpportunities.id, oppId));
      await db.delete(leads).where(eq(leads.id, leadId));
      await db.delete(crmOrganizations).where(eq(crmOrganizations.id, orgId));
      await db.delete(clients).where(eq(clients.id, clientId));
      await db.delete(services).where(eq(services.id, serviceId));
      await db.delete(hiringMail).where(eq(hiringMail.application, appId));
      await db.delete(hiringEvents).where(eq(hiringEvents.application, appId));
      await db.delete(hiringCases).where(eq(hiringCases.application, appId));
      await db.delete(candidates).where(eq(candidates.email, `taylor-${uid}@example.com`));
      await db.delete(jobApplications).where(eq(jobApplications.id, appId));
      await db.delete(jobPostings).where(eq(jobPostings.id, jobId));
      await db
        .delete(auditLogs)
        .where(inArray(auditLogs.actorUserId, [superId, leadMgrId, editorId, viewerId]));
      await db
        .delete(adminUsers)
        .where(inArray(adminUsers.id, [superId, leadMgrId, editorId, viewerId]));
    } finally {
      await closeDbPool();
    }
  });

  it("enforces authentication and RBAC across all 4 internal AI server functions", async () => {
    // Unauthenticated rejected
    mockCookies.clear();
    await expect(screenHiringCaseFn({ data: { applicationId: appId } })).rejects.toThrow(
      "Unauthorized",
    );
    await expect(triageSupportTicketFn({ data: { ticketId } })).rejects.toThrow("Unauthorized");
    await expect(assistProposalDraftFn({ data: { opportunityId: oppId } })).rejects.toThrow(
      "Unauthorized",
    );
    await expect(generateBiBriefingFn({ data: { days: 30, currency: "USD" } })).rejects.toThrow(
      "Unauthorized",
    );

    // Viewer denied recruitment:manage, support:write, proposals:write
    setAdminCookie(viewerToken);
    await expect(screenHiringCaseFn({ data: { applicationId: appId } })).rejects.toThrow(
      /Forbidden: requires recruitment:manage/,
    );
    await expect(triageSupportTicketFn({ data: { ticketId } })).rejects.toThrow(
      /Forbidden: requires support:write/,
    );
    await expect(assistProposalDraftFn({ data: { opportunityId: oppId } })).rejects.toThrow(
      /Forbidden: requires proposals:write/,
    );

    // Lead Manager denied recruitment:manage and support:write, allowed proposals:write
    setAdminCookie(leadMgrToken);
    await expect(screenHiringCaseFn({ data: { applicationId: appId } })).rejects.toThrow(
      /Forbidden: requires recruitment:manage/,
    );
    await expect(triageSupportTicketFn({ data: { ticketId } })).rejects.toThrow(
      /Forbidden: requires support:write/,
    );

    // Content Editor denied BI briefing (lacks all BI read permissions)
    setAdminCookie(editorToken);
    await expect(generateBiBriefingFn({ data: { days: 30, currency: "USD" } })).rejects.toThrow(
      /Forbidden/,
    );
  });

  it("screenHiringCaseFn transactionally updates hiring_cases.revision & details, syncs job_applications.ai_score/ai_reason, and preserves concurrency", async () => {
    const db = getDb();
    const [beforeCase] = await db
      .select()
      .from(hiringCases)
      .where(eq(hiringCases.application, appId));
    expect(beforeCase?.revision).toBe(0);

    const res = await screenHiringCaseFn({ data: { applicationId: appId } });
    expect(res.ok).toBe(true);
    expect(res.screening.mode).toBe("local");
    expect(res.screening.score).toBeGreaterThanOrEqual(65);
    expect(res.screening.shortlisted).toBe(true);
    expect(res.screening.reason.length).toBeGreaterThan(10);
    expect(new Date(res.screening.screenedAt).toString()).not.toBe("Invalid Date");

    const [afterCase] = await db
      .select()
      .from(hiringCases)
      .where(eq(hiringCases.application, appId));
    expect(afterCase?.revision).toBe(1);
    const details = afterCase?.details as Record<string, unknown>;
    expect(details["round"]).toBe(1);
    expect(details["intakeSource"]).toBe("careers");
    expect(details["aiScreening"]).toMatchObject({
      score: res.screening.score,
      shortlisted: res.screening.shortlisted,
      reason: res.screening.reason,
      mode: "local",
    });

    const [afterApp] = await db.select().from(jobApplications).where(eq(jobApplications.id, appId));
    expect(afterApp?.aiScore).toBe(res.screening.score);
    expect(afterApp?.aiReason).toBe(res.screening.reason);

    const events = await db.select().from(hiringEvents).where(eq(hiringEvents.application, appId));
    expect(events.some((ev) => ev.action === "AI Screened")).toBe(true);

    // Concurrency verification: stale revision 0 fails, refreshed revision 1 succeeds
    const client = await getPgPool().connect();
    try {
      await expect(
        operate(
          client as unknown as PoolClient,
          { userId: superId, email: superEmail, role: "Super Admin", isAuthorizedSignatory: false },
          { id: appId, revision: 0, action: "Review", fields: {} },
        ),
      ).rejects.toThrow(/refresh and retry/i);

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

    // Non-existent applicationId rejects cleanly
    await expect(screenHiringCaseFn({ data: { applicationId: "missing-app-id" } })).rejects.toThrow(
      "Hiring case not found",
    );
  });

  it("triageSupportTicketFn provides grounded advisory triage and strictly isolates internal staff notes", async () => {
    const db = getDb();
    const [beforeTicket] = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.id, ticketId));

    const res = await triageSupportTicketFn({ data: { ticketId } });
    expect(res.ok).toBe(true);
    expect(res.triage.mode).toBe("local");
    expect(res.triage.suggestedCategory).toBe("Database Performance");
    expect(["High", "Urgent", "Critical"]).toContain(res.triage.suggestedPriority);
    expect(res.triage.slaRisk.length).toBeGreaterThan(0);
    expect(res.triage.sources.length).toBeGreaterThan(0);
    expect(res.triage.draftReply).toContain(beforeTicket!.referenceCode);

    // Must NEVER leak internal staff note content into summary or client-facing draftReply
    expect(res.triage.summary).not.toContain("INTERNAL_SECRET_DIAGNOSTIC_9942_DO_NOT_LEAK");
    expect(res.triage.draftReply).not.toContain("INTERNAL_SECRET_DIAGNOSTIC_9942_DO_NOT_LEAK");
    expect(res.triage.draftReply).not.toContain("composite index");

    // Must remain strictly advisory (does not mutate ticket status/priority)
    const [afterTicket] = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.id, ticketId));
    expect(afterTicket?.status).toBe(beforeTicket?.status);
    expect(afterTicket?.priority).toBe(beforeTicket?.priority);
  });

  it("assistProposalDraftFn respects crm:view_values masking and grounds in CRM + published services", async () => {
    // Lead Manager has proposals:write + crm:view_values
    setAdminCookie(leadMgrToken);
    const fullRes = await assistProposalDraftFn({
      data: { opportunityId: oppId, leadId },
    });
    expect(fullRes.ok).toBe(true);
    expect(fullRes.draft.mode).toBe("local");
    expect(fullRes.draft.executiveSummary).toContain(`Northwind Holdings ${uid}`);
    expect(fullRes.draft.executiveSummary).toContain("8,887.77");
    expect(fullRes.draft.scopeBullets.length).toBeGreaterThanOrEqual(3);
    expect(fullRes.draft.deliverables.length).toBeGreaterThanOrEqual(3);

    // Masked execution (crm:view_values = false) omits all monetary figures
    const maskedDraft = await assistProposalDraftInternal({
      opportunityId: oppId,
      leadId,
      canViewValues: false,
      actorUserId: leadMgrId,
    });
    expect(maskedDraft.mode).toBe("local");
    expect(maskedDraft.executiveSummary).toContain(`Northwind Holdings ${uid}`);
    expect(maskedDraft.executiveSummary).not.toContain("8,887.77");
    expect(maskedDraft.executiveSummary).not.toContain("9,998.88");
    expect(maskedDraft.scopeBullets.join(" ")).not.toContain("8,887.77");
  });

  it("generateBiBriefingFn preserves RBAC module isolation and crm:view_values P0 masking", async () => {
    // Viewer has leads:read, projects:read, support:read — NO crm:view_values, NO finance:read, NO hr:read
    setAdminCookie(viewerToken);
    const viewerRes = await generateBiBriefingFn({ data: { days: 30, currency: "USD" } });
    expect(viewerRes.ok).toBe(true);
    expect(viewerRes.briefing.mode).toBe("local");
    const viewerText = [
      viewerRes.briefing.headline,
      ...viewerRes.briefing.highlights,
      ...viewerRes.briefing.risks,
      ...viewerRes.briefing.recommendations,
    ].join("\n");
    expect(viewerText).toContain("CRM:");
    expect(viewerText).toContain("Delivery:");
    expect(viewerText).toContain("Support:");
    expect(viewerText).not.toContain("Finance (");
    expect(viewerText).not.toContain("People/HR:");
    expect(viewerText).not.toContain("8,887.77");
    expect(viewerText).not.toContain("3,500.00");

    // Super Admin receives full cross-module briefing including Finance overdue invoice risk
    setAdminCookie(superToken);
    const superRes = await generateBiBriefingFn({ data: { days: 30, currency: "USD" } });
    expect(superRes.ok).toBe(true);
    expect(superRes.briefing.mode).toBe("local");
    const superText = [
      superRes.briefing.headline,
      ...superRes.briefing.highlights,
      ...superRes.briefing.risks,
      ...superRes.briefing.recommendations,
    ].join("\n");
    expect(superText).toContain("Finance (USD):");
    expect(superText).toContain("People/HR:");
    expect(superText).toContain("overdue invoice");
    expect(superText).toContain("3,500.00");
  });
});

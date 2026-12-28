import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeader } from "@tanstack/react-start/server";
import { and, asc, desc, eq, isNotNull, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { hasPermission } from "./rbac";

const SESSION_COOKIE = "unity_admin_session";

function readCookieFromHeader(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function getSessionCookieToken(): string | undefined {
  const direct = typeof getCookie === "function" ? getCookie(SESSION_COOKIE) : undefined;
  if (direct) return direct;
  if (typeof getRequestHeader === "function") {
    return readCookieFromHeader(getRequestHeader("cookie"), SESSION_COOKIE);
  }
  return undefined;
}

async function requireWorkspaceSession() {
  const token = getSessionCookieToken();
  if (!token) throw new Error("Unauthorized");
  if (!process.env["DATABASE_URL"]?.trim()) {
    throw new Error("PostgreSQL DATABASE_URL is required");
  }
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(token);
  if (!session) throw new Error("Unauthorized");
  return session;
}

export function parseStrictIsoDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const [yStr, mStr, dStr] = trimmed.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() + 1 !== m ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return trimmed;
}

const MyTasksFilterSchema = z.object({
  scope: z.enum(["mine", "all"]).optional(),
});

export const getMyTasksFn = createServerFn({ method: "GET" })
  .validator((data?: z.input<typeof MyTasksFilterSchema>) => MyTasksFilterSchema.parse(data ?? {}))
  .handler(async ({ data }) => {
    const session = await requireWorkspaceSession();
    const scope = data.scope ?? "mine";

    const canReadProjects = hasPermission(session.role, "projects:read");
    const canReadAllProjects = hasPermission(session.role, "projects:manage");
    const canReadCrm = hasPermission(session.role, "leads:read");
    const canReadAllCrm = hasPermission(session.role, "crm:read_all");
    const canWriteProjectTasks = hasPermission(session.role, "projects:write");
    const canWriteCrmTasks = hasPermission(session.role, "leads:write");

    const [{ getDb }, { adminUsers, crmTasks, projectTasks, projects }] = await Promise.all([
      import("../db/client.server"),
      import("../db/schema"),
    ]);
    const db = getDb();

    const projectTasksQuery = db
      .select({
        id: projectTasks.id,
        projectId: projectTasks.projectId,
        projectName: projects.name,
        projectReferenceCode: projects.referenceCode,
        title: projectTasks.title,
        description: projectTasks.description,
        status: projectTasks.status,
        priority: projectTasks.priority,
        assignedUserId: projectTasks.assignedUserId,
        assignedUserName: adminUsers.name,
        dueDate: projectTasks.dueDate,
        estimatedMinutes: projectTasks.estimatedMinutes,
        actualMinutes: projectTasks.actualMinutes,
        version: projectTasks.version,
        completedAt: projectTasks.completedAt,
        updatedAt: projectTasks.updatedAt,
      })
      .from(projectTasks)
      .innerJoin(projects, eq(projectTasks.projectId, projects.id))
      .leftJoin(adminUsers, eq(projectTasks.assignedUserId, adminUsers.id));

    const crmTasksQuery = db
      .select({
        id: crmTasks.id,
        title: crmTasks.title,
        taskType: crmTasks.taskType,
        description: crmTasks.description,
        leadId: crmTasks.leadId,
        opportunityId: crmTasks.opportunityId,
        organizationId: crmTasks.organizationId,
        assignedUserId: crmTasks.assignedUserId,
        assignedUserName: adminUsers.name,
        dueAt: crmTasks.dueAt,
        priority: crmTasks.priority,
        completedAt: crmTasks.completedAt,
        updatedAt: crmTasks.updatedAt,
      })
      .from(crmTasks)
      .leftJoin(adminUsers, eq(crmTasks.assignedUserId, adminUsers.id));

    const showAllProjects = scope === "all" && canReadAllProjects;
    const showAllCrm = scope === "all" && canReadCrm && canReadAllCrm;

    const [rawProjectTasks, rawCrmTasks] = await Promise.all([
      showAllProjects
        ? projectTasksQuery
            .where(ne(projects.status, "Archived"))
            .orderBy(desc(projectTasks.updatedAt))
        : projectTasksQuery
            .where(
              and(eq(projectTasks.assignedUserId, session.userId), ne(projects.status, "Archived")),
            )
            .orderBy(desc(projectTasks.updatedAt)),
      showAllCrm
        ? crmTasksQuery.orderBy(desc(crmTasks.updatedAt))
        : crmTasksQuery
            .where(eq(crmTasks.assignedUserId, session.userId))
            .orderBy(desc(crmTasks.updatedAt)),
    ]);

    const nowMs = Date.now();
    return {
      ok: true,
      scope,
      permissions: {
        canWriteProjectTasks,
        canWriteCrmTasks,
        canReadProjects,
        canReadAllProjects,
        canReadCrm,
        canReadAllCrm,
      },
      projectTasks: rawProjectTasks.map((t) => ({
        ...t,
        completedAt: t.completedAt ? t.completedAt.toISOString() : null,
        updatedAt: t.updatedAt.toISOString(),
      })),
      crmTasks: rawCrmTasks.map((t) => ({
        ...t,
        dueAt: t.dueAt ? t.dueAt.toISOString() : null,
        completedAt: t.completedAt ? t.completedAt.toISOString() : null,
        updatedAt: t.updatedAt.toISOString(),
        isOverdue: !t.completedAt && Boolean(t.dueAt && t.dueAt.getTime() < nowMs),
      })),
    };
  });

const QuickToggleCrmTaskSchema = z.object({
  taskId: z.string().trim().min(1).max(128),
  completed: z.boolean(),
});

export const quickToggleCrmTaskFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof QuickToggleCrmTaskSchema>) =>
    QuickToggleCrmTaskSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireWorkspaceSession();
    if (!hasPermission(session.role, "leads:write")) {
      throw new Error("Forbidden: requires leads:write");
    }
    const { toggleTaskComplete } = await import("../db/repositories/crm.repository");
    const task = await toggleTaskComplete({
      taskId: data.taskId,
      completed: data.completed,
      actorUserId: session.userId,
    });
    return { ok: true, task };
  });

export type CalendarEventDto = {
  id: string;
  date: string;
  endDate?: string;
  title: string;
  source: "project_task" | "project_milestone" | "crm_task" | "leave_request" | "invoice";
  status: string;
  priority?: string;
  linkUrl: string;
  meta?: string;
};

const CalendarFilterSchema = z.object({
  month: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}$/, "Month must use YYYY-MM format")
    .optional(),
});

export const getCalendarEventsFn = createServerFn({ method: "GET" })
  .validator((data?: z.input<typeof CalendarFilterSchema>) =>
    CalendarFilterSchema.parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const session = await requireWorkspaceSession();
    const canReadProjects = hasPermission(session.role, "projects:read");
    const canReadCrm = hasPermission(session.role, "leads:read");
    const canReadAllCrm = hasPermission(session.role, "crm:read_all");
    const canReadHr = hasPermission(session.role, "hr:read");
    const canReadFinance = hasPermission(session.role, "finance:read");

    const targetMonth = data.month ?? null;
    const monthStart = targetMonth ? `${targetMonth}-01` : null;
    const monthEnd = targetMonth ? `${targetMonth}-31` : null;

    const [
      { getDb },
      {
        crmTasks,
        invoices,
        jobApplications,
        leaveRequests,
        projectMilestones,
        projectTasks,
        projects,
      },
    ] = await Promise.all([import("../db/client.server"), import("../db/schema")]);
    const db = getDb();

    const [projTasks, projMilestones, crmTaskRows, leaveRows, openInvoices] = await Promise.all([
      canReadProjects
        ? db
            .select({
              id: projectTasks.id,
              projectId: projectTasks.projectId,
              projectName: projects.name,
              projectRef: projects.referenceCode,
              title: projectTasks.title,
              status: projectTasks.status,
              priority: projectTasks.priority,
              dueDate: projectTasks.dueDate,
            })
            .from(projectTasks)
            .innerJoin(projects, eq(projectTasks.projectId, projects.id))
            .where(and(ne(projectTasks.dueDate, ""), ne(projects.status, "Archived")))
        : Promise.resolve([]),
      canReadProjects
        ? db
            .select({
              id: projectMilestones.id,
              projectId: projectMilestones.projectId,
              projectName: projects.name,
              projectRef: projects.referenceCode,
              title: projectMilestones.title,
              status: projectMilestones.status,
              dueDate: projectMilestones.dueDate,
            })
            .from(projectMilestones)
            .innerJoin(projects, eq(projectMilestones.projectId, projects.id))
            .where(and(ne(projectMilestones.dueDate, ""), ne(projects.status, "Archived")))
        : Promise.resolve([]),
      canReadCrm
        ? db
            .select({
              id: crmTasks.id,
              title: crmTasks.title,
              taskType: crmTasks.taskType,
              priority: crmTasks.priority,
              dueAt: crmTasks.dueAt,
              completedAt: crmTasks.completedAt,
              assignedUserId: crmTasks.assignedUserId,
            })
            .from(crmTasks)
            .where(
              canReadAllCrm
                ? isNotNull(crmTasks.dueAt)
                : and(isNotNull(crmTasks.dueAt), eq(crmTasks.assignedUserId, session.userId)),
            )
        : Promise.resolve([]),
      canReadHr
        ? db
            .select({
              id: leaveRequests.id,
              personnelId: leaveRequests.personnelId,
              candidateName: jobApplications.candidateName,
              category: leaveRequests.category,
              startDate: leaveRequests.startDate,
              endDate: leaveRequests.endDate,
              status: leaveRequests.status,
            })
            .from(leaveRequests)
            .leftJoin(jobApplications, eq(leaveRequests.personnelId, jobApplications.id))
            .where(ne(leaveRequests.status, "Rejected"))
        : Promise.resolve([]),
      canReadFinance
        ? db
            .select({
              id: invoices.id,
              referenceCode: invoices.referenceCode,
              title: invoices.title,
              status: invoices.status,
              dueDate: invoices.dueDate,
              totalCents: invoices.totalCents,
              paidCents: invoices.paidCents,
            })
            .from(invoices)
            .where(
              and(
                ne(invoices.status, "Paid"),
                ne(invoices.status, "Void"),
                ne(invoices.status, "Archived"),
                ne(invoices.dueDate, ""),
              ),
            )
        : Promise.resolve([]),
    ]);

    const events: CalendarEventDto[] = [];

    for (const t of projTasks) {
      const d = parseStrictIsoDate(t.dueDate);
      if (!d) continue;
      if (targetMonth && !d.startsWith(targetMonth)) continue;
      events.push({
        id: `pt-${t.id}`,
        date: d,
        title: t.title,
        source: "project_task",
        status: t.status,
        priority: t.priority,
        linkUrl: `/admin/projects?tab=tasks&projectId=${encodeURIComponent(t.projectId)}`,
        meta: `${t.projectRef} · ${t.projectName}`,
      });
    }

    for (const m of projMilestones) {
      const d = parseStrictIsoDate(m.dueDate);
      if (!d) continue;
      if (targetMonth && !d.startsWith(targetMonth)) continue;
      events.push({
        id: `pm-${m.id}`,
        date: d,
        title: m.title,
        source: "project_milestone",
        status: m.status,
        linkUrl: `/admin/projects?tab=milestones&projectId=${encodeURIComponent(m.projectId)}`,
        meta: `${m.projectRef} · ${m.projectName}`,
      });
    }

    for (const c of crmTaskRows) {
      if (!c.dueAt) continue;
      const d = parseStrictIsoDate(c.dueAt.toISOString().slice(0, 10));
      if (!d) continue;
      if (targetMonth && !d.startsWith(targetMonth)) continue;
      events.push({
        id: `ct-${c.id}`,
        date: d,
        title: c.title,
        source: "crm_task",
        status: c.completedAt ? "Completed" : "Open",
        priority: c.priority,
        linkUrl: "/admin/leads?tab=tasks",
        meta: c.taskType,
      });
    }

    for (const lr of leaveRows) {
      const start = parseStrictIsoDate(lr.startDate);
      if (!start) continue;
      const end = parseStrictIsoDate(lr.endDate) ?? start;
      if (monthStart && monthEnd) {
        if (end < monthStart || start > monthEnd) continue;
      }
      const ev: CalendarEventDto = {
        id: `lv-${lr.id}`,
        date: start,
        title: `${lr.candidateName ?? lr.personnelId} (${lr.category})`,
        source: "leave_request",
        status: lr.status,
        linkUrl: "/admin/hr?tab=leave",
        meta: start === end ? start : `${start} → ${end}`,
      };
      if (end !== start) ev.endDate = end;
      events.push(ev);
    }

    for (const inv of openInvoices) {
      if (inv.totalCents <= inv.paidCents) continue;
      const d = parseStrictIsoDate(inv.dueDate);
      if (!d) continue;
      if (targetMonth && !d.startsWith(targetMonth)) continue;
      events.push({
        id: `inv-${inv.id}`,
        date: d,
        title: `${inv.referenceCode}: ${inv.title}`,
        source: "invoice",
        status: inv.status,
        linkUrl: `/admin/finance?tab=invoices&invoiceId=${encodeURIComponent(inv.id)}`,
        meta: "Invoice Due",
      });
    }

    events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));

    return {
      ok: true,
      month: targetMonth ?? new Date().toISOString().slice(0, 7),
      permissions: {
        projects: canReadProjects,
        crm: canReadCrm,
        hr: canReadHr,
        finance: canReadFinance,
      },
      events,
    };
  });

const BiFilterSchema = z.object({
  days: z.number().int().min(7).max(365).optional(),
  currency: z.string().trim().min(3).max(8).optional(),
});

export const getBusinessIntelligenceFn = createServerFn({ method: "GET" })
  .validator((data?: z.input<typeof BiFilterSchema>) => BiFilterSchema.parse(data ?? {}))
  .handler(async ({ data }) => {
    const session = await requireWorkspaceSession();
    const days = data.days ?? 30;
    const currency = (data.currency ?? "USD").toUpperCase();
    const sinceDate = new Date(Date.now() - days * 86_400_000);
    const sinceIsoDate = sinceDate.toISOString().slice(0, 10);
    const todayIso = new Date().toISOString().slice(0, 10);

    const canReadCrm = hasPermission(session.role, "leads:read");
    const canViewValues = hasPermission(session.role, "crm:view_values");
    const canReadAllCrm = hasPermission(session.role, "crm:read_all");
    const canReadProjects = hasPermission(session.role, "projects:read");
    const canReadFinance = hasPermission(session.role, "finance:read");
    const canReadSupport = hasPermission(session.role, "support:read");
    const canReadHr = hasPermission(session.role, "hr:read");

    const [
      { getDb },
      {
        attendanceRecords,
        contracts,
        crmOpportunities,
        expenses,
        invoices,
        leads,
        leaveRequests,
        payments,
        personnel,
        projectMilestones,
        projectTasks,
        projects,
        proposals,
        supportTickets,
        timeEntries,
      },
    ] = await Promise.all([import("../db/client.server"), import("../db/schema")]);
    const db = getDb();

    // --- CRM ---
    const crmPromise = canReadCrm
      ? (async () => {
          const leadFilter = canReadAllCrm
            ? isNull(leads.archivedAt)
            : and(isNull(leads.archivedAt), eq(leads.assignedUserId, session.userId));
          const oppFilter = canReadAllCrm
            ? isNull(crmOpportunities.archivedAt)
            : and(
                isNull(crmOpportunities.archivedAt),
                eq(crmOpportunities.ownerUserId, session.userId),
              );

          const [leadRows, oppRows, proposalRows, contractRows] = await Promise.all([
            db
              .select({
                id: leads.id,
                source: leads.source,
                status: leads.status,
                createdAt: leads.createdAt,
              })
              .from(leads)
              .where(leadFilter),
            db
              .select({
                id: crmOpportunities.id,
                stage: crmOpportunities.stage,
                valueCents: crmOpportunities.valueCents,
                currency: crmOpportunities.currency,
                probability: crmOpportunities.probability,
              })
              .from(crmOpportunities)
              .where(oppFilter),
            db
              .select({
                id: proposals.id,
                status: proposals.status,
                currency: proposals.currency,
                totalCents: proposals.totalCents,
              })
              .from(proposals),
            db
              .select({
                id: contracts.id,
                status: contracts.status,
              })
              .from(contracts),
          ]);

          const leadsBySourceMap = new Map<string, number>();
          let recentLeadCount = 0;
          for (const l of leadRows) {
            const src = l.source || "Unknown";
            leadsBySourceMap.set(src, (leadsBySourceMap.get(src) ?? 0) + 1);
            if (l.createdAt >= sinceDate) recentLeadCount += 1;
          }

          const stageMap = new Map<string, { count: number; valueCents: number }>();
          let openOpportunityCount = 0;
          let wonOpportunityCount = 0;
          let lostOpportunityCount = 0;
          const pipelineValueMap = new Map<string, number>();
          const weightedForecastMap = new Map<string, number>();
          const wonValueMap = new Map<string, number>();

          for (const o of oppRows) {
            const stage = o.stage || "New Inquiry";
            const entry = stageMap.get(stage) ?? { count: 0, valueCents: 0 };
            entry.count += 1;
            const val = Number(o.valueCents ?? 0);
            entry.valueCents += val;
            stageMap.set(stage, entry);

            const cur = o.currency || "USD";
            if (stage === "Closed Won") {
              wonOpportunityCount += 1;
              wonValueMap.set(cur, (wonValueMap.get(cur) ?? 0) + val);
            } else if (stage === "Closed Lost") {
              lostOpportunityCount += 1;
            } else {
              openOpportunityCount += 1;
              pipelineValueMap.set(cur, (pipelineValueMap.get(cur) ?? 0) + val);
              const weighted = Math.round((val * Math.max(0, Math.min(100, o.probability))) / 100);
              weightedForecastMap.set(cur, (weightedForecastMap.get(cur) ?? 0) + weighted);
            }
          }

          const proposalByStatus: Record<string, number> = {};
          const proposalValueMap = new Map<string, number>();
          for (const p of proposalRows) {
            proposalByStatus[p.status] = (proposalByStatus[p.status] ?? 0) + 1;
            const cur = p.currency || "USD";
            proposalValueMap.set(cur, (proposalValueMap.get(cur) ?? 0) + Number(p.totalCents ?? 0));
          }

          const contractByStatus: Record<string, number> = {};
          for (const c of contractRows) {
            contractByStatus[c.status] = (contractByStatus[c.status] ?? 0) + 1;
          }

          return {
            canViewValues,
            leadCount: leadRows.length,
            recentLeadCount,
            leadsBySource: Array.from(leadsBySourceMap.entries())
              .map(([source, count]) => ({ source, count }))
              .sort((a, b) => b.count - a.count),
            openOpportunityCount,
            wonOpportunityCount,
            lostOpportunityCount,
            opportunitiesByStage: Array.from(stageMap.entries()).map(([stage, info]) => ({
              stage,
              count: info.count,
              valueCents: canViewValues ? info.valueCents : null,
            })),
            proposalCounts: {
              total: proposalRows.length,
              byStatus: proposalByStatus,
            },
            contractCounts: {
              total: contractRows.length,
              byStatus: contractByStatus,
            },
            pipelineValueByCurrency: canViewValues
              ? Object.fromEntries(pipelineValueMap.entries())
              : null,
            weightedForecastByCurrency: canViewValues
              ? Object.fromEntries(weightedForecastMap.entries())
              : null,
            wonValueByCurrency: canViewValues ? Object.fromEntries(wonValueMap.entries()) : null,
            proposalTotalValueByCurrency: canViewValues
              ? Object.fromEntries(proposalValueMap.entries())
              : null,
          };
        })()
      : Promise.resolve(null);

    // --- Projects ---
    const projectsPromise = canReadProjects
      ? (async () => {
          const [projRows, taskRows, milestoneRows, timeRows] = await Promise.all([
            db
              .select({
                id: projects.id,
                status: projects.status,
                targetDate: projects.targetDate,
              })
              .from(projects),
            db
              .select({
                status: projectTasks.status,
                dueDate: projectTasks.dueDate,
              })
              .from(projectTasks),
            db
              .select({
                status: projectMilestones.status,
              })
              .from(projectMilestones),
            db
              .select({
                workDate: timeEntries.workDate,
                durationMinutes: timeEntries.durationMinutes,
                isBillable: timeEntries.isBillable,
              })
              .from(timeEntries),
          ]);

          const byStatus: Record<string, number> = {};
          let activeProjects = 0;
          let completedProjects = 0;
          let onHoldProjects = 0;
          let overdueProjects = 0;

          for (const p of projRows) {
            byStatus[p.status] = (byStatus[p.status] ?? 0) + 1;
            if (p.status === "Active") activeProjects += 1;
            if (p.status === "Completed") completedProjects += 1;
            if (p.status === "On Hold") onHoldProjects += 1;
            const target = parseStrictIsoDate(p.targetDate);
            if (
              target &&
              target < todayIso &&
              !["Completed", "Cancelled", "Archived"].includes(p.status)
            ) {
              overdueProjects += 1;
            }
          }

          let completedTasks = 0;
          let overdueTasks = 0;
          for (const t of taskRows) {
            if (t.status === "Done") completedTasks += 1;
            const due = parseStrictIsoDate(t.dueDate);
            if (due && due < todayIso && t.status !== "Done") overdueTasks += 1;
          }

          let totalMinutes = 0;
          let billableMinutes = 0;
          let periodMinutes = 0;
          let periodBillableMinutes = 0;
          for (const r of timeRows) {
            totalMinutes += r.durationMinutes;
            if (r.isBillable) billableMinutes += r.durationMinutes;
            const wd = parseStrictIsoDate(r.workDate);
            if (wd && wd >= sinceIsoDate) {
              periodMinutes += r.durationMinutes;
              if (r.isBillable) periodBillableMinutes += r.durationMinutes;
            }
          }

          return {
            totalProjects: projRows.length,
            activeProjects,
            completedProjects,
            onHoldProjects,
            overdueProjects,
            byStatus,
            totalTasks: taskRows.length,
            completedTasks,
            overdueTasks,
            totalMilestones: milestoneRows.length,
            completedMilestones: milestoneRows.filter((m) => m.status === "Completed").length,
            totalHours: Number((totalMinutes / 60).toFixed(2)),
            billableHours: Number((billableMinutes / 60).toFixed(2)),
            periodHours: Number((periodMinutes / 60).toFixed(2)),
            periodBillableHours: Number((periodBillableMinutes / 60).toFixed(2)),
          };
        })()
      : Promise.resolve(null);

    // --- Finance (strictly scoped by currency) ---
    const financePromise = canReadFinance
      ? (async () => {
          const [invRows, payRows, expRows] = await Promise.all([
            db
              .select({
                status: invoices.status,
                totalCents: invoices.totalCents,
                paidCents: invoices.paidCents,
                dueDate: invoices.dueDate,
              })
              .from(invoices)
              .where(eq(invoices.currency, currency)),
            db
              .select({
                amountCents: payments.amountCents,
                receivedAt: payments.receivedAt,
              })
              .from(payments)
              .where(eq(payments.currency, currency)),
            db
              .select({
                status: expenses.status,
                amountCents: expenses.amountCents,
                incurredDate: expenses.incurredDate,
              })
              .from(expenses)
              .where(eq(expenses.currency, currency)),
          ]);

          const invoicesByStatus: Record<string, number> = {};
          let activeCount = 0;
          let invoicedCents = 0;
          let collectedCents = 0;
          let overdueInvoicesCount = 0;
          let overdueCents = 0;

          for (const inv of invRows) {
            invoicesByStatus[inv.status] = (invoicesByStatus[inv.status] ?? 0) + 1;
            if (inv.status === "Void" || inv.status === "Archived") continue;
            activeCount += 1;
            invoicedCents += inv.totalCents;
            collectedCents += inv.paidCents;
            const due = parseStrictIsoDate(inv.dueDate);
            const balance = Math.max(0, inv.totalCents - inv.paidCents);
            if (due && due < todayIso && balance > 0) {
              overdueInvoicesCount += 1;
              overdueCents += balance;
            }
          }

          const outstandingCents = Math.max(0, invoicedCents - collectedCents);
          const paymentsCollectedCents = payRows.reduce((s, p) => s + p.amountCents, 0);
          const periodPaymentsCents = payRows
            .filter((p) => p.receivedAt >= sinceDate)
            .reduce((s, p) => s + p.amountCents, 0);
          const expensesCents = expRows.reduce((s, e) => s + e.amountCents, 0);
          const approvedExpensesCents = expRows
            .filter((e) => e.status === "Approved")
            .reduce((s, e) => s + e.amountCents, 0);

          return {
            currency,
            invoiceCount: activeCount,
            invoicedCents,
            collectedCents,
            outstandingCents,
            overdueInvoicesCount,
            overdueCents,
            paymentsCount: payRows.length,
            paymentsCollectedCents,
            periodPaymentsCents,
            expensesCount: expRows.length,
            expensesCents,
            approvedExpensesCents,
            netCashflowCents: collectedCents - approvedExpensesCents,
            invoicesByStatus,
          };
        })()
      : Promise.resolve(null);

    // --- Support ---
    const supportPromise = canReadSupport
      ? (async () => {
          const rows = await db
            .select({
              status: supportTickets.status,
              priority: supportTickets.priority,
              createdAt: supportTickets.createdAt,
            })
            .from(supportTickets);

          const byStatus: Record<string, number> = {};
          const byPriority: Record<string, number> = {};
          let openTickets = 0;
          let inProgressTickets = 0;
          let waitingTickets = 0;
          let resolvedTickets = 0;
          let closedTickets = 0;
          let highPriorityOpen = 0;
          let createdInPeriod = 0;

          for (const t of rows) {
            byStatus[t.status] = (byStatus[t.status] ?? 0) + 1;
            byPriority[t.priority] = (byPriority[t.priority] ?? 0) + 1;
            if (t.status === "Open" || t.status === "Assigned") openTickets += 1;
            if (t.status === "In Progress") inProgressTickets += 1;
            if (t.status === "Waiting for Customer") waitingTickets += 1;
            if (t.status === "Resolved") resolvedTickets += 1;
            if (t.status === "Closed") closedTickets += 1;
            if (
              (t.priority === "High" || t.priority === "Urgent" || t.priority === "Critical") &&
              t.status !== "Resolved" &&
              t.status !== "Closed"
            ) {
              highPriorityOpen += 1;
            }
            if (t.createdAt >= sinceDate) createdInPeriod += 1;
          }

          return {
            totalTickets: rows.length,
            openTickets,
            inProgressTickets,
            waitingTickets,
            resolvedTickets,
            closedTickets,
            highPriorityOpen,
            createdInPeriod,
            byStatus,
            byPriority,
          };
        })()
      : Promise.resolve(null);

    // --- HR ---
    const hrPromise = canReadHr
      ? (async () => {
          const [persRows, leaveRows, attRows, workloads] = await Promise.all([
            db.select({ status: personnel.status }).from(personnel).orderBy(asc(personnel.status)),
            db.select({ status: leaveRequests.status }).from(leaveRequests),
            db
              .select({
                workDate: attendanceRecords.workDate,
                minutesWorked: attendanceRecords.minutesWorked,
              })
              .from(attendanceRecords),
            import("../db/repositories/hr.repository").then(({ getEmployeeWorkloads }) =>
              getEmployeeWorkloads(db),
            ),
          ]);

          let activePersonnel = 0;
          let onboardingPersonnel = 0;
          for (const p of persRows) {
            if (p.status === "Active") activePersonnel += 1;
            else if (p.status === "Onboarding") onboardingPersonnel += 1;
          }

          let pendingLeaveRequests = 0;
          let approvedLeaveRequests = 0;
          for (const lr of leaveRows) {
            if (lr.status === "Pending") pendingLeaveRequests += 1;
            else if (lr.status === "Approved") approvedLeaveRequests += 1;
          }

          let attendanceRecordsInPeriod = 0;
          let attendanceMinutesInPeriod = 0;
          for (const a of attRows) {
            const wd = parseStrictIsoDate(a.workDate);
            if (wd && wd >= sinceIsoDate) {
              attendanceRecordsInPeriod += 1;
              attendanceMinutesInPeriod += a.minutesWorked;
            }
          }

          return {
            totalPersonnel: persRows.length,
            activePersonnel,
            onboardingPersonnel,
            pendingLeaveRequests,
            approvedLeaveRequests,
            attendanceRecordsInPeriod,
            attendanceMinutesInPeriod,
            activeProjectAssignments: workloads.reduce(
              (sum, workload) => sum + workload.activeProjectCount,
              0,
            ),
            openAssignedTasks: workloads.reduce((sum, workload) => sum + workload.openTaskCount, 0),
            approvedWorkloadMinutes: workloads.reduce(
              (sum, workload) => sum + workload.approvedMinutes,
              0,
            ),
          };
        })()
      : Promise.resolve(null);

    const projectMarginsPromise =
      canReadProjects && canReadFinance
        ? (async () => {
            const [projRows, invRows, expRows] = await Promise.all([
              db
                .select({
                  id: projects.id,
                  referenceCode: projects.referenceCode,
                  name: projects.name,
                  currency: projects.currency,
                  budgetCents: projects.budgetCents,
                })
                .from(projects),
              db
                .select({
                  projectId: invoices.projectId,
                  currency: invoices.currency,
                  status: invoices.status,
                  totalCents: invoices.totalCents,
                  paidCents: invoices.paidCents,
                })
                .from(invoices)
                .where(
                  and(
                    isNotNull(invoices.projectId),
                    ne(invoices.status, "Void"),
                    ne(invoices.status, "Archived"),
                  ),
                ),
              db
                .select({
                  projectId: expenses.projectId,
                  currency: expenses.currency,
                  amountCents: expenses.amountCents,
                })
                .from(expenses)
                .where(and(isNotNull(expenses.projectId), eq(expenses.status, "Approved"))),
            ]);

            const invByProject = new Map<
              string,
              { invoicedCents: number; collectedCents: number }
            >();
            for (const inv of invRows) {
              if (!inv.projectId) continue;
              const key = `${inv.projectId}::${inv.currency.toUpperCase()}`;
              const acc = invByProject.get(key) ?? { invoicedCents: 0, collectedCents: 0 };
              acc.invoicedCents += Number(inv.totalCents ?? 0);
              acc.collectedCents += Number(inv.paidCents ?? 0);
              invByProject.set(key, acc);
            }

            const expByProject = new Map<string, number>();
            for (const exp of expRows) {
              if (!exp.projectId) continue;
              const key = `${exp.projectId}::${exp.currency.toUpperCase()}`;
              expByProject.set(key, (expByProject.get(key) ?? 0) + Number(exp.amountCents ?? 0));
            }

            return projRows
              .map((p) => {
                const projCurrency = (p.currency || "USD").toUpperCase();
                const key = `${p.id}::${projCurrency}`;
                const invStats = invByProject.get(key) ?? { invoicedCents: 0, collectedCents: 0 };
                const approvedExpensesCents = expByProject.get(key) ?? 0;
                const marginCents = invStats.collectedCents - approvedExpensesCents;
                return {
                  projectId: p.id,
                  referenceCode: p.referenceCode,
                  projectName: p.name,
                  currency: projCurrency,
                  budgetCents: Number(p.budgetCents ?? 0),
                  invoicedCents: invStats.invoicedCents,
                  collectedCents: invStats.collectedCents,
                  approvedExpensesCents,
                  marginCents,
                };
              })
              .sort(
                (a, b) =>
                  b.marginCents - a.marginCents || a.referenceCode.localeCompare(b.referenceCode),
              );
          })()
        : Promise.resolve(null);

    const [crm, projectsData, finance, support, hr, projectMargins] = await Promise.all([
      crmPromise,
      projectsPromise,
      financePromise,
      supportPromise,
      hrPromise,
      projectMarginsPromise,
    ]);

    return {
      ok: true,
      days,
      currency,
      generatedAt: new Date().toISOString(),
      permissions: {
        crm: canReadCrm,
        crmValues: canViewValues,
        projects: canReadProjects,
        finance: canReadFinance,
        support: canReadSupport,
        hr: canReadHr,
      },
      crm,
      projects: projectsData,
      finance,
      support,
      hr,
      projectMargins,
    };
  });

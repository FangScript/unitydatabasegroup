import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import {
  DELIVERABLE_STATUSES,
  MILESTONE_STATUSES,
  PROJECT_HEALTH_VALUES,
  PROJECT_STATUSES,
  TASK_STATUSES,
} from "../db/repositories/projects.repository";
import { hasPermission, type Permission } from "./rbac";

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

async function requireProjectsSession(permission: Permission) {
  const token = getSessionCookieToken();
  if (!token) throw new Error("Unauthorized");
  if (!process.env["DATABASE_URL"]?.trim()) {
    throw new Error("PostgreSQL DATABASE_URL is required");
  }
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(token);
  if (!session) throw new Error("Unauthorized");
  if (!hasPermission(session.role, permission)) {
    throw new Error(`Forbidden: requires ${permission}`);
  }
  return session;
}

async function writeProjectAuditLog(
  actorUserId: string,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, unknown> = {},
) {
  const [{ getDb }, { auditLogs }] = await Promise.all([
    import("../db/client.server"),
    import("../db/schema"),
  ]);
  await getDb().insert(auditLogs).values({
    actorUserId,
    action,
    entityType,
    entityId,
    metadata,
  });
}

const ProjectsWorkspaceFilterSchema = z.object({
  status: z.string().trim().max(32).optional(),
  projectId: z.string().trim().max(128).optional(),
});

const isoDateOptionalSchema = z
  .string()
  .trim()
  .max(32)
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Date must use YYYY-MM-DD format")
  .optional();

const isoDateRequiredSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format");

export const getProjectsWorkspaceFn = createServerFn({ method: "GET" })
  .validator((data?: z.input<typeof ProjectsWorkspaceFilterSchema>) =>
    ProjectsWorkspaceFilterSchema.parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("projects:read");
    const {
      getProjectOverviewMetrics,
      listAllDeliverables,
      listAllMilestones,
      listAllProjectTasks,
      listProjectLookups,
      listProjects,
      listTimeEntries,
    } = await import("../db/repositories/projects.repository");

    const projectFilter: { status?: string } = {};
    if (data.status && data.status !== "All") projectFilter.status = data.status;

    const scopedFilter: { projectId?: string } = {};
    if (data.projectId) scopedFilter.projectId = data.projectId;

    const [metrics, projects, tasks, milestones, timeEntries, deliverables, lookups] =
      await Promise.all([
        getProjectOverviewMetrics(),
        listProjects(projectFilter),
        listAllProjectTasks(scopedFilter),
        listAllMilestones(scopedFilter),
        listTimeEntries(scopedFilter),
        listAllDeliverables(scopedFilter),
        listProjectLookups(),
      ]);

    return {
      ok: true,
      permissions: {
        canRead: true,
        canWrite: hasPermission(session.role, "projects:write"),
        canManage: hasPermission(session.role, "projects:manage"),
        canLogTime: hasPermission(session.role, "time:write"),
        canApproveTime: hasPermission(session.role, "time:approve"),
      },
      metrics,
      projects,
      tasks,
      milestones,
      timeEntries,
      deliverables,
      lookups,
    };
  });

export const getProjectDetailFn = createServerFn({ method: "GET" })
  .validator((data: { projectId: string }) =>
    z.object({ projectId: z.string().trim().min(1).max(128) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireProjectsSession("projects:read");
    const { getProjectDetail } = await import("../db/repositories/projects.repository");
    const detail = await getProjectDetail(data.projectId);
    if (!detail) throw new Error("Project not found");
    return { ok: true, detail };
  });

const CreateProjectSchema = z.object({
  name: z.string().trim().min(1, "Project name is required").max(240),
  clientId: z.string().trim().max(128).nullable().optional(),
  organizationId: z.string().trim().max(128).nullable().optional(),
  proposalId: z.string().trim().max(128).nullable().optional(),
  contractId: z.string().trim().max(128).nullable().optional(),
  managerUserId: z.string().trim().max(128).nullable().optional(),
  serviceDivision: z.string().trim().max(64).optional(),
  priority: z.enum(["Low", "Medium", "High", "Urgent"]).optional(),
  description: z.string().max(4000).optional(),
  scope: z.string().max(8000).optional(),
  currency: z.string().trim().min(3).max(8).optional(),
  budgetCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  startDate: isoDateOptionalSchema,
  targetDate: isoDateOptionalSchema,
});

export const createProjectFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof CreateProjectSchema>) => CreateProjectSchema.parse(data))
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("projects:write");
    const { createProject } = await import("../db/repositories/projects.repository");

    const input: Parameters<typeof createProject>[0] = {
      name: data.name,
    };
    if (data.clientId !== undefined) input.clientId = data.clientId || null;
    if (data.organizationId !== undefined) input.organizationId = data.organizationId || null;
    if (data.proposalId !== undefined) input.proposalId = data.proposalId || null;
    if (data.contractId !== undefined) input.contractId = data.contractId || null;
    if (data.managerUserId !== undefined) input.managerUserId = data.managerUserId || null;
    if (data.serviceDivision !== undefined) input.serviceDivision = data.serviceDivision;
    if (data.priority !== undefined) input.priority = data.priority;
    if (data.description !== undefined) input.description = data.description;
    if (data.scope !== undefined) input.scope = data.scope;
    if (data.currency !== undefined) input.currency = data.currency.toUpperCase();
    if (data.budgetCents !== undefined) input.budgetCents = data.budgetCents;
    if (data.startDate !== undefined) input.startDate = data.startDate;
    if (data.targetDate !== undefined) input.targetDate = data.targetDate;

    const project = await createProject(input);
    await writeProjectAuditLog(session.userId, "project.created", "project", project.id, {
      referenceCode: project.referenceCode,
      name: project.name,
      clientId: project.clientId,
    });
    return { ok: true, project };
  });

const UpdateProjectStatusSchema = z.object({
  id: z.string().trim().min(1).max(128),
  expectedVersion: z.number().int().min(1),
  nextStatus: z.enum(PROJECT_STATUSES),
});

export const updateProjectStatusFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof UpdateProjectStatusSchema>) =>
    UpdateProjectStatusSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("projects:manage");
    const { updateProjectStatus } = await import("../db/repositories/projects.repository");
    const project = await updateProjectStatus(data.id, data.expectedVersion, data.nextStatus);
    await writeProjectAuditLog(session.userId, "project.status_updated", "project", project.id, {
      status: project.status,
      version: project.version,
    });
    return { ok: true, project };
  });

const UpdateProjectDetailsSchema = z.object({
  id: z.string().trim().min(1).max(128),
  expectedVersion: z.number().int().min(1),
  name: z.string().trim().min(1).max(240).optional(),
  health: z.enum(PROJECT_HEALTH_VALUES).optional(),
  priority: z.enum(["Low", "Medium", "High", "Urgent"]).optional(),
  serviceDivision: z.string().trim().max(64).optional(),
  startDate: isoDateOptionalSchema,
  targetDate: isoDateOptionalSchema,
  budgetCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  managerUserId: z.string().trim().max(128).nullable().optional(),
  description: z.string().max(4000).optional(),
  scope: z.string().max(8000).optional(),
});

export const updateProjectDetailsFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof UpdateProjectDetailsSchema>) =>
    UpdateProjectDetailsSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("projects:manage");
    const { updateProjectDetails } = await import("../db/repositories/projects.repository");
    const patch: Parameters<typeof updateProjectDetails>[2] = {};
    if (data.name !== undefined) patch.name = data.name;
    if (data.health !== undefined) patch.health = data.health;
    if (data.priority !== undefined) patch.priority = data.priority;
    if (data.serviceDivision !== undefined) patch.serviceDivision = data.serviceDivision;
    if (data.startDate !== undefined) patch.startDate = data.startDate;
    if (data.targetDate !== undefined) patch.targetDate = data.targetDate;
    if (data.budgetCents !== undefined) patch.budgetCents = data.budgetCents;
    if (data.managerUserId !== undefined) patch.managerUserId = data.managerUserId || null;
    if (data.description !== undefined) patch.description = data.description;
    if (data.scope !== undefined) patch.scope = data.scope;

    const project = await updateProjectDetails(data.id, data.expectedVersion, patch);
    await writeProjectAuditLog(session.userId, "project.details_updated", "project", project.id, {
      health: project.health,
      targetDate: project.targetDate,
      budgetCents: project.budgetCents,
      managerUserId: project.managerUserId,
      version: project.version,
    });
    return { ok: true, project };
  });

const RemoveProjectMemberSchema = z.object({
  projectId: z.string().trim().min(1).max(128),
  memberId: z.string().trim().min(1).max(128),
});

export const removeProjectMemberFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof RemoveProjectMemberSchema>) =>
    RemoveProjectMemberSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("projects:manage");
    const { removeProjectMember } = await import("../db/repositories/projects.repository");
    const removed = await removeProjectMember(data.projectId, data.memberId);
    await writeProjectAuditLog(
      session.userId,
      "project.member_removed",
      "project",
      data.projectId,
      {
        memberId: removed.id,
        adminUserId: removed.adminUserId,
        personnelId: removed.personnelId,
      },
    );
    return { ok: true, removed };
  });

const CreateProjectFromSourceSchema = z.object({
  sourceType: z.enum(["proposal", "contract"]),
  sourceId: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(240).optional(),
  startDate: isoDateOptionalSchema,
  targetDate: isoDateOptionalSchema,
});

export const createProjectFromSourceFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof CreateProjectFromSourceSchema>) =>
    CreateProjectFromSourceSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("projects:write");
    const requiredSourcePerm: Permission =
      data.sourceType === "proposal" ? "proposals:read" : "contracts:read";
    if (!hasPermission(session.role, requiredSourcePerm)) {
      throw new Error(`Forbidden: requires ${requiredSourcePerm}`);
    }

    const { createProjectFromSource } = await import("../db/repositories/projects.repository");
    const input: Parameters<typeof createProjectFromSource>[0] = {
      sourceType: data.sourceType,
      sourceId: data.sourceId,
    };
    if (data.name !== undefined) input.name = data.name;
    if (data.startDate !== undefined) input.startDate = data.startDate;
    if (data.targetDate !== undefined) input.targetDate = data.targetDate;

    const result = await createProjectFromSource(input);
    if (!result.alreadyCreated)
      await writeProjectAuditLog(
        session.userId,
        "project.created_from_source",
        "project",
        result.project.id,
        {
          referenceCode: result.project.referenceCode,
          sourceType: data.sourceType,
          sourceId: data.sourceId,
          createdMilestonesCount: result.createdMilestonesCount,
        },
      );
    return {
      ok: true as const,
      project: result.project,
      createdMilestonesCount: result.createdMilestonesCount,
      alreadyCreated: result.alreadyCreated,
    };
  });

const AddProjectMemberSchema = z
  .object({
    projectId: z.string().trim().min(1).max(128),
    adminUserId: z.string().trim().max(128).nullable().optional(),
    personnelId: z.string().trim().max(128).nullable().optional(),
    memberRole: z.string().trim().min(1).max(32).optional(),
    allocationPct: z.number().int().min(0).max(100).optional(),
  })
  .refine((v) => Boolean(v.adminUserId || v.personnelId), {
    message: "Either adminUserId or personnelId is required",
  });

export const addProjectMemberFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof AddProjectMemberSchema>) => AddProjectMemberSchema.parse(data))
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("projects:manage");
    const { addProjectMember } = await import("../db/repositories/projects.repository");
    const input: Parameters<typeof addProjectMember>[0] = {
      projectId: data.projectId,
    };
    if (data.adminUserId !== undefined) input.adminUserId = data.adminUserId || null;
    if (data.personnelId !== undefined) input.personnelId = data.personnelId || null;
    if (data.memberRole !== undefined) input.memberRole = data.memberRole;
    if (data.allocationPct !== undefined) input.allocationPct = data.allocationPct;

    const member = await addProjectMember(input);
    await writeProjectAuditLog(session.userId, "project.member_added", "project", data.projectId, {
      memberId: member.id,
      adminUserId: member.adminUserId,
      personnelId: member.personnelId,
      memberRole: member.memberRole,
    });
    return { ok: true, member };
  });

const CreateMilestoneSchema = z.object({
  projectId: z.string().trim().min(1).max(128),
  title: z.string().trim().min(1, "Milestone title is required").max(240),
  description: z.string().max(4000).optional(),
  dueDate: isoDateOptionalSchema,
});

export const createMilestoneFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof CreateMilestoneSchema>) => CreateMilestoneSchema.parse(data))
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("projects:write");
    const { createMilestone } = await import("../db/repositories/projects.repository");
    const input: Parameters<typeof createMilestone>[0] = {
      projectId: data.projectId,
      title: data.title,
    };
    if (data.description !== undefined) input.description = data.description;
    if (data.dueDate !== undefined) input.dueDate = data.dueDate;

    const milestone = await createMilestone(input);
    await writeProjectAuditLog(
      session.userId,
      "project.milestone_created",
      "project_milestone",
      milestone.id,
      { projectId: milestone.projectId, title: milestone.title },
    );
    return { ok: true, milestone };
  });

const UpdateMilestoneStatusSchema = z.object({
  id: z.string().trim().min(1).max(128),
  nextStatus: z.enum(MILESTONE_STATUSES),
});

export const updateMilestoneStatusFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof UpdateMilestoneStatusSchema>) =>
    UpdateMilestoneStatusSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("projects:write");
    const { updateMilestoneStatus } = await import("../db/repositories/projects.repository");
    const milestone = await updateMilestoneStatus(data.id, data.nextStatus);
    await writeProjectAuditLog(
      session.userId,
      "project.milestone_updated",
      "project_milestone",
      milestone.id,
      { projectId: milestone.projectId, status: milestone.status },
    );
    return { ok: true, milestone };
  });

const CreateProjectTaskSchema = z.object({
  projectId: z.string().trim().min(1).max(128),
  milestoneId: z.string().trim().max(128).nullable().optional(),
  parentTaskId: z.string().trim().max(128).nullable().optional(),
  title: z.string().trim().min(1, "Task title is required").max(240),
  description: z.string().max(4000).optional(),
  priority: z.enum(["Low", "Medium", "High", "Urgent"]).optional(),
  assignedUserId: z.string().trim().max(128).nullable().optional(),
  dueDate: isoDateOptionalSchema,
  estimatedMinutes: z.number().int().min(0).max(100_000).optional(),
});

export const createProjectTaskFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof CreateProjectTaskSchema>) => CreateProjectTaskSchema.parse(data))
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("projects:write");
    const { createProjectTask } = await import("../db/repositories/projects.repository");
    const input: Parameters<typeof createProjectTask>[0] = {
      projectId: data.projectId,
      title: data.title,
    };
    if (data.milestoneId !== undefined) input.milestoneId = data.milestoneId || null;
    if (data.parentTaskId !== undefined) input.parentTaskId = data.parentTaskId || null;
    if (data.description !== undefined) input.description = data.description;
    if (data.priority !== undefined) input.priority = data.priority;
    if (data.assignedUserId !== undefined) input.assignedUserId = data.assignedUserId || null;
    if (data.dueDate !== undefined) input.dueDate = data.dueDate;
    if (data.estimatedMinutes !== undefined) input.estimatedMinutes = data.estimatedMinutes;

    const task = await createProjectTask(input);
    await writeProjectAuditLog(session.userId, "project.task_created", "project_task", task.id, {
      projectId: task.projectId,
      title: task.title,
      milestoneId: task.milestoneId,
    });
    return { ok: true, task };
  });

const UpdateTaskStatusSchema = z.object({
  id: z.string().trim().min(1).max(128),
  expectedVersion: z.number().int().min(1),
  nextStatus: z.enum(TASK_STATUSES),
});

export const updateTaskStatusFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof UpdateTaskStatusSchema>) => UpdateTaskStatusSchema.parse(data))
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("projects:write");
    const { updateTaskStatus } = await import("../db/repositories/projects.repository");
    const task = await updateTaskStatus(data.id, data.expectedVersion, data.nextStatus);
    await writeProjectAuditLog(
      session.userId,
      "project.task_status_updated",
      "project_task",
      task.id,
      {
        projectId: task.projectId,
        status: task.status,
        version: task.version,
      },
    );
    return { ok: true, task };
  });

const UpdateProjectTaskSchema = z.object({
  id: z.string().trim().min(1).max(128),
  expectedVersion: z.number().int().min(1),
  title: z.string().trim().min(1).max(240).optional(),
  description: z.string().max(4000).optional(),
  priority: z.enum(["Low", "Medium", "High", "Urgent"]).optional(),
  assignedUserId: z.string().trim().max(128).nullable().optional(),
  dueDate: isoDateOptionalSchema,
  estimatedMinutes: z.number().int().min(0).max(100_000).optional(),
  milestoneId: z.string().trim().max(128).nullable().optional(),
  parentTaskId: z.string().trim().max(128).nullable().optional(),
  status: z.enum(TASK_STATUSES).optional(),
});

export const updateProjectTaskFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof UpdateProjectTaskSchema>) => UpdateProjectTaskSchema.parse(data))
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("projects:write");
    const { updateProjectTaskDetails } = await import("../db/repositories/projects.repository");
    const patch: Parameters<typeof updateProjectTaskDetails>[2] = {};
    if (data.title !== undefined) patch.title = data.title;
    if (data.description !== undefined) patch.description = data.description;
    if (data.priority !== undefined) patch.priority = data.priority;
    if (data.assignedUserId !== undefined) patch.assignedUserId = data.assignedUserId || null;
    if (data.dueDate !== undefined) patch.dueDate = data.dueDate;
    if (data.estimatedMinutes !== undefined) patch.estimatedMinutes = data.estimatedMinutes;
    if (data.milestoneId !== undefined) patch.milestoneId = data.milestoneId || null;
    if (data.parentTaskId !== undefined) patch.parentTaskId = data.parentTaskId || null;
    if (data.status !== undefined) patch.status = data.status;

    const task = await updateProjectTaskDetails(data.id, data.expectedVersion, patch);
    await writeProjectAuditLog(session.userId, "project.task_updated", "project_task", task.id, {
      projectId: task.projectId,
      version: task.version,
      status: task.status,
    });
    return { ok: true, task };
  });

const LogTimeEntrySchema = z.object({
  projectId: z.string().trim().min(1).max(128),
  taskId: z.string().trim().max(128).nullable().optional(),
  workDate: isoDateRequiredSchema,
  durationMinutes: z.number().int().min(1).max(1440),
  isBillable: z.boolean().optional(),
  description: z.string().max(2000).optional(),
});

export const logTimeEntryFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof LogTimeEntrySchema>) => LogTimeEntrySchema.parse(data))
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("time:write");
    const { logTimeEntry } = await import("../db/repositories/projects.repository");
    const input: Parameters<typeof logTimeEntry>[0] = {
      projectId: data.projectId,
      adminUserId: session.userId,
      workDate: data.workDate,
      durationMinutes: data.durationMinutes,
    };
    if (data.taskId !== undefined) input.taskId = data.taskId || null;
    if (data.isBillable !== undefined) input.isBillable = data.isBillable;
    if (data.description !== undefined) input.description = data.description;

    const timeEntry = await logTimeEntry(input);
    await writeProjectAuditLog(session.userId, "time_entry.logged", "time_entry", timeEntry.id, {
      projectId: timeEntry.projectId,
      taskId: timeEntry.taskId,
      durationMinutes: timeEntry.durationMinutes,
      isBillable: timeEntry.isBillable,
    });
    return { ok: true, timeEntry };
  });

const ApproveTimeEntrySchema = z.object({
  id: z.string().trim().min(1).max(128),
  decision: z.enum(["Approved", "Rejected"]),
});

export const approveTimeEntryFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof ApproveTimeEntrySchema>) => ApproveTimeEntrySchema.parse(data))
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("time:approve");
    const { approveTimeEntry } = await import("../db/repositories/projects.repository");
    const timeEntry = await approveTimeEntry(data.id, data.decision, session.userId);
    await writeProjectAuditLog(session.userId, "time_entry.reviewed", "time_entry", timeEntry.id, {
      decision: data.decision,
      projectId: timeEntry.projectId,
    });
    return { ok: true, timeEntry };
  });

const CreateDeliverableSchema = z.object({
  projectId: z.string().trim().min(1).max(128),
  milestoneId: z.string().trim().max(128).nullable().optional(),
  title: z.string().trim().min(1, "Deliverable title is required").max(240),
  description: z.string().max(4000).optional(),
  versionLabel: z.string().trim().min(1).max(32).optional(),
  clientVisible: z.boolean().optional(),
});

export const createDeliverableFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof CreateDeliverableSchema>) => CreateDeliverableSchema.parse(data))
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("projects:write");
    const { createDeliverable } = await import("../db/repositories/projects.repository");
    const input: Parameters<typeof createDeliverable>[0] = {
      projectId: data.projectId,
      title: data.title,
      submittedBy: session.userId,
    };
    if (data.milestoneId !== undefined) input.milestoneId = data.milestoneId || null;
    if (data.description !== undefined) input.description = data.description;
    if (data.versionLabel !== undefined) input.versionLabel = data.versionLabel;
    if (data.clientVisible !== undefined) input.clientVisible = data.clientVisible;

    const deliverable = await createDeliverable(input);
    await writeProjectAuditLog(
      session.userId,
      "project.deliverable_created",
      "project_deliverable",
      deliverable.id,
      {
        projectId: deliverable.projectId,
        title: deliverable.title,
        clientVisible: deliverable.clientVisible,
      },
    );
    return { ok: true, deliverable };
  });

const UpdateDeliverableSchema = z.object({
  id: z.string().trim().min(1).max(128),
  status: z.enum(DELIVERABLE_STATUSES).optional(),
  clientVisible: z.boolean().optional(),
  feedback: z.string().max(4000).optional(),
});

export const updateDeliverableFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof UpdateDeliverableSchema>) => UpdateDeliverableSchema.parse(data))
  .handler(async ({ data }) => {
    const session = await requireProjectsSession("projects:manage");
    const { updateDeliverable, updateDeliverableWithAudit } =
      await import("../db/repositories/projects.repository");
    const patch: Parameters<typeof updateDeliverable>[1] = {};
    if (data.status !== undefined) {
      patch.status = data.status;
      if (data.status === "Approved") patch.approvedBy = session.userId;
    }
    if (data.clientVisible !== undefined) patch.clientVisible = data.clientVisible;
    if (data.feedback !== undefined) patch.feedback = data.feedback;

    const deliverable = await updateDeliverableWithAudit(data.id, patch, session.userId);
    return { ok: true, deliverable };
  });

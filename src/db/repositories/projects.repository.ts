import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, notInArray, sql } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import { getAllowedProjectTransitions, type ProjectStatus } from "../../lib/project-workflow";
export { PROJECT_STATUSES } from "../../lib/project-workflow";
import {
  adminUsers,
  auditLogs,
  clients,
  contracts,
  expenses,
  invoices,
  jobApplications,
  personnel,
  projectDeliverables,
  projectMembers,
  projectMilestones,
  projectTasks,
  projects,
  proposals,
  timeEntries,
} from "../schema";

export type { ProjectStatus } from "../../lib/project-workflow";

export const PROJECT_HEALTH_VALUES = ["On Track", "At Risk", "Critical"] as const;
export type ProjectHealth = (typeof PROJECT_HEALTH_VALUES)[number];

export const TASK_STATUSES = ["To Do", "In Progress", "Review", "Blocked", "Done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const MILESTONE_STATUSES = ["Pending", "In Progress", "Completed"] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export const DELIVERABLE_STATUSES = [
  "Draft",
  "Submitted",
  "In Review",
  "Approved",
  "Changes Requested",
] as const;
export type DeliverableStatus = (typeof DELIVERABLE_STATUSES)[number];

async function assertMilestoneBelongsToProject(
  milestoneId: string | null | undefined,
  projectId: string,
  db: UnityDb,
): Promise<void> {
  if (!milestoneId) return;
  const [ms] = await db
    .select({ id: projectMilestones.id, projectId: projectMilestones.projectId })
    .from(projectMilestones)
    .where(eq(projectMilestones.id, milestoneId))
    .limit(1);
  if (!ms || ms.projectId !== projectId) {
    throw new Error("Milestone does not belong to the specified project");
  }
}

async function assertTaskBelongsToProject(
  taskId: string | null | undefined,
  projectId: string,
  db: UnityDb,
  label = "Task",
): Promise<void> {
  if (!taskId) return;
  const [t] = await db
    .select({ id: projectTasks.id, projectId: projectTasks.projectId })
    .from(projectTasks)
    .where(eq(projectTasks.id, taskId))
    .limit(1);
  if (!t || t.projectId !== projectId) {
    throw new Error(`${label} does not belong to the specified project`);
  }
}

async function nextProjectRef(db: UnityDb): Promise<string> {
  const res = await db.execute(sql`SELECT nextval('project_ref_seq')::bigint AS n`);
  const row = res.rows[0] as { n?: string | number } | undefined;
  return `PRJ-${row?.n ?? Date.now()}`;
}

export async function listProjects(
  filters?: { status?: string; clientId?: string },
  db: UnityDb = getDb(),
) {
  const conds = [];
  if (filters?.status && filters.status !== "All") {
    conds.push(eq(projects.status, filters.status));
  }
  if (filters?.clientId) {
    conds.push(eq(projects.clientId, filters.clientId));
  }
  return conds.length > 0
    ? db
        .select()
        .from(projects)
        .where(and(...conds))
        .orderBy(desc(projects.updatedAt))
    : db.select().from(projects).orderBy(desc(projects.updatedAt));
}

export async function getProjectOverviewMetrics(db: UnityDb = getDb()) {
  const [allProjects, allTasks, allTime] = await Promise.all([
    db.select().from(projects),
    db.select({ status: projectTasks.status, dueDate: projectTasks.dueDate }).from(projectTasks),
    db
      .select({
        durationMinutes: timeEntries.durationMinutes,
        isBillable: timeEntries.isBillable,
      })
      .from(timeEntries),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const totalProjects = allProjects.length;
  const activeProjects = allProjects.filter((p) => p.status === "Active").length;
  const completedProjects = allProjects.filter((p) => p.status === "Completed").length;
  const overdueProjects = allProjects.filter(
    (p) =>
      p.targetDate &&
      p.targetDate < today &&
      !["Completed", "Cancelled", "Archived"].includes(p.status),
  ).length;
  const overdueTasks = allTasks.filter(
    (t) => t.dueDate && t.dueDate < today && t.status !== "Done",
  ).length;
  const totalMinutes = allTime.reduce((acc, r) => acc + r.durationMinutes, 0);
  const billableMinutes = allTime
    .filter((r) => r.isBillable)
    .reduce((acc, r) => acc + r.durationMinutes, 0);

  return {
    totalProjects,
    activeProjects,
    completedProjects,
    overdueProjects,
    overdueTasks,
    totalHours: Number((totalMinutes / 60).toFixed(2)),
    billableHours: Number((billableMinutes / 60).toFixed(2)),
  };
}

export async function createProject(
  input: {
    name: string;
    clientId?: string | null;
    organizationId?: string | null;
    proposalId?: string | null;
    contractId?: string | null;
    managerUserId?: string | null;
    serviceDivision?: string;
    priority?: string;
    description?: string;
    scope?: string;
    currency?: string;
    budgetCents?: number;
    startDate?: string;
    targetDate?: string;
  },
  db: UnityDb = getDb(),
) {
  const id = `prj-${randomUUID().slice(0, 12)}`;
  const referenceCode = await nextProjectRef(db);
  const [created] = await db
    .insert(projects)
    .values({
      id,
      referenceCode,
      name: input.name.trim(),
      clientId: input.clientId ?? null,
      organizationId: input.organizationId ?? null,
      proposalId: input.proposalId ?? null,
      contractId: input.contractId ?? null,
      managerUserId: input.managerUserId ?? null,
      serviceDivision: input.serviceDivision ?? "",
      priority: input.priority ?? "Medium",
      description: input.description ?? "",
      scope: input.scope ?? "",
      currency: input.currency ?? "USD",
      budgetCents: Math.max(0, Math.trunc(input.budgetCents ?? 0)),
      startDate: input.startDate ?? "",
      targetDate: input.targetDate ?? "",
    })
    .returning();
  if (!created) throw new Error("Failed to create project");
  return created;
}

export async function updateProjectStatus(
  id: string,
  expectedVersion: number,
  nextStatus: ProjectStatus,
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(projects).where(eq(projects.id, id)).for("update");
    if (!current || current.version !== expectedVersion)
      throw new Error("Project version conflict or project not found");
    if (!getAllowedProjectTransitions(current.status).includes(nextStatus))
      throw new Error(`Invalid project status transition from ${current.status} to ${nextStatus}`);

    if (nextStatus === "Completed") {
      const pendingTasks = await tx
        .select({ id: projectTasks.id })
        .from(projectTasks)
        .where(and(eq(projectTasks.projectId, id), sql`${projectTasks.status} <> 'Done'`))
        .limit(1);
      const pendingMilestones = await tx
        .select({ id: projectMilestones.id })
        .from(projectMilestones)
        .where(
          and(eq(projectMilestones.projectId, id), sql`${projectMilestones.status} <> 'Completed'`),
        )
        .limit(1);
      const pendingDeliverables = await tx
        .select({ id: projectDeliverables.id })
        .from(projectDeliverables)
        .where(
          and(
            eq(projectDeliverables.projectId, id),
            sql`${projectDeliverables.status} <> 'Approved'`,
          ),
        )
        .limit(1);
      if (pendingTasks.length || pendingMilestones.length || pendingDeliverables.length)
        throw new Error(
          "Complete all tasks, milestones, and deliverables before project completion",
        );
    }

    const now = new Date();
    const [updated] = await tx
      .update(projects)
      .set({
        status: nextStatus,
        completedAt: nextStatus === "Completed" ? now : current.completedAt,
        archivedAt: nextStatus === "Archived" ? now : current.archivedAt,
        version: sql`${projects.version} + 1`,
        updatedAt: now,
      })
      .where(and(eq(projects.id, id), eq(projects.version, expectedVersion)))
      .returning();
    if (!updated) throw new Error("Project version conflict or project not found");
    return updated;
  });
}

export async function updateProjectDetails(
  id: string,
  expectedVersion: number,
  patch: {
    name?: string;
    health?: ProjectHealth;
    priority?: string;
    serviceDivision?: string;
    startDate?: string;
    targetDate?: string;
    budgetCents?: number;
    managerUserId?: string | null;
    description?: string;
    scope?: string;
  },
  db: UnityDb = getDb(),
) {
  const setPatch: Partial<typeof projects.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.name !== undefined) {
    const trimmed = patch.name.trim();
    if (!trimmed) throw new Error("Project name cannot be empty");
    setPatch.name = trimmed;
  }
  if (patch.health !== undefined) setPatch.health = patch.health;
  if (patch.priority !== undefined) setPatch.priority = patch.priority;
  if (patch.serviceDivision !== undefined) setPatch.serviceDivision = patch.serviceDivision;
  if (patch.startDate !== undefined) setPatch.startDate = patch.startDate;
  if (patch.targetDate !== undefined) setPatch.targetDate = patch.targetDate;
  if (patch.budgetCents !== undefined) {
    setPatch.budgetCents = Math.max(0, Math.trunc(patch.budgetCents));
  }
  if (patch.managerUserId !== undefined) setPatch.managerUserId = patch.managerUserId;
  if (patch.description !== undefined) setPatch.description = patch.description;
  if (patch.scope !== undefined) setPatch.scope = patch.scope;

  const [updated] = await db
    .update(projects)
    .set({
      ...setPatch,
      version: sql`${projects.version} + 1`,
    })
    .where(and(eq(projects.id, id), eq(projects.version, expectedVersion)))
    .returning();
  if (!updated) {
    throw new Error("Project version conflict or project not found");
  }
  return updated;
}

export async function removeProjectMember(
  projectId: string,
  memberId: string,
  db: UnityDb = getDb(),
) {
  const [deleted] = await db
    .delete(projectMembers)
    .where(and(eq(projectMembers.id, memberId), eq(projectMembers.projectId, projectId)))
    .returning();
  if (!deleted) {
    throw new Error("Project member not found");
  }
  return deleted;
}

export async function createProjectFromSource(
  input: {
    sourceType: "proposal" | "contract";
    sourceId: string;
    name?: string;
    startDate?: string;
    targetDate?: string;
  },
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    if (input.sourceType === "proposal") {
      const [proposal] = await tx
        .select()
        .from(proposals)
        .where(eq(proposals.id, input.sourceId))
        .limit(1)
        .for("update");
      if (!proposal) throw new Error("Proposal not found");
      if (proposal.status !== "Accepted") {
        throw new Error("Only Accepted proposals can be converted into a project");
      }
      const [existing] = await tx
        .select()
        .from(projects)
        .where(eq(projects.proposalId, proposal.id))
        .limit(1);
      if (existing) return { project: existing, createdMilestonesCount: 0, alreadyCreated: true };

      const id = `prj-${randomUUID().slice(0, 12)}`;
      const referenceCode = await nextProjectRef(tx);
      const [created] = await tx
        .insert(projects)
        .values({
          id,
          referenceCode,
          name: input.name?.trim() || proposal.title,
          clientId: proposal.clientId ?? null,
          organizationId: proposal.organizationId ?? null,
          proposalId: proposal.id,
          contractId: null,
          managerUserId: proposal.ownerUserId ?? null,
          serviceDivision: "",
          priority: "Medium",
          description: proposal.scopeSummary || proposal.notes || "",
          scope: proposal.scopeSummary || "",
          currency: proposal.currency || "USD",
          budgetCents: Math.max(0, Math.trunc(Number(proposal.totalCents ?? 0))),
          startDate: input.startDate ?? new Date().toISOString().slice(0, 10),
          targetDate: input.targetDate ?? "",
        })
        .returning();
      if (!created) throw new Error("Failed to create project from proposal");

      let createdMilestonesCount = 0;
      const rawMilestones = Array.isArray(proposal.milestonesJson) ? proposal.milestonesJson : [];
      const validMilestones = rawMilestones.filter(
        (m) => m && typeof m.title === "string" && m.title.trim().length > 0,
      );
      if (validMilestones.length > 0) {
        await tx.insert(projectMilestones).values(
          validMilestones.map((m, idx) => ({
            id: `ms-${randomUUID().slice(0, 12)}`,
            projectId: created.id,
            title: String(m.title).trim(),
            description: typeof m.description === "string" ? m.description : "",
            dueDate: typeof m.targetDate === "string" ? m.targetDate : "",
            sortOrder: idx,
          })),
        );
        createdMilestonesCount = validMilestones.length;
      }

      return { project: created, createdMilestonesCount, alreadyCreated: false };
    }

    const [contract] = await tx
      .select()
      .from(contracts)
      .where(eq(contracts.id, input.sourceId))
      .limit(1)
      .for("update");
    if (!contract) throw new Error("Contract not found");
    if (contract.status !== "Approved" && contract.status !== "Signed") {
      throw new Error("Only Approved or Signed contracts can be converted into a project");
    }
    const [existing] = await tx
      .select()
      .from(projects)
      .where(eq(projects.contractId, contract.id))
      .limit(1);
    if (existing) return { project: existing, createdMilestonesCount: 0, alreadyCreated: true };

    let organizationId: string | null = null;
    if (contract.clientId) {
      const [cli] = await tx
        .select({ organizationId: clients.organizationId })
        .from(clients)
        .where(eq(clients.id, contract.clientId))
        .limit(1);
      organizationId = cli?.organizationId ?? null;
    }

    const id = `prj-${randomUUID().slice(0, 12)}`;
    const referenceCode = await nextProjectRef(tx);
    const budgetCents =
      contract.contractAmountUsd != null
        ? Math.max(0, Math.round(contract.contractAmountUsd * 100))
        : 0;

    const [created] = await tx
      .insert(projects)
      .values({
        id,
        referenceCode,
        name: input.name?.trim() || contract.title,
        clientId: contract.clientId ?? null,
        organizationId,
        proposalId: null,
        contractId: contract.id,
        managerUserId: contract.createdBy ?? null,
        serviceDivision: contract.category || "",
        priority: "Medium",
        description: contract.paymentTerms ? `Payment terms: ${contract.paymentTerms}` : "",
        scope: "",
        currency: contract.currency || "USD",
        budgetCents,
        startDate: input.startDate ?? (contract.startDate || new Date().toISOString().slice(0, 10)),
        targetDate: input.targetDate ?? "",
      })
      .returning();
    if (!created) throw new Error("Failed to create project from contract");

    return { project: created, createdMilestonesCount: 0, alreadyCreated: false };
  });
}

export async function addProjectMember(
  input: {
    projectId: string;
    adminUserId?: string | null;
    personnelId?: string | null;
    memberRole?: string;
    allocationPct?: number;
  },
  db: UnityDb = getDb(),
) {
  const [row] = await db
    .insert(projectMembers)
    .values({
      projectId: input.projectId,
      adminUserId: input.adminUserId ?? null,
      personnelId: input.personnelId ?? null,
      memberRole: input.memberRole ?? "Contributor",
      allocationPct: Math.min(100, Math.max(0, Math.trunc(input.allocationPct ?? 100))),
    })
    .returning();
  if (!row) throw new Error("Failed to add project member");
  return row;
}

export async function createMilestone(
  input: { projectId: string; title: string; description?: string; dueDate?: string },
  db: UnityDb = getDb(),
) {
  const [row] = await db
    .insert(projectMilestones)
    .values({
      id: `ms-${randomUUID().slice(0, 12)}`,
      projectId: input.projectId,
      title: input.title.trim(),
      description: input.description ?? "",
      dueDate: input.dueDate ?? "",
    })
    .returning();
  if (!row) throw new Error("Failed to create milestone");
  return row;
}

export async function createProjectTask(
  input: {
    projectId: string;
    milestoneId?: string | null;
    parentTaskId?: string | null;
    title: string;
    description?: string;
    priority?: string;
    assignedUserId?: string | null;
    dueDate?: string;
    estimatedMinutes?: number;
  },
  db: UnityDb = getDb(),
) {
  await assertMilestoneBelongsToProject(input.milestoneId, input.projectId, db);
  await assertTaskBelongsToProject(input.parentTaskId, input.projectId, db, "Parent task");
  const [row] = await db
    .insert(projectTasks)
    .values({
      id: `tsk-${randomUUID().slice(0, 12)}`,
      projectId: input.projectId,
      milestoneId: input.milestoneId ?? null,
      parentTaskId: input.parentTaskId ?? null,
      title: input.title.trim(),
      description: input.description ?? "",
      priority: input.priority ?? "Medium",
      assignedUserId: input.assignedUserId ?? null,
      dueDate: input.dueDate ?? "",
      estimatedMinutes: Math.max(0, Math.trunc(input.estimatedMinutes ?? 0)),
    })
    .returning();
  if (!row) throw new Error("Failed to create project task");
  return row;
}

export async function updateTaskStatus(
  id: string,
  expectedVersion: number,
  nextStatus: TaskStatus,
  db: UnityDb = getDb(),
) {
  const [updated] = await db
    .update(projectTasks)
    .set({
      status: nextStatus,
      completedAt: nextStatus === "Done" ? new Date() : null,
      version: sql`${projectTasks.version} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(projectTasks.id, id), eq(projectTasks.version, expectedVersion)))
    .returning();
  if (!updated) throw new Error("Task version conflict or task not found");
  return updated;
}

export async function logTimeEntry(
  input: {
    projectId: string;
    taskId?: string | null;
    adminUserId?: string | null;
    workDate: string;
    durationMinutes: number;
    isBillable?: boolean;
    description?: string;
  },
  db: UnityDb = getDb(),
) {
  const mins = Math.trunc(input.durationMinutes);
  if (mins <= 0) throw new Error("Duration must be greater than zero minutes");

  await assertTaskBelongsToProject(input.taskId, input.projectId, db);

  return db.transaction(async (tx) => {
    const [entry] = await tx
      .insert(timeEntries)
      .values({
        id: `tim-${randomUUID().slice(0, 12)}`,
        projectId: input.projectId,
        taskId: input.taskId ?? null,
        adminUserId: input.adminUserId ?? null,
        workDate: input.workDate,
        durationMinutes: mins,
        isBillable: input.isBillable ?? true,
        description: input.description ?? "",
      })
      .returning();
    if (input.taskId) {
      await tx
        .update(projectTasks)
        .set({
          actualMinutes: sql`${projectTasks.actualMinutes} + ${mins}`,
          updatedAt: new Date(),
        })
        .where(eq(projectTasks.id, input.taskId));
    }
    if (!entry) throw new Error("Failed to log time entry");
    return entry;
  });
}

export async function createDeliverable(
  input: {
    projectId: string;
    milestoneId?: string | null;
    title: string;
    description?: string;
    versionLabel?: string;
    clientVisible?: boolean;
    submittedBy?: string | null;
  },
  db: UnityDb = getDb(),
) {
  await assertMilestoneBelongsToProject(input.milestoneId, input.projectId, db);
  const [row] = await db
    .insert(projectDeliverables)
    .values({
      id: `dlv-${randomUUID().slice(0, 12)}`,
      projectId: input.projectId,
      milestoneId: input.milestoneId ?? null,
      title: input.title.trim(),
      description: input.description ?? "",
      versionLabel: input.versionLabel ?? "v1.0",
      clientVisible: input.clientVisible ?? false,
      submittedBy: input.submittedBy ?? null,
    })
    .returning();
  if (!row) throw new Error("Failed to create deliverable");
  return row;
}

export async function getProjectDetail(projectId: string, db: UnityDb = getDb()) {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) return null;
  const [members, milestones, tasks, deliverables, times, projectInvoices, projectExpenses] =
    await Promise.all([
      db.select().from(projectMembers).where(eq(projectMembers.projectId, projectId)),
      db.select().from(projectMilestones).where(eq(projectMilestones.projectId, projectId)),
      db.select().from(projectTasks).where(eq(projectTasks.projectId, projectId)),
      db.select().from(projectDeliverables).where(eq(projectDeliverables.projectId, projectId)),
      db.select().from(timeEntries).where(eq(timeEntries.projectId, projectId)),
      db
        .select({
          totalCents: invoices.totalCents,
          paidCents: invoices.paidCents,
        })
        .from(invoices)
        .where(
          and(
            eq(invoices.projectId, projectId),
            eq(invoices.currency, project.currency),
            notInArray(invoices.status, ["Void", "Archived"]),
          ),
        ),
      db
        .select({
          amountCents: expenses.amountCents,
        })
        .from(expenses)
        .where(
          and(
            eq(expenses.projectId, projectId),
            eq(expenses.currency, project.currency),
            eq(expenses.status, "Approved"),
          ),
        ),
    ]);

  const totalMinutes = times.reduce((sum, entry) => sum + entry.durationMinutes, 0);
  const approvedBillableMinutes = times
    .filter((entry) => entry.status === "Approved" && entry.isBillable)
    .reduce((sum, entry) => sum + entry.durationMinutes, 0);
  const invoicedCents = projectInvoices.reduce((sum, inv) => sum + Number(inv.totalCents), 0);
  const collectedCents = projectInvoices.reduce((sum, inv) => sum + Number(inv.paidCents), 0);
  const approvedExpensesCents = projectExpenses.reduce(
    (sum, exp) => sum + Number(exp.amountCents),
    0,
  );
  const budgetCents = Number(project.budgetCents);

  return {
    project,
    members,
    milestones,
    tasks,
    deliverables,
    timeEntries: times,
    financials: {
      currency: project.currency,
      totalHours: Number((totalMinutes / 60).toFixed(2)),
      approvedBillableHours: Number((approvedBillableMinutes / 60).toFixed(2)),
      budgetCents,
      invoicedCents,
      collectedCents,
      approvedExpensesCents,
      budgetRemainingCents: budgetCents - approvedExpensesCents,
      marginCents: collectedCents - approvedExpensesCents,
    },
  };
}

// ======================== WAVE 3 ADDITIVE EXTENSIONS ========================

export async function listAllProjectTasks(
  filters?: { projectId?: string; status?: string; assignedUserId?: string },
  db: UnityDb = getDb(),
) {
  const conds = [];
  if (filters?.projectId) conds.push(eq(projectTasks.projectId, filters.projectId));
  if (filters?.status && filters.status !== "All")
    conds.push(eq(projectTasks.status, filters.status));
  if (filters?.assignedUserId) conds.push(eq(projectTasks.assignedUserId, filters.assignedUserId));

  const query = db
    .select({
      id: projectTasks.id,
      projectId: projectTasks.projectId,
      projectName: projects.name,
      projectReferenceCode: projects.referenceCode,
      milestoneId: projectTasks.milestoneId,
      milestoneTitle: projectMilestones.title,
      parentTaskId: projectTasks.parentTaskId,
      title: projectTasks.title,
      description: projectTasks.description,
      status: projectTasks.status,
      priority: projectTasks.priority,
      assignedUserId: projectTasks.assignedUserId,
      assignedUserName: adminUsers.name,
      assignedUserEmail: adminUsers.email,
      dueDate: projectTasks.dueDate,
      estimatedMinutes: projectTasks.estimatedMinutes,
      actualMinutes: projectTasks.actualMinutes,
      sortOrder: projectTasks.sortOrder,
      completedAt: projectTasks.completedAt,
      version: projectTasks.version,
      createdAt: projectTasks.createdAt,
      updatedAt: projectTasks.updatedAt,
    })
    .from(projectTasks)
    .innerJoin(projects, eq(projectTasks.projectId, projects.id))
    .leftJoin(projectMilestones, eq(projectTasks.milestoneId, projectMilestones.id))
    .leftJoin(adminUsers, eq(projectTasks.assignedUserId, adminUsers.id));

  return conds.length > 0
    ? query.where(and(...conds)).orderBy(desc(projectTasks.updatedAt))
    : query.orderBy(desc(projectTasks.updatedAt));
}

export async function listAllMilestones(filters?: { projectId?: string }, db: UnityDb = getDb()) {
  const query = db
    .select({
      id: projectMilestones.id,
      projectId: projectMilestones.projectId,
      projectName: projects.name,
      projectReferenceCode: projects.referenceCode,
      title: projectMilestones.title,
      description: projectMilestones.description,
      dueDate: projectMilestones.dueDate,
      status: projectMilestones.status,
      sortOrder: projectMilestones.sortOrder,
      completedAt: projectMilestones.completedAt,
      createdAt: projectMilestones.createdAt,
      updatedAt: projectMilestones.updatedAt,
    })
    .from(projectMilestones)
    .innerJoin(projects, eq(projectMilestones.projectId, projects.id));

  return filters?.projectId
    ? query
        .where(eq(projectMilestones.projectId, filters.projectId))
        .orderBy(asc(projectMilestones.sortOrder), desc(projectMilestones.updatedAt))
    : query.orderBy(asc(projectMilestones.sortOrder), desc(projectMilestones.updatedAt));
}

export async function updateProjectTaskDetails(
  id: string,
  expectedVersion: number,
  patch: {
    title?: string;
    description?: string;
    priority?: string;
    assignedUserId?: string | null;
    dueDate?: string;
    estimatedMinutes?: number;
    milestoneId?: string | null;
    parentTaskId?: string | null;
    status?: TaskStatus;
  },
  db: UnityDb = getDb(),
) {
  const [existing] = await db.select().from(projectTasks).where(eq(projectTasks.id, id)).limit(1);
  if (!existing) {
    throw new Error("Task version conflict or task not found");
  }
  if (patch.milestoneId !== undefined && patch.milestoneId !== null) {
    await assertMilestoneBelongsToProject(patch.milestoneId, existing.projectId, db);
  }
  if (patch.parentTaskId !== undefined && patch.parentTaskId !== null) {
    if (patch.parentTaskId === id) {
      throw new Error("Task cannot be its own parent");
    }
    await assertTaskBelongsToProject(patch.parentTaskId, existing.projectId, db, "Parent task");
  }

  const setPatch: Partial<typeof projectTasks.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.title !== undefined) setPatch.title = patch.title.trim();
  if (patch.description !== undefined) setPatch.description = patch.description;
  if (patch.priority !== undefined) setPatch.priority = patch.priority;
  if (patch.assignedUserId !== undefined) setPatch.assignedUserId = patch.assignedUserId;
  if (patch.dueDate !== undefined) setPatch.dueDate = patch.dueDate;
  if (patch.estimatedMinutes !== undefined) {
    setPatch.estimatedMinutes = Math.max(0, Math.trunc(patch.estimatedMinutes));
  }
  if (patch.milestoneId !== undefined) setPatch.milestoneId = patch.milestoneId;
  if (patch.parentTaskId !== undefined) setPatch.parentTaskId = patch.parentTaskId;
  if (patch.status !== undefined) {
    setPatch.status = patch.status;
    setPatch.completedAt = patch.status === "Done" ? new Date() : null;
  }

  const [updated] = await db
    .update(projectTasks)
    .set({
      ...setPatch,
      version: sql`${projectTasks.version} + 1`,
    })
    .where(and(eq(projectTasks.id, id), eq(projectTasks.version, expectedVersion)))
    .returning();

  if (!updated) {
    throw new Error("Task version conflict or task not found");
  }
  return updated;
}

export async function updateMilestoneStatus(
  id: string,
  nextStatus: MilestoneStatus,
  db: UnityDb = getDb(),
) {
  const [updated] = await db
    .update(projectMilestones)
    .set({
      status: nextStatus,
      completedAt: nextStatus === "Completed" ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(eq(projectMilestones.id, id))
    .returning();
  if (!updated) throw new Error("Milestone not found");
  return updated;
}

export async function listTimeEntries(
  filters?: { projectId?: string; adminUserId?: string; status?: string },
  db: UnityDb = getDb(),
) {
  const conds = [];
  if (filters?.projectId) conds.push(eq(timeEntries.projectId, filters.projectId));
  if (filters?.adminUserId) conds.push(eq(timeEntries.adminUserId, filters.adminUserId));
  if (filters?.status && filters.status !== "All")
    conds.push(eq(timeEntries.status, filters.status));

  const query = db
    .select({
      id: timeEntries.id,
      projectId: timeEntries.projectId,
      projectName: projects.name,
      projectReferenceCode: projects.referenceCode,
      taskId: timeEntries.taskId,
      taskTitle: projectTasks.title,
      adminUserId: timeEntries.adminUserId,
      userName: adminUsers.name,
      userEmail: adminUsers.email,
      workDate: timeEntries.workDate,
      durationMinutes: timeEntries.durationMinutes,
      isBillable: timeEntries.isBillable,
      description: timeEntries.description,
      status: timeEntries.status,
      approvedBy: timeEntries.approvedBy,
      approvedAt: timeEntries.approvedAt,
      createdAt: timeEntries.createdAt,
    })
    .from(timeEntries)
    .innerJoin(projects, eq(timeEntries.projectId, projects.id))
    .leftJoin(projectTasks, eq(timeEntries.taskId, projectTasks.id))
    .leftJoin(adminUsers, eq(timeEntries.adminUserId, adminUsers.id));

  return conds.length > 0
    ? query.where(and(...conds)).orderBy(desc(timeEntries.workDate), desc(timeEntries.createdAt))
    : query.orderBy(desc(timeEntries.workDate), desc(timeEntries.createdAt));
}

export async function approveTimeEntry(
  id: string,
  decision: "Approved" | "Rejected",
  approverUserId: string,
  db: UnityDb = getDb(),
) {
  const [updated] = await db
    .update(timeEntries)
    .set({
      status: decision,
      approvedBy: approverUserId,
      approvedAt: new Date(),
    })
    .where(eq(timeEntries.id, id))
    .returning();
  if (!updated) throw new Error("Time entry not found");
  return updated;
}

export async function listAllDeliverables(filters?: { projectId?: string }, db: UnityDb = getDb()) {
  const query = db
    .select({
      id: projectDeliverables.id,
      projectId: projectDeliverables.projectId,
      projectName: projects.name,
      projectReferenceCode: projects.referenceCode,
      milestoneId: projectDeliverables.milestoneId,
      milestoneTitle: projectMilestones.title,
      title: projectDeliverables.title,
      description: projectDeliverables.description,
      versionLabel: projectDeliverables.versionLabel,
      status: projectDeliverables.status,
      clientVisible: projectDeliverables.clientVisible,
      submittedBy: projectDeliverables.submittedBy,
      approvedBy: projectDeliverables.approvedBy,
      approvedAt: projectDeliverables.approvedAt,
      feedback: projectDeliverables.feedback,
      createdAt: projectDeliverables.createdAt,
      updatedAt: projectDeliverables.updatedAt,
    })
    .from(projectDeliverables)
    .innerJoin(projects, eq(projectDeliverables.projectId, projects.id))
    .leftJoin(projectMilestones, eq(projectDeliverables.milestoneId, projectMilestones.id));

  return filters?.projectId
    ? query
        .where(eq(projectDeliverables.projectId, filters.projectId))
        .orderBy(desc(projectDeliverables.updatedAt))
    : query.orderBy(desc(projectDeliverables.updatedAt));
}

export async function updateDeliverable(
  id: string,
  patch: {
    status?: DeliverableStatus;
    clientVisible?: boolean;
    feedback?: string;
    approvedBy?: string;
  },
  db: UnityDb = getDb(),
) {
  const setPatch: Partial<typeof projectDeliverables.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.status !== undefined) {
    setPatch.status = patch.status;
    if (patch.status === "Approved") {
      setPatch.approvedAt = new Date();
      if (patch.approvedBy !== undefined) setPatch.approvedBy = patch.approvedBy;
    } else {
      setPatch.approvedAt = null;
    }
  }
  if (patch.clientVisible !== undefined) setPatch.clientVisible = patch.clientVisible;
  if (patch.feedback !== undefined) setPatch.feedback = patch.feedback;

  const [updated] = await db
    .update(projectDeliverables)
    .set(setPatch)
    .where(eq(projectDeliverables.id, id))
    .returning();
  if (!updated) throw new Error("Deliverable not found");
  return updated;
}

export async function updateDeliverableWithAudit(
  id: string,
  patch: Parameters<typeof updateDeliverable>[1],
  actorUserId: string,
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    const deliverable = await updateDeliverable(id, patch, tx);
    await tx.insert(auditLogs).values({
      actorUserId,
      action: "project.deliverable_updated",
      entityType: "project_deliverable",
      entityId: deliverable.id,
      metadata: {
        projectId: deliverable.projectId,
        status: deliverable.status,
        clientVisible: deliverable.clientVisible,
      },
    });
    return deliverable;
  });
}

export async function listProjectLookups(db: UnityDb = getDb()) {
  const [clientRows, adminUserRows, personnelRows, proposalRows, contractRows] = await Promise.all([
    db
      .select({ id: clients.id, companyName: clients.companyName })
      .from(clients)
      .orderBy(asc(clients.companyName)),
    db
      .select({
        id: adminUsers.id,
        name: adminUsers.name,
        email: adminUsers.email,
        role: adminUsers.role,
      })
      .from(adminUsers)
      .where(eq(adminUsers.status, "Active"))
      .orderBy(asc(adminUsers.name)),
    db
      .select({
        application: personnel.application,
        manager: personnel.manager,
        status: personnel.status,
        candidateName: jobApplications.candidateName,
        jobTitle: jobApplications.jobTitle,
      })
      .from(personnel)
      .leftJoin(jobApplications, eq(personnel.application, jobApplications.id))
      .orderBy(asc(jobApplications.candidateName)),
    db
      .select({
        id: proposals.id,
        referenceCode: proposals.referenceCode,
        title: proposals.title,
        status: proposals.status,
      })
      .from(proposals)
      .orderBy(desc(proposals.updatedAt)),
    db
      .select({
        id: contracts.id,
        title: contracts.title,
        status: contracts.status,
      })
      .from(contracts)
      .orderBy(desc(contracts.updatedAt)),
  ]);

  return {
    clients: clientRows,
    adminUsers: adminUserRows,
    personnel: personnelRows,
    proposals: proposalRows,
    contracts: contractRows,
  };
}

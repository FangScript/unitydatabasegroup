import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, isNull, lte } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  attendanceRecords,
  adminUsers,
  contracts,
  employeeDocuments,
  hiringCases,
  jobApplications,
  leaveRequests,
  personnel,
  projectMembers,
  projects,
  projectTasks,
  timeEntries,
} from "../schema";

async function assertPersonnelExists(personnelId: string, db: UnityDb): Promise<void> {
  const [row] = await db
    .select({ application: personnel.application })
    .from(personnel)
    .where(eq(personnel.application, personnelId))
    .limit(1);
  if (!row) {
    throw new Error("Employee personnel record not found");
  }
}

export async function createLeaveRequest(
  input: {
    personnelId: string;
    category?: string;
    startDate: string;
    endDate: string;
    daysRequested?: number;
    reason?: string;
  },
  db: UnityDb = getDb(),
) {
  await assertPersonnelExists(input.personnelId, db);
  const [row] = await db
    .insert(leaveRequests)
    .values({
      id: `lv-${randomUUID().slice(0, 12)}`,
      personnelId: input.personnelId,
      category: input.category ?? "Annual",
      startDate: input.startDate,
      endDate: input.endDate,
      daysRequested: Math.max(1, Math.trunc(input.daysRequested ?? 1)),
      reason: input.reason ?? "",
    })
    .returning();
  if (!row) throw new Error("Failed to create leave request");
  return row;
}

export async function reviewLeaveRequest(
  id: string,
  decision: "Approved" | "Rejected",
  reviewerUserId: string,
  db: UnityDb = getDb(),
) {
  const [row] = await db
    .update(leaveRequests)
    .set({
      status: decision,
      reviewedBy: reviewerUserId,
      reviewedAt: new Date(),
    })
    .where(eq(leaveRequests.id, id))
    .returning();
  if (!row) throw new Error("Leave request not found");
  return row;
}

export async function recordAttendance(
  input: {
    personnelId: string;
    workDate: string;
    status?: string;
    minutesWorked?: number;
    notes?: string;
  },
  db: UnityDb = getDb(),
) {
  await assertPersonnelExists(input.personnelId, db);
  const [row] = await db
    .insert(attendanceRecords)
    .values({
      personnelId: input.personnelId,
      workDate: input.workDate,
      status: input.status ?? "Present",
      minutesWorked: Math.max(0, Math.trunc(input.minutesWorked ?? 0)),
      notes: input.notes ?? "",
    })
    .onConflictDoUpdate({
      target: [attendanceRecords.personnelId, attendanceRecords.workDate],
      set: {
        status: input.status ?? "Present",
        minutesWorked: Math.max(0, Math.trunc(input.minutesWorked ?? 0)),
        notes: input.notes ?? "",
      },
    })
    .returning();
  if (!row) throw new Error("Failed to record attendance");
  return row;
}

export async function listLeaveRequests(personnelId?: string, db: UnityDb = getDb()) {
  return personnelId
    ? db
        .select()
        .from(leaveRequests)
        .where(eq(leaveRequests.personnelId, personnelId))
        .orderBy(desc(leaveRequests.createdAt))
    : db.select().from(leaveRequests).orderBy(desc(leaveRequests.createdAt));
}

export async function listEmployeeDocuments(personnelId: string, db: UnityDb = getDb()) {
  return db
    .select()
    .from(employeeDocuments)
    .where(eq(employeeDocuments.personnelId, personnelId))
    .orderBy(desc(employeeDocuments.createdAt));
}

export async function getEmployeeDocumentById(
  personnelId: string,
  documentId: string,
  db: UnityDb = getDb(),
) {
  const [row] = await db
    .select()
    .from(employeeDocuments)
    .where(
      and(eq(employeeDocuments.personnelId, personnelId), eq(employeeDocuments.id, documentId)),
    )
    .limit(1);
  return row ?? null;
}

export async function archiveEmployeeDocument(
  personnelId: string,
  documentId: string,
  db: UnityDb = getDb(),
) {
  const [row] = await db
    .update(employeeDocuments)
    .set({ archivedAt: new Date() })
    .where(
      and(
        eq(employeeDocuments.personnelId, personnelId),
        eq(employeeDocuments.id, documentId),
        isNull(employeeDocuments.archivedAt),
      ),
    )
    .returning();
  return row ?? null;
}

export async function deleteEmployeeDocument(
  personnelId: string,
  documentId: string,
  db: UnityDb = getDb(),
) {
  const [row] = await db
    .delete(employeeDocuments)
    .where(
      and(eq(employeeDocuments.personnelId, personnelId), eq(employeeDocuments.id, documentId)),
    )
    .returning();
  return row ?? null;
}

export type PersonnelTasksValue = string[] | Record<string, string>;

export const PERSONNEL_STATUSES = ["Onboarding", "Active", "On Leave", "Terminated"] as const;
export type PersonnelStatus = (typeof PERSONNEL_STATUSES)[number];

function normalizePersonnelTasks(raw: unknown): PersonnelTasksValue {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item));
  }
  if (raw && typeof raw === "object") {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      out[k] = String(v ?? "");
    }
    return out;
  }
  return [];
}

export async function listEmployees(db: UnityDb = getDb()) {
  const rows = await db
    .select({
      personnelId: personnel.application,
      manager: personnel.manager,
      startDate: personnel.start,
      expiration: personnel.expiration,
      engagement: personnel.engagement,
      tasks: personnel.tasks,
      status: personnel.status,
      candidateName: jobApplications.candidateName,
      candidateEmail: jobApplications.candidateEmail,
      phoneOrRole: jobApplications.phoneOrRole,
      jobTitle: jobApplications.jobTitle,
      contractId: contracts.id,
      contractTitle: contracts.title,
      contractStatus: contracts.status,
    })
    .from(personnel)
    .innerJoin(hiringCases, eq(personnel.application, hiringCases.application))
    .innerJoin(jobApplications, eq(hiringCases.application, jobApplications.id))
    .leftJoin(contracts, eq(personnel.contract, contracts.id))
    .orderBy(asc(jobApplications.candidateName));

  return rows.map((row) => ({
    ...row,
    tasks: normalizePersonnelTasks(row.tasks),
  }));
}

export async function getEmployeeWorkloads(db: UnityDb = getDb()) {
  const [employees, memberRows, adminRows, taskRows, timeRows] = await Promise.all([
    listEmployees(db),
    db
      .select({
        personnelId: projectMembers.personnelId,
        allocationPct: projectMembers.allocationPct,
        projectStatus: projects.status,
      })
      .from(projectMembers)
      .innerJoin(projects, eq(projectMembers.projectId, projects.id)),
    db.select({ id: adminUsers.id, email: adminUsers.email }).from(adminUsers),
    db
      .select({
        assignedUserId: projectTasks.assignedUserId,
        status: projectTasks.status,
        projectStatus: projects.status,
      })
      .from(projectTasks)
      .innerJoin(projects, eq(projectTasks.projectId, projects.id)),
    db
      .select({
        adminUserId: timeEntries.adminUserId,
        durationMinutes: timeEntries.durationMinutes,
        status: timeEntries.status,
      })
      .from(timeEntries),
  ]);
  const adminByEmail = new Map(adminRows.map((user) => [user.email.toLowerCase(), user.id]));
  const inactiveProjects = new Set(["Completed", "Cancelled", "Archived"]);
  return employees.map((employee) => {
    const userId = adminByEmail.get(employee.candidateEmail.toLowerCase()) ?? null;
    const activeMemberships = memberRows.filter(
      (member) =>
        member.personnelId === employee.personnelId && !inactiveProjects.has(member.projectStatus),
    );
    const assignedTasks = userId ? taskRows.filter((task) => task.assignedUserId === userId) : [];
    const loggedTime = userId ? timeRows.filter((time) => time.adminUserId === userId) : [];
    return {
      personnelId: employee.personnelId,
      adminUserId: userId,
      activeProjectCount: activeMemberships.length,
      activeAllocationPct: activeMemberships.reduce((sum, member) => sum + member.allocationPct, 0),
      openTaskCount: assignedTasks.filter(
        (task) => task.status !== "Done" && task.projectStatus !== "Archived",
      ).length,
      completedTaskCount: assignedTasks.filter((task) => task.status === "Done").length,
      loggedMinutes: loggedTime.reduce((sum, time) => sum + time.durationMinutes, 0),
      approvedMinutes: loggedTime
        .filter((time) => time.status === "Approved")
        .reduce((sum, time) => sum + time.durationMinutes, 0),
    };
  });
}

export async function updateEmployeeProfile(
  personnelId: string,
  patch: {
    status?: PersonnelStatus;
    manager?: string;
    tasks?: PersonnelTasksValue;
    engagement?: string;
    expiration?: string | null;
  },
  db: UnityDb = getDb(),
) {
  await assertPersonnelExists(personnelId, db);

  const setPatch: Partial<typeof personnel.$inferInsert> = {};
  if (patch.status !== undefined) setPatch.status = patch.status;
  if (patch.manager !== undefined) setPatch.manager = patch.manager.trim();
  if (patch.tasks !== undefined) setPatch.tasks = patch.tasks;
  if (patch.engagement !== undefined) setPatch.engagement = patch.engagement.trim();
  if (patch.expiration !== undefined) setPatch.expiration = patch.expiration;

  if (Object.keys(setPatch).length === 0) {
    const [existing] = await db
      .select()
      .from(personnel)
      .where(eq(personnel.application, personnelId))
      .limit(1);
    if (!existing) throw new Error("Employee personnel record not found");
    return {
      ...existing,
      tasks: normalizePersonnelTasks(existing.tasks),
    };
  }

  const [updated] = await db
    .update(personnel)
    .set(setPatch)
    .where(eq(personnel.application, personnelId))
    .returning();
  if (!updated) throw new Error("Employee personnel record not found");
  return {
    ...updated,
    tasks: normalizePersonnelTasks(updated.tasks),
  };
}

export async function listAttendanceRecords(
  filters?: {
    personnelId?: string | undefined;
    dateFrom?: string | undefined;
    dateTo?: string | undefined;
  },
  db: UnityDb = getDb(),
) {
  const conds = [];
  if (filters?.personnelId) conds.push(eq(attendanceRecords.personnelId, filters.personnelId));
  if (filters?.dateFrom) conds.push(gte(attendanceRecords.workDate, filters.dateFrom));
  if (filters?.dateTo) conds.push(lte(attendanceRecords.workDate, filters.dateTo));

  const baseQuery = db
    .select({
      id: attendanceRecords.id,
      personnelId: attendanceRecords.personnelId,
      employeeName: jobApplications.candidateName,
      employeeEmail: jobApplications.candidateEmail,
      jobTitle: jobApplications.jobTitle,
      workDate: attendanceRecords.workDate,
      status: attendanceRecords.status,
      minutesWorked: attendanceRecords.minutesWorked,
      notes: attendanceRecords.notes,
      createdAt: attendanceRecords.createdAt,
    })
    .from(attendanceRecords)
    .innerJoin(personnel, eq(attendanceRecords.personnelId, personnel.application))
    .leftJoin(jobApplications, eq(personnel.application, jobApplications.id));

  return conds.length > 0
    ? baseQuery
        .where(and(...conds))
        .orderBy(desc(attendanceRecords.workDate), desc(attendanceRecords.createdAt))
    : baseQuery.orderBy(desc(attendanceRecords.workDate), desc(attendanceRecords.createdAt));
}

export async function createEmployeeDocument(
  input: {
    personnelId: string;
    title: string;
    category?: string;
    storageKey: string;
    mimeType?: string;
    originalFilename?: string;
    byteSize?: number;
    sha256?: string;
    uploadedBy?: string | null;
  },
  db: UnityDb = getDb(),
) {
  await assertPersonnelExists(input.personnelId, db);
  const [row] = await db
    .insert(employeeDocuments)
    .values({
      id: `edoc-${randomUUID().slice(0, 12)}`,
      personnelId: input.personnelId,
      title: input.title.trim(),
      category: input.category ?? "General",
      storageKey: input.storageKey,
      mimeType: input.mimeType ?? "application/pdf",
      originalFilename: input.originalFilename ?? "",
      byteSize: input.byteSize ?? 0,
      sha256: input.sha256 ?? "",
      uploadedBy: input.uploadedBy ?? null,
    })
    .returning();
  if (!row) throw new Error("Failed to create employee document");
  return row;
}

export async function getHrMetrics(db: UnityDb = getDb()) {
  const today = new Date().toISOString().slice(0, 10);
  const [personnelRows, leaveRows, todayAttendanceRows] = await Promise.all([
    db.select({ status: personnel.status }).from(personnel),
    db.select({ status: leaveRequests.status }).from(leaveRequests),
    db
      .select({ id: attendanceRecords.id })
      .from(attendanceRecords)
      .where(eq(attendanceRecords.workDate, today)),
  ]);

  return {
    totalPersonnel: personnelRows.length,
    activePersonnel: personnelRows.filter((p) => p.status === "Active").length,
    onboardingPersonnel: personnelRows.filter((p) => p.status === "Onboarding").length,
    pendingLeaveRequests: leaveRows.filter((l) => l.status === "Pending").length,
    approvedLeaveRequests: leaveRows.filter((l) => l.status === "Approved").length,
    attendanceRecordsToday: todayAttendanceRows.length,
  };
}

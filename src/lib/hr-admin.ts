import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { PERSONNEL_STATUSES } from "../db/repositories/hr.repository";
import { hasPermission, type Permission } from "./rbac";

const SESSION_COOKIE = "unity_admin_session";
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STORAGE_KEY_RE = /^(\/uploads\/|employee-docs\/)[a-zA-Z0-9._/-]+$/;

export const ALLOWED_EMPLOYEE_DOC_MIME_TYPES = [
  "application/pdf",
  "text/plain",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;

const ALLOWED_MIME_SET = new Set<string>(ALLOWED_EMPLOYEE_DOC_MIME_TYPES);

function readCookieFromHeader(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function getAdminCookieToken(): string | undefined {
  const direct = typeof getCookie === "function" ? getCookie(SESSION_COOKIE) : undefined;
  if (direct) return direct;
  if (typeof getRequestHeader === "function") {
    return readCookieFromHeader(getRequestHeader("cookie"), SESSION_COOKIE);
  }
  return undefined;
}

async function requireHrSession(permission: Permission) {
  const token = getAdminCookieToken();
  if (!process.env["DATABASE_URL"]?.trim()) {
    throw new Error("PostgreSQL DATABASE_URL is required");
  }
  if (!token) throw new Error("Unauthorized");
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(token);
  if (!session) throw new Error("Unauthorized");
  if (!hasPermission(session.role, permission)) {
    throw new Error(`Forbidden: requires ${permission}`);
  }
  return session;
}

async function insertHrAudit(
  actorUserId: string,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, unknown>,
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

function validateSafeStorageKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (
    !trimmed ||
    trimmed.includes("..") ||
    trimmed.includes("\\") ||
    /^(https?:|javascript:|data:)/i.test(trimmed) ||
    !STORAGE_KEY_RE.test(trimmed)
  ) {
    throw new Error(
      "Invalid storageKey: must start with /uploads/ or employee-docs/ and contain only safe path characters without '..'",
    );
  }
  return trimmed;
}

const HrWorkspaceFilterSchema = z.object({
  personnelId: z.string().trim().max(128).optional(),
});

const RecordAttendanceInputSchema = z.object({
  personnelId: z.string().trim().min(1, "Personnel ID is required").max(128),
  workDate: z
    .string()
    .trim()
    .refine((v) => ISO_DATE_RE.test(v), "Work date must use YYYY-MM-DD format"),
  status: z.enum(["Present", "Remote", "Half Day", "Absent", "On Leave"]).default("Present"),
  minutesWorked: z.number().int().min(0).max(1440),
  notes: z.string().max(1000).optional(),
});

const CreateLeaveRequestInputSchema = z
  .object({
    personnelId: z.string().trim().min(1, "Personnel ID is required").max(128),
    category: z.enum(["Annual", "Sick", "Parental", "Unpaid", "Other"]).default("Annual"),
    startDate: z
      .string()
      .trim()
      .refine((v) => ISO_DATE_RE.test(v), "Start date must use YYYY-MM-DD format"),
    endDate: z
      .string()
      .trim()
      .refine((v) => ISO_DATE_RE.test(v), "End date must use YYYY-MM-DD format"),
    daysRequested: z.number().int().min(1).max(365),
    reason: z.string().max(2000).optional(),
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: "End date cannot be earlier than start date",
    path: ["endDate"],
  });

const ReviewLeaveRequestInputSchema = z.object({
  id: z.string().trim().min(1).max(128),
  decision: z.enum(["Approved", "Rejected"]),
});

const CreateEmployeeDocumentInputSchema = z.object({
  personnelId: z.string().trim().min(1, "Personnel ID is required").max(128),
  title: z.string().trim().min(1, "Document title is required").max(255),
  category: z.string().trim().min(1).max(32).default("General"),
  storageKey: z.string().trim().min(1, "Storage key is required").max(500),
  mimeType: z.string().trim().max(128).optional(),
});

const UpdateEmployeeProfileInputSchema = z.object({
  personnelId: z.string().trim().min(1, "Personnel ID is required").max(128),
  status: z.enum(PERSONNEL_STATUSES).optional(),
  manager: z.string().trim().max(200).optional(),
  tasks: z
    .union([
      z.array(z.string().trim().min(1).max(240)).max(50),
      z.record(z.string().trim().min(1).max(120), z.string().max(240)),
    ])
    .optional(),
  engagement: z.string().trim().min(1).max(64).optional(),
  expiration: z.string().trim().max(32).nullable().optional(),
});

export const getHrWorkspaceFn = createServerFn({ method: "GET" })
  .validator((data?: z.input<typeof HrWorkspaceFilterSchema>) =>
    HrWorkspaceFilterSchema.parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const session = await requireHrSession("hr:read");
    const {
      getEmployeeWorkloads,
      getHrMetrics,
      listAttendanceRecords,
      listEmployees,
      listLeaveRequests,
    } = await import("../db/repositories/hr.repository");

    const attendanceFilters: { personnelId?: string } = {};
    if (data.personnelId) attendanceFilters.personnelId = data.personnelId;

    const [metrics, employees, workloads, leaveRequests, attendanceRecords] = await Promise.all([
      getHrMetrics(),
      listEmployees(),
      getEmployeeWorkloads(),
      listLeaveRequests(data.personnelId || undefined),
      listAttendanceRecords(attendanceFilters),
    ]);

    return {
      ok: true,
      permissions: {
        canRead: hasPermission(session.role, "hr:read"),
        canManage: hasPermission(session.role, "hr:manage"),
        canDeleteDocuments: session.role === "Super Admin",
      },
      metrics,
      employees,
      workloads,
      leaveRequests,
      attendanceRecords,
    };
  });

export const listEmployeeDocumentsFn = createServerFn({ method: "GET" })
  .validator((data: { personnelId: string }) =>
    z.object({ personnelId: z.string().trim().min(1).max(128) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireHrSession("hr:read");
    const { listEmployeeDocuments } = await import("../db/repositories/hr.repository");
    const documents = await listEmployeeDocuments(data.personnelId);
    return { ok: true, documents };
  });

export const recordAttendanceFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof RecordAttendanceInputSchema>) =>
    RecordAttendanceInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireHrSession("hr:manage");
    const { recordAttendance } = await import("../db/repositories/hr.repository");
    const record = await recordAttendance({
      personnelId: data.personnelId,
      workDate: data.workDate,
      status: data.status,
      minutesWorked: data.minutesWorked,
      notes: data.notes ?? "",
    });
    await insertHrAudit(session.userId, "hr.attendance_recorded", "attendance_records", record.id, {
      personnelId: data.personnelId,
      workDate: data.workDate,
      status: data.status,
      minutesWorked: data.minutesWorked,
    });
    return { ok: true, record };
  });

export const createLeaveRequestFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof CreateLeaveRequestInputSchema>) =>
    CreateLeaveRequestInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireHrSession("hr:manage");
    const { createLeaveRequest } = await import("../db/repositories/hr.repository");
    const leaveRequest = await createLeaveRequest({
      personnelId: data.personnelId,
      category: data.category,
      startDate: data.startDate,
      endDate: data.endDate,
      daysRequested: data.daysRequested,
      reason: data.reason ?? "",
    });
    await insertHrAudit(session.userId, "hr.leave_requested", "leave_requests", leaveRequest.id, {
      personnelId: data.personnelId,
      category: data.category,
      startDate: data.startDate,
      endDate: data.endDate,
      daysRequested: data.daysRequested,
    });
    return { ok: true, leaveRequest };
  });

export const reviewLeaveRequestFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof ReviewLeaveRequestInputSchema>) =>
    ReviewLeaveRequestInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireHrSession("hr:manage");
    const { reviewLeaveRequest } = await import("../db/repositories/hr.repository");
    const leaveRequest = await reviewLeaveRequest(data.id, data.decision, session.userId);
    await insertHrAudit(session.userId, "hr.leave_reviewed", "leave_requests", leaveRequest.id, {
      decision: data.decision,
      personnelId: leaveRequest.personnelId,
    });
    return { ok: true, leaveRequest };
  });

export const createEmployeeDocumentFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof CreateEmployeeDocumentInputSchema>) =>
    CreateEmployeeDocumentInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireHrSession("hr:manage");
    const safeStorageKey = validateSafeStorageKey(data.storageKey);
    const mimeType = (data.mimeType ?? "application/pdf").trim().toLowerCase();
    if (!ALLOWED_MIME_SET.has(mimeType)) {
      throw new Error(
        `Unsupported document MIME type "${mimeType}". Allowed types: ${ALLOWED_EMPLOYEE_DOC_MIME_TYPES.join(", ")}`,
      );
    }

    const { createEmployeeDocument } = await import("../db/repositories/hr.repository");
    const document = await createEmployeeDocument({
      personnelId: data.personnelId,
      title: data.title,
      category: data.category,
      storageKey: safeStorageKey,
      mimeType,
      uploadedBy: session.userId,
    });
    await insertHrAudit(session.userId, "hr.document_added", "employee_documents", document.id, {
      personnelId: data.personnelId,
      title: document.title,
      category: document.category,
      mimeType: document.mimeType,
    });
    return { ok: true, document };
  });

export const updateEmployeeProfileFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof UpdateEmployeeProfileInputSchema>) =>
    UpdateEmployeeProfileInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireHrSession("hr:manage");
    const { updateEmployeeProfile } = await import("../db/repositories/hr.repository");
    const patch: Parameters<typeof updateEmployeeProfile>[1] = {};
    if (data.status !== undefined) patch.status = data.status;
    if (data.manager !== undefined) patch.manager = data.manager;
    if (data.tasks !== undefined) patch.tasks = data.tasks;
    if (data.engagement !== undefined) patch.engagement = data.engagement;
    if (data.expiration !== undefined) patch.expiration = data.expiration;

    const profile = await updateEmployeeProfile(data.personnelId, patch);
    await insertHrAudit(
      session.userId,
      "hr.employee_profile_updated",
      "personnel_profiles",
      data.personnelId,
      {
        status: profile.status,
        manager: profile.manager,
      },
    );
    return { ok: true, profile };
  });

import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { TICKET_STATUSES } from "../db/repositories/support.repository";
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

async function requireSupportSession(permission: Permission) {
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

async function writeSupportAuditLog(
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

const SupportWorkspaceFilterSchema = z.object({
  status: z.string().trim().max(32).optional(),
  clientId: z.string().trim().max(128).optional(),
});

export const getSupportWorkspaceFn = createServerFn({ method: "GET" })
  .validator((data?: z.input<typeof SupportWorkspaceFilterSchema>) =>
    SupportWorkspaceFilterSchema.parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const session = await requireSupportSession("support:read");
    const { getSupportMetrics, listSupportLookups, listTickets } =
      await import("../db/repositories/support.repository");

    const filter: { status?: string; clientId?: string } = {};
    if (data.status && data.status !== "All") filter.status = data.status;
    if (data.clientId) filter.clientId = data.clientId;

    const [metrics, tickets, lookups] = await Promise.all([
      getSupportMetrics(),
      listTickets(filter),
      listSupportLookups(),
    ]);

    return {
      ok: true,
      permissions: {
        canRead: true,
        canWrite: hasPermission(session.role, "support:write"),
        canManage: hasPermission(session.role, "support:manage"),
      },
      metrics,
      tickets,
      lookups,
    };
  });

export const getSupportTicketDetailFn = createServerFn({ method: "GET" })
  .validator((data: { ticketId: string }) =>
    z.object({ ticketId: z.string().trim().min(1).max(128) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireSupportSession("support:read");
    const { getTicketDetail } = await import("../db/repositories/support.repository");
    const detail = await getTicketDetail(data.ticketId, { includeInternalNotes: true });
    if (!detail) throw new Error("Ticket not found");
    return { ok: true, detail };
  });

const CreateSupportTicketSchema = z.object({
  clientId: z.string().trim().max(128).nullable().optional(),
  projectId: z.string().trim().max(128).nullable().optional(),
  subject: z.string().trim().min(1, "Ticket subject is required").max(240),
  description: z.string().max(8000).optional(),
  category: z.string().trim().min(1).max(48).optional(),
  priority: z.enum(["Low", "Medium", "High", "Urgent", "Critical"]).optional(),
  assignedUserId: z.string().trim().max(128).nullable().optional(),
});

export const createSupportTicketFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof CreateSupportTicketSchema>) =>
    CreateSupportTicketSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireSupportSession("support:write");
    if (data.assignedUserId && !hasPermission(session.role, "support:manage")) {
      throw new Error("Forbidden: requires support:manage");
    }

    if (data.projectId && data.clientId) {
      const [{ getDb }, { projects }, { eq }] = await Promise.all([
        import("../db/client.server"),
        import("../db/schema"),
        import("drizzle-orm"),
      ]);
      const [proj] = await getDb()
        .select({ id: projects.id, clientId: projects.clientId })
        .from(projects)
        .where(eq(projects.id, data.projectId))
        .limit(1);
      if (!proj) {
        throw new Error("Project not found");
      }
      if (proj.clientId && proj.clientId !== data.clientId) {
        throw new Error("Project does not belong to the specified client");
      }
    }

    const { createTicket } = await import("../db/repositories/support.repository");
    const input: Parameters<typeof createTicket>[0] = {
      subject: data.subject,
    };
    if (data.clientId !== undefined) input.clientId = data.clientId || null;
    if (data.projectId !== undefined) input.projectId = data.projectId || null;
    if (data.description !== undefined) input.description = data.description;
    if (data.category !== undefined) input.category = data.category;
    if (data.priority !== undefined) input.priority = data.priority;
    if (data.assignedUserId !== undefined) input.assignedUserId = data.assignedUserId || null;

    const ticket = await createTicket(input);
    await writeSupportAuditLog(
      session.userId,
      "support.ticket_created",
      "support_ticket",
      ticket.id,
      {
        referenceCode: ticket.referenceCode,
        clientId: ticket.clientId,
        projectId: ticket.projectId,
        priority: ticket.priority,
      },
    );
    return { ok: true, ticket };
  });

const AddSupportMessageSchema = z.object({
  ticketId: z.string().trim().min(1).max(128),
  body: z.string().trim().min(1, "Message cannot be empty").max(8000),
  isInternalNote: z.boolean().optional(),
});

export const addSupportMessageFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof AddSupportMessageSchema>) => AddSupportMessageSchema.parse(data))
  .handler(async ({ data }) => {
    const session = await requireSupportSession("support:write");
    const { addTicketMessage, getTicketDetail } =
      await import("../db/repositories/support.repository");
    const existing = await getTicketDetail(data.ticketId, { includeInternalNotes: true });
    if (!existing) throw new Error("Ticket not found");

    const message = await addTicketMessage({
      ticketId: data.ticketId,
      authorType: "staff",
      authorId: session.userId,
      authorName: session.email,
      body: data.body,
      isInternalNote: Boolean(data.isInternalNote),
    });

    await writeSupportAuditLog(
      session.userId,
      "support.message_added",
      "support_ticket",
      data.ticketId,
      {
        messageId: message.id,
        isInternalNote: message.isInternalNote,
      },
    );
    return { ok: true, message };
  });

const UpdateSupportTicketStatusSchema = z.object({
  id: z.string().trim().min(1).max(128),
  expectedVersion: z.number().int().min(1),
  nextStatus: z.enum(TICKET_STATUSES),
});

export const updateSupportTicketStatusFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof UpdateSupportTicketStatusSchema>) =>
    UpdateSupportTicketStatusSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireSupportSession("support:write");
    const { updateTicketStatus } = await import("../db/repositories/support.repository");
    const ticket = await updateTicketStatus(data.id, data.expectedVersion, data.nextStatus);
    await writeSupportAuditLog(
      session.userId,
      "support.status_updated",
      "support_ticket",
      ticket.id,
      {
        status: ticket.status,
        version: ticket.version,
      },
    );
    return { ok: true, ticket };
  });

const AssignSupportTicketSchema = z.object({
  id: z.string().trim().min(1).max(128),
  expectedVersion: z.number().int().min(1),
  assignedUserId: z.string().trim().min(1).max(128).nullable(),
});

export const assignSupportTicketFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof AssignSupportTicketSchema>) =>
    AssignSupportTicketSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireSupportSession("support:manage");
    const { assignTicket } = await import("../db/repositories/support.repository");
    const ticket = await assignTicket(data.id, data.expectedVersion, data.assignedUserId);
    await writeSupportAuditLog(
      session.userId,
      "support.ticket_assigned",
      "support_ticket",
      ticket.id,
      {
        assignedUserId: ticket.assignedUserId,
        status: ticket.status,
        version: ticket.version,
      },
    );
    return { ok: true, ticket };
  });

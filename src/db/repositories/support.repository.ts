import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import { adminUsers, clients, projects, supportTickets, ticketMessages } from "../schema";

export const TICKET_STATUSES = [
  "Open",
  "Assigned",
  "In Progress",
  "Waiting for Customer",
  "Resolved",
  "Closed",
] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];

const SLA_HOURS_BY_PRIORITY: Record<string, number> = {
  Critical: 2,
  Urgent: 4,
  High: 8,
  Medium: 24,
  Low: 72,
};

export function computeSlaDueAt(priority: string, baseDate: Date = new Date()): Date {
  const hours = SLA_HOURS_BY_PRIORITY[priority] ?? 24;
  return new Date(baseDate.getTime() + hours * 3_600_000);
}

async function nextTicketRef(db: UnityDb): Promise<string> {
  const res = await db.execute(sql`SELECT nextval('ticket_ref_seq')::bigint AS n`);
  const row = res.rows[0] as { n?: string | number } | undefined;
  return `TKT-${row?.n ?? Date.now()}`;
}

export async function listTickets(
  filters?: { status?: string; clientId?: string },
  db: UnityDb = getDb(),
) {
  const conds = [];
  if (filters?.status && filters.status !== "All") {
    conds.push(eq(supportTickets.status, filters.status));
  }
  if (filters?.clientId) {
    conds.push(eq(supportTickets.clientId, filters.clientId));
  }
  return conds.length > 0
    ? db
        .select()
        .from(supportTickets)
        .where(and(...conds))
        .orderBy(desc(supportTickets.updatedAt))
    : db.select().from(supportTickets).orderBy(desc(supportTickets.updatedAt));
}

export async function createTicket(
  input: {
    clientId?: string | null;
    projectId?: string | null;
    subject: string;
    description?: string;
    category?: string;
    priority?: string;
    assignedUserId?: string | null;
  },
  db: UnityDb = getDb(),
) {
  const id = `tkt-${randomUUID().slice(0, 12)}`;
  const referenceCode = await nextTicketRef(db);
  const priority = input.priority ?? "Medium";
  const slaDueAt = computeSlaDueAt(priority);
  const [row] = await db
    .insert(supportTickets)
    .values({
      id,
      referenceCode,
      clientId: input.clientId ?? null,
      projectId: input.projectId ?? null,
      subject: input.subject.trim(),
      description: input.description ?? "",
      category: input.category ?? "General",
      priority,
      assignedUserId: input.assignedUserId ?? null,
      status: input.assignedUserId ? "Assigned" : "Open",
      slaDueAt,
    })
    .returning();
  if (!row) throw new Error("Failed to create ticket");
  return row;
}

export async function addTicketMessage(
  input: {
    ticketId: string;
    authorType: "staff" | "client";
    authorId?: string;
    authorName?: string;
    body: string;
    isInternalNote?: boolean;
  },
  db: UnityDb = getDb(),
) {
  const internal = input.authorType === "client" ? false : Boolean(input.isInternalNote);
  const [msg] = await db
    .insert(ticketMessages)
    .values({
      ticketId: input.ticketId,
      authorType: input.authorType,
      authorId: input.authorId ?? "",
      authorName: input.authorName ?? "",
      body: input.body.trim(),
      isInternalNote: internal,
    })
    .returning();
  await db
    .update(supportTickets)
    .set({ updatedAt: new Date() })
    .where(eq(supportTickets.id, input.ticketId));
  if (!msg) throw new Error("Failed to add ticket message");
  return msg;
}

export async function updateTicketStatus(
  id: string,
  expectedVersion: number,
  nextStatus: TicketStatus,
  db: UnityDb = getDb(),
) {
  const [updated] = await db
    .update(supportTickets)
    .set({
      status: nextStatus,
      resolvedAt: nextStatus === "Resolved" ? new Date() : undefined,
      closedAt: nextStatus === "Closed" ? new Date() : undefined,
      version: sql`${supportTickets.version} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(supportTickets.id, id), eq(supportTickets.version, expectedVersion)))
    .returning();
  if (!updated) throw new Error("Ticket version conflict or ticket not found");
  return updated;
}

export async function getTicketDetail(
  ticketId: string,
  options?: { includeInternalNotes?: boolean },
  db: UnityDb = getDb(),
) {
  const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, ticketId));
  if (!ticket) return null;
  const msgs = options?.includeInternalNotes
    ? await db
        .select()
        .from(ticketMessages)
        .where(eq(ticketMessages.ticketId, ticketId))
        .orderBy(asc(ticketMessages.createdAt))
    : await db
        .select()
        .from(ticketMessages)
        .where(and(eq(ticketMessages.ticketId, ticketId), eq(ticketMessages.isInternalNote, false)))
        .orderBy(asc(ticketMessages.createdAt));
  return { ticket, messages: msgs };
}

// ======================== WAVE 3 ADDITIVE EXTENSIONS ========================

export async function assignTicket(
  id: string,
  expectedVersion: number,
  assignedUserId: string | null,
  db: UnityDb = getDb(),
) {
  const [existing] = await db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.id, id))
    .limit(1);
  if (!existing) {
    throw new Error("Ticket version conflict or ticket not found");
  }
  const nextStatus = assignedUserId && existing.status === "Open" ? "Assigned" : existing.status;
  const [updated] = await db
    .update(supportTickets)
    .set({
      assignedUserId,
      status: nextStatus,
      version: sql`${supportTickets.version} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(supportTickets.id, id), eq(supportTickets.version, expectedVersion)))
    .returning();
  if (!updated) {
    throw new Error("Ticket version conflict or ticket not found");
  }
  return updated;
}

export async function getSupportMetrics(db: UnityDb = getDb()) {
  const rows = await db
    .select({
      status: supportTickets.status,
      priority: supportTickets.priority,
      slaDueAt: supportTickets.slaDueAt,
    })
    .from(supportTickets);

  const nowMs = Date.now();
  let open = 0;
  let assigned = 0;
  let inProgress = 0;
  let waitingForCustomer = 0;
  let resolved = 0;
  let closed = 0;
  let highPriorityOpen = 0;
  let slaBreached = 0;

  for (const row of rows) {
    switch (row.status) {
      case "Open":
        open += 1;
        break;
      case "Assigned":
        assigned += 1;
        break;
      case "In Progress":
        inProgress += 1;
        break;
      case "Waiting for Customer":
        waitingForCustomer += 1;
        break;
      case "Resolved":
        resolved += 1;
        break;
      case "Closed":
        closed += 1;
        break;
    }
    const isTerminal = row.status === "Resolved" || row.status === "Closed";
    if (
      (row.priority === "High" || row.priority === "Urgent" || row.priority === "Critical") &&
      !isTerminal
    ) {
      highPriorityOpen += 1;
    }
    if (!isTerminal && row.slaDueAt && row.slaDueAt.getTime() < nowMs) {
      slaBreached += 1;
    }
  }

  return {
    total: rows.length,
    open,
    assigned,
    inProgress,
    waitingForCustomer,
    resolved,
    closed,
    highPriorityOpen,
    slaBreached,
  };
}

export async function listSupportLookups(db: UnityDb = getDb()) {
  const [clientRows, projectRows, adminUserRows] = await Promise.all([
    db
      .select({ id: clients.id, companyName: clients.companyName })
      .from(clients)
      .orderBy(asc(clients.companyName)),
    db
      .select({
        id: projects.id,
        referenceCode: projects.referenceCode,
        name: projects.name,
        clientId: projects.clientId,
      })
      .from(projects)
      .orderBy(desc(projects.updatedAt)),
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
  ]);

  return {
    clients: clientRows,
    projects: projectRows,
    adminUsers: adminUserRows,
  };
}

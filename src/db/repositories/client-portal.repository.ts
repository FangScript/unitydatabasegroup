import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, ne, sql } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  clientMemberships,
  clients,
  clientSessions,
  clientUsers,
  contracts,
  invoiceItems,
  invoices,
  payments,
  projectDeliverables,
  projects,
  proposals,
  supportTickets,
  ticketMessages,
} from "../schema";
import { computeSlaDueAt } from "./support.repository";

export type ClientPortalRole = "Client Administrator" | "Client User";
export type ClientPortalUserStatus = "Active" | "Invited" | "Suspended";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const key = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${key}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(hexKey, "hex");
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

function sha256(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function nextTicketRef(db: UnityDb): Promise<string> {
  const res = await db.execute(sql`SELECT nextval('ticket_ref_seq')::bigint AS n`);
  const row = res.rows[0] as { n?: string | number } | undefined;
  return `TKT-${row?.n ?? Date.now()}`;
}

export async function createClientPortalUser(
  input: {
    email: string;
    fullName: string;
    password: string;
    clientId: string;
    role?: ClientPortalRole;
  },
  db: UnityDb = getDb(),
) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const id = `cu-${randomUUID().slice(0, 12)}`;
  return db.transaction(async (tx) => {
    const [existingUser] = await tx
      .select({ id: clientUsers.id })
      .from(clientUsers)
      .where(eq(clientUsers.email, normalizedEmail))
      .limit(1);
    if (existingUser) {
      throw new Error("A portal user with this email already exists.");
    }

    const [clientRow] = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(eq(clients.id, input.clientId))
      .limit(1);
    if (!clientRow) {
      throw new Error("Client organization not found.");
    }

    const [user] = await tx
      .insert(clientUsers)
      .values({
        id,
        email: normalizedEmail,
        fullName: input.fullName.trim(),
        passwordHash: hashPassword(input.password),
        status: "Active",
      })
      .returning();
    if (!user) throw new Error("Failed to create client portal user");

    await tx.insert(clientMemberships).values({
      clientUserId: user.id,
      clientId: input.clientId,
      role: input.role ?? "Client User",
    });

    return { id: user.id, email: user.email, fullName: user.fullName, status: user.status };
  });
}

export async function createClientSession(email: string, password: string, db: UnityDb = getDb()) {
  const normalizedEmail = email.trim().toLowerCase();
  const [user] = await db.select().from(clientUsers).where(eq(clientUsers.email, normalizedEmail));
  if (!user || user.status !== "Active" || !verifyPassword(password, user.passwordHash)) {
    return null;
  }
  const [membership] = await db
    .select()
    .from(clientMemberships)
    .where(eq(clientMemberships.clientUserId, user.id))
    .orderBy(asc(clientMemberships.createdAt));
  if (!membership) return null;

  const rawToken = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await db.insert(clientSessions).values({
    tokenHash: sha256(rawToken),
    clientUserId: user.id,
    activeClientId: membership.clientId,
    expiresAt,
  });
  await db.update(clientUsers).set({ lastLoginAt: new Date() }).where(eq(clientUsers.id, user.id));
  return {
    token: rawToken,
    user: { id: user.id, email: user.email, fullName: user.fullName },
    activeClientId: membership.clientId,
    role: membership.role,
  };
}

export async function verifyClientSession(token: string | undefined, db: UnityDb = getDb()) {
  if (!token) return null;
  const [row] = await db
    .select({
      clientUserId: clientSessions.clientUserId,
      activeClientId: clientSessions.activeClientId,
      userStatus: clientUsers.status,
    })
    .from(clientSessions)
    .innerJoin(clientUsers, eq(clientSessions.clientUserId, clientUsers.id))
    .where(
      and(eq(clientSessions.tokenHash, sha256(token)), gt(clientSessions.expiresAt, new Date())),
    )
    .limit(1);
  if (!row || !row.activeClientId || row.userStatus !== "Active") return null;
  const [membership] = await db
    .select()
    .from(clientMemberships)
    .where(
      and(
        eq(clientMemberships.clientUserId, row.clientUserId),
        eq(clientMemberships.clientId, row.activeClientId),
      ),
    )
    .limit(1);
  if (!membership) return null;
  return {
    clientUserId: row.clientUserId,
    clientId: row.activeClientId,
    role: membership.role,
  };
}

export async function revokeClientSession(token: string | undefined, db: UnityDb = getDb()) {
  if (!token) return;
  await db.delete(clientSessions).where(eq(clientSessions.tokenHash, sha256(token)));
}

export async function getClientPortalSessionContext(
  token: string | undefined,
  db: UnityDb = getDb(),
) {
  if (!token) return null;
  const [row] = await db
    .select({
      activeClientId: clientSessions.activeClientId,
      userId: clientUsers.id,
      email: clientUsers.email,
      fullName: clientUsers.fullName,
      status: clientUsers.status,
    })
    .from(clientSessions)
    .innerJoin(clientUsers, eq(clientSessions.clientUserId, clientUsers.id))
    .where(
      and(eq(clientSessions.tokenHash, sha256(token)), gt(clientSessions.expiresAt, new Date())),
    )
    .limit(1);

  if (!row || row.status !== "Active" || !row.activeClientId) return null;

  const memberships = await db
    .select({
      clientId: clientMemberships.clientId,
      role: clientMemberships.role,
      companyName: clients.companyName,
    })
    .from(clientMemberships)
    .innerJoin(clients, eq(clientMemberships.clientId, clients.id))
    .where(eq(clientMemberships.clientUserId, row.userId))
    .orderBy(asc(clients.companyName));

  const activeMembership = memberships.find((m) => m.clientId === row.activeClientId);
  if (!activeMembership) return null;

  return {
    user: {
      id: row.userId,
      email: row.email,
      fullName: row.fullName,
      status: row.status,
    },
    activeClient: {
      id: activeMembership.clientId,
      companyName: activeMembership.companyName,
      role: activeMembership.role,
    },
    memberships,
  };
}

export async function switchClientPortalOrganization(
  token: string,
  clientId: string,
  db: UnityDb = getDb(),
) {
  const tokenHash = sha256(token);
  const [sess] = await db
    .select({
      clientUserId: clientSessions.clientUserId,
      userStatus: clientUsers.status,
    })
    .from(clientSessions)
    .innerJoin(clientUsers, eq(clientSessions.clientUserId, clientUsers.id))
    .where(and(eq(clientSessions.tokenHash, tokenHash), gt(clientSessions.expiresAt, new Date())))
    .limit(1);

  if (!sess || sess.userStatus !== "Active") {
    throw new Error("Unauthorized");
  }

  const [membership] = await db
    .select({ clientId: clientMemberships.clientId })
    .from(clientMemberships)
    .where(
      and(
        eq(clientMemberships.clientUserId, sess.clientUserId),
        eq(clientMemberships.clientId, clientId),
      ),
    )
    .limit(1);

  if (!membership) {
    throw new Error("Forbidden: not a member of the requested client organization.");
  }

  await db
    .update(clientSessions)
    .set({ activeClientId: clientId })
    .where(eq(clientSessions.tokenHash, tokenHash));

  return getClientPortalSessionContext(token, db);
}

/** Strict tenant-scoped read projection for Client Portal (zero internal notes or admin fields). */
export async function getClientPortalSummary(clientId: string, db: UnityDb = getDb()) {
  const [projRows, invRows, ticketRows, delivRows, contractRows, proposalRows] = await Promise.all([
    db
      .select({
        id: projects.id,
        referenceCode: projects.referenceCode,
        name: projects.name,
        status: projects.status,
        health: projects.health,
        targetDate: projects.targetDate,
      })
      .from(projects)
      .where(eq(projects.clientId, clientId)),
    db
      .select({
        id: invoices.id,
        referenceCode: invoices.referenceCode,
        title: invoices.title,
        status: invoices.status,
        currency: invoices.currency,
        subtotalCents: invoices.subtotalCents,
        discountCents: invoices.discountCents,
        taxRateBps: invoices.taxRateBps,
        taxCents: invoices.taxCents,
        totalCents: invoices.totalCents,
        paidCents: invoices.paidCents,
        issueDate: invoices.issueDate,
        dueDate: invoices.dueDate,
        paymentTerms: invoices.paymentTerms,
      })
      .from(invoices)
      .where(and(eq(invoices.clientId, clientId), ne(invoices.status, "Draft")))
      .orderBy(desc(invoices.createdAt)),
    db
      .select({
        id: supportTickets.id,
        referenceCode: supportTickets.referenceCode,
        subject: supportTickets.subject,
        status: supportTickets.status,
        priority: supportTickets.priority,
        updatedAt: supportTickets.updatedAt,
      })
      .from(supportTickets)
      .where(eq(supportTickets.clientId, clientId))
      .orderBy(desc(supportTickets.updatedAt)),
    db
      .select({
        id: projectDeliverables.id,
        projectId: projectDeliverables.projectId,
        title: projectDeliverables.title,
        description: projectDeliverables.description,
        versionLabel: projectDeliverables.versionLabel,
        status: projectDeliverables.status,
        feedback: projectDeliverables.feedback,
        approvedAt: projectDeliverables.approvedAt,
      })
      .from(projectDeliverables)
      .innerJoin(projects, eq(projectDeliverables.projectId, projects.id))
      .where(and(eq(projects.clientId, clientId), eq(projectDeliverables.clientVisible, true)))
      .orderBy(desc(projectDeliverables.updatedAt)),
    db
      .select({
        id: contracts.id,
        title: contracts.title,
        category: contracts.category,
        status: contracts.status,
        currency: contracts.currency,
        contractAmountUsd: contracts.contractAmountUsd,
        paymentTerms: contracts.paymentTerms,
        startDate: contracts.startDate,
        sentAt: contracts.sentAt,
        signedAt: contracts.signedAt,
        canDownload: sql<boolean>`${contracts.status} = 'Signed' and ${contracts.signedPdfStorageKey} ~ '^[a-f0-9]{64}$'`,
        expiresAt: contracts.expiresAt,
      })
      .from(contracts)
      .where(
        and(
          eq(contracts.clientId, clientId),
          inArray(contracts.status, ["Sent", "Viewed", "Awaiting Signature", "Signed"]),
        ),
      )
      .orderBy(desc(contracts.updatedAt)),
    db
      .select({
        id: proposals.id,
        referenceCode: proposals.referenceCode,
        title: proposals.title,
        status: proposals.status,
        currency: proposals.currency,
        totalCents: proposals.totalCents,
        validUntil: proposals.validUntil,
        paymentSchedule: proposals.paymentSchedule,
        scopeSummary: proposals.scopeSummary,
        sentAt: proposals.sentAt,
        decidedAt: proposals.decidedAt,
      })
      .from(proposals)
      .where(and(eq(proposals.clientId, clientId), inArray(proposals.status, ["Sent", "Accepted"])))
      .orderBy(desc(proposals.updatedAt)),
  ]);

  return {
    projects: projRows,
    invoices: invRows,
    tickets: ticketRows,
    deliverables: delivRows,
    contracts: contractRows,
    proposals: proposalRows.map(({ decidedAt, ...rest }) => ({
      ...rest,
      acceptedAt: rest.status === "Accepted" ? decidedAt : null,
    })),
  };
}

export async function getClientPortalInvoiceDetail(
  clientId: string,
  invoiceId: string,
  db: UnityDb = getDb(),
) {
  const [invoice] = await db
    .select({
      id: invoices.id,
      referenceCode: invoices.referenceCode,
      title: invoices.title,
      status: invoices.status,
      currency: invoices.currency,
      subtotalCents: invoices.subtotalCents,
      discountCents: invoices.discountCents,
      taxRateBps: invoices.taxRateBps,
      taxCents: invoices.taxCents,
      totalCents: invoices.totalCents,
      paidCents: invoices.paidCents,
      issueDate: invoices.issueDate,
      dueDate: invoices.dueDate,
      paymentTerms: invoices.paymentTerms,
    })
    .from(invoices)
    .where(
      and(
        eq(invoices.id, invoiceId),
        eq(invoices.clientId, clientId),
        ne(invoices.status, "Draft"),
      ),
    )
    .limit(1);

  if (!invoice) return null;

  const [items, paymentRows] = await Promise.all([
    db
      .select({
        id: invoiceItems.id,
        sortOrder: invoiceItems.sortOrder,
        description: invoiceItems.description,
        quantity: invoiceItems.quantity,
        unitPriceCents: invoiceItems.unitPriceCents,
        lineTotalCents: invoiceItems.lineTotalCents,
      })
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, invoice.id))
      .orderBy(asc(invoiceItems.sortOrder)),
    db
      .select({
        id: payments.id,
        referenceCode: payments.referenceCode,
        currency: payments.currency,
        amountCents: payments.amountCents,
        method: payments.method,
        status: payments.status,
        receivedAt: payments.receivedAt,
      })
      .from(payments)
      .where(eq(payments.invoiceId, invoice.id))
      .orderBy(desc(payments.receivedAt)),
  ]);

  return { invoice, items, payments: paymentRows };
}

export async function reviewClientPortalDeliverable(
  input: {
    clientId: string;
    clientUserId: string;
    deliverableId: string;
    decision: "Approved" | "Changes Requested";
    feedback?: string;
  },
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: projectDeliverables.id,
        status: projectDeliverables.status,
        feedback: projectDeliverables.feedback,
      })
      .from(projectDeliverables)
      .innerJoin(projects, eq(projectDeliverables.projectId, projects.id))
      .where(
        and(
          eq(projectDeliverables.id, input.deliverableId),
          eq(projects.clientId, input.clientId),
          eq(projectDeliverables.clientVisible, true),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new Error("Deliverable not found");
    }

    if (existing.status !== "Submitted" && existing.status !== "In Review") {
      throw new Error(`Deliverable cannot be reviewed in status "${existing.status}"`);
    }

    const now = new Date();
    const nextFeedback = input.feedback !== undefined ? input.feedback.trim() : existing.feedback;

    const [updated] = await tx
      .update(projectDeliverables)
      .set({
        status: input.decision,
        feedback: nextFeedback,
        approvedBy: input.decision === "Approved" ? `client:${input.clientUserId}` : "",
        approvedAt: input.decision === "Approved" ? now : null,
        updatedAt: now,
      })
      .where(eq(projectDeliverables.id, existing.id))
      .returning({
        id: projectDeliverables.id,
        projectId: projectDeliverables.projectId,
        title: projectDeliverables.title,
        description: projectDeliverables.description,
        versionLabel: projectDeliverables.versionLabel,
        status: projectDeliverables.status,
        feedback: projectDeliverables.feedback,
        approvedBy: projectDeliverables.approvedBy,
        approvedAt: projectDeliverables.approvedAt,
      });

    if (!updated) throw new Error("Failed to update deliverable");
    return updated;
  });
}

export async function getClientPortalTicketDetail(
  clientId: string,
  ticketId: string,
  db: UnityDb = getDb(),
) {
  const [ticket] = await db
    .select({
      id: supportTickets.id,
      referenceCode: supportTickets.referenceCode,
      clientId: supportTickets.clientId,
      projectId: supportTickets.projectId,
      subject: supportTickets.subject,
      description: supportTickets.description,
      category: supportTickets.category,
      priority: supportTickets.priority,
      status: supportTickets.status,
      resolvedAt: supportTickets.resolvedAt,
      closedAt: supportTickets.closedAt,
      createdAt: supportTickets.createdAt,
      updatedAt: supportTickets.updatedAt,
    })
    .from(supportTickets)
    .where(and(eq(supportTickets.id, ticketId), eq(supportTickets.clientId, clientId)))
    .limit(1);

  if (!ticket) return null;

  const messages = await db
    .select({
      id: ticketMessages.id,
      ticketId: ticketMessages.ticketId,
      authorType: ticketMessages.authorType,
      authorName: ticketMessages.authorName,
      body: ticketMessages.body,
      createdAt: ticketMessages.createdAt,
    })
    .from(ticketMessages)
    .where(and(eq(ticketMessages.ticketId, ticketId), eq(ticketMessages.isInternalNote, false)))
    .orderBy(asc(ticketMessages.createdAt));

  return { ticket, messages };
}

export async function createClientPortalTicket(
  clientId: string,
  input: {
    projectId?: string | null;
    subject: string;
    description?: string;
    category?: string;
    priority?: string;
  },
  db: UnityDb = getDb(),
) {
  if (input.projectId) {
    const [proj] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, input.projectId), eq(projects.clientId, clientId)))
      .limit(1);
    if (!proj) {
      throw new Error("Project not found for this client organization.");
    }
  }

  const id = `tkt-${randomUUID().slice(0, 12)}`;
  const referenceCode = await nextTicketRef(db);
  const priority = input.priority ?? "Medium";
  const slaDueAt = computeSlaDueAt(priority);
  const [created] = await db
    .insert(supportTickets)
    .values({
      id,
      referenceCode,
      clientId,
      projectId: input.projectId ?? null,
      subject: input.subject.trim(),
      description: input.description?.trim() ?? "",
      category: input.category ?? "General",
      priority,
      status: "Open",
      assignedUserId: null,
      slaDueAt,
    })
    .returning({
      id: supportTickets.id,
      referenceCode: supportTickets.referenceCode,
      clientId: supportTickets.clientId,
      projectId: supportTickets.projectId,
      subject: supportTickets.subject,
      description: supportTickets.description,
      category: supportTickets.category,
      priority: supportTickets.priority,
      status: supportTickets.status,
      slaDueAt: supportTickets.slaDueAt,
      createdAt: supportTickets.createdAt,
      updatedAt: supportTickets.updatedAt,
    });

  if (!created) throw new Error("Failed to create support ticket");
  return created;
}

export async function addClientPortalTicketReply(
  clientId: string,
  clientUserId: string,
  authorName: string,
  ticketId: string,
  body: string,
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    const [ticket] = await tx
      .select()
      .from(supportTickets)
      .where(and(eq(supportTickets.id, ticketId), eq(supportTickets.clientId, clientId)))
      .limit(1)
      .for("update");

    if (!ticket) {
      throw new Error("Ticket not found");
    }
    if (ticket.status === "Closed") {
      throw new Error("Cannot reply to a closed ticket.");
    }

    const [message] = await tx
      .insert(ticketMessages)
      .values({
        ticketId: ticket.id,
        authorType: "client",
        authorId: clientUserId,
        authorName,
        body: body.trim(),
        isInternalNote: false,
      })
      .returning({
        id: ticketMessages.id,
        ticketId: ticketMessages.ticketId,
        authorType: ticketMessages.authorType,
        authorName: ticketMessages.authorName,
        body: ticketMessages.body,
        createdAt: ticketMessages.createdAt,
      });

    if (!message) throw new Error("Failed to add ticket reply");

    const now = new Date();
    const shouldReopen = ticket.status === "Waiting for Customer" || ticket.status === "Resolved";
    const [updatedTicket] = await tx
      .update(supportTickets)
      .set({
        ...(shouldReopen
          ? { status: "In Progress", resolvedAt: null, version: sql`${supportTickets.version} + 1` }
          : {}),
        updatedAt: now,
      })
      .where(eq(supportTickets.id, ticket.id))
      .returning({
        id: supportTickets.id,
        referenceCode: supportTickets.referenceCode,
        status: supportTickets.status,
        updatedAt: supportTickets.updatedAt,
      });

    return { message, ticket: updatedTicket };
  });
}

export async function listClientPortalUsers(db: UnityDb = getDb()) {
  const [userRows, membershipRows] = await Promise.all([
    db
      .select({
        id: clientUsers.id,
        email: clientUsers.email,
        fullName: clientUsers.fullName,
        status: clientUsers.status,
        lastLoginAt: clientUsers.lastLoginAt,
        createdAt: clientUsers.createdAt,
        updatedAt: clientUsers.updatedAt,
      })
      .from(clientUsers)
      .orderBy(desc(clientUsers.createdAt)),
    db
      .select({
        id: clientMemberships.id,
        clientUserId: clientMemberships.clientUserId,
        clientId: clientMemberships.clientId,
        companyName: clients.companyName,
        role: clientMemberships.role,
        createdAt: clientMemberships.createdAt,
      })
      .from(clientMemberships)
      .innerJoin(clients, eq(clientMemberships.clientId, clients.id))
      .orderBy(asc(clients.companyName)),
  ]);

  const byUser = new Map<string, typeof membershipRows>();
  for (const m of membershipRows) {
    const list = byUser.get(m.clientUserId) ?? [];
    list.push(m);
    byUser.set(m.clientUserId, list);
  }

  return userRows.map((u) => ({
    ...u,
    memberships: byUser.get(u.id) ?? [],
  }));
}

export async function addClientMembership(
  input: {
    clientUserId: string;
    clientId: string;
    role?: ClientPortalRole;
  },
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    const [user] = await tx
      .select({ id: clientUsers.id })
      .from(clientUsers)
      .where(eq(clientUsers.id, input.clientUserId))
      .limit(1);
    if (!user) {
      throw new Error("Portal user not found.");
    }

    const [client] = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(eq(clients.id, input.clientId))
      .limit(1);
    if (!client) {
      throw new Error("Client organization not found.");
    }

    const [existing] = await tx
      .select({ id: clientMemberships.id })
      .from(clientMemberships)
      .where(
        and(
          eq(clientMemberships.clientUserId, input.clientUserId),
          eq(clientMemberships.clientId, input.clientId),
        ),
      )
      .limit(1);
    if (existing) {
      throw new Error("User is already a member of this client organization.");
    }

    const [membership] = await tx
      .insert(clientMemberships)
      .values({
        clientUserId: input.clientUserId,
        clientId: input.clientId,
        role: input.role ?? "Client User",
      })
      .returning();
    if (!membership) throw new Error("Failed to add client membership");
    return membership;
  });
}

export async function removeClientMembership(
  input: { clientUserId: string; clientId: string },
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    const [deleted] = await tx
      .delete(clientMemberships)
      .where(
        and(
          eq(clientMemberships.clientUserId, input.clientUserId),
          eq(clientMemberships.clientId, input.clientId),
        ),
      )
      .returning();
    if (!deleted) {
      throw new Error("Client membership not found.");
    }

    const remaining = await tx
      .select({
        id: clientMemberships.id,
        clientId: clientMemberships.clientId,
        role: clientMemberships.role,
      })
      .from(clientMemberships)
      .where(eq(clientMemberships.clientUserId, input.clientUserId))
      .orderBy(asc(clientMemberships.createdAt));

    if (remaining.length > 0) {
      await tx
        .update(clientSessions)
        .set({ activeClientId: remaining[0]!.clientId })
        .where(
          and(
            eq(clientSessions.clientUserId, input.clientUserId),
            eq(clientSessions.activeClientId, input.clientId),
          ),
        );
    } else {
      await tx.delete(clientSessions).where(eq(clientSessions.clientUserId, input.clientUserId));
    }

    return { removed: true, remainingMemberships: remaining };
  });
}

export async function updateClientPortalUserStatus(
  input: { clientUserId: string; status: ClientPortalUserStatus },
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(clientUsers)
      .set({ status: input.status, updatedAt: new Date() })
      .where(eq(clientUsers.id, input.clientUserId))
      .returning({
        id: clientUsers.id,
        email: clientUsers.email,
        fullName: clientUsers.fullName,
        status: clientUsers.status,
      });
    if (!updated) {
      throw new Error("Portal user not found.");
    }

    if (input.status !== "Active") {
      await tx.delete(clientSessions).where(eq(clientSessions.clientUserId, input.clientUserId));
    }

    return updated;
  });
}

export async function resetClientPortalUserPassword(
  input: { clientUserId: string; newPassword: string },
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(clientUsers)
      .set({ passwordHash: hashPassword(input.newPassword), updatedAt: new Date() })
      .where(eq(clientUsers.id, input.clientUserId))
      .returning({
        id: clientUsers.id,
        email: clientUsers.email,
        fullName: clientUsers.fullName,
        status: clientUsers.status,
      });
    if (!updated) {
      throw new Error("Portal user not found.");
    }

    await tx.delete(clientSessions).where(eq(clientSessions.clientUserId, input.clientUserId));

    return updated;
  });
}

export async function listPortalAdminClients(db: UnityDb = getDb()) {
  return db
    .select({
      id: clients.id,
      companyName: clients.companyName,
      status: clients.status,
      email: clients.email,
    })
    .from(clients)
    .orderBy(asc(clients.companyName));
}

export async function findClientSignedArtifact(
  clientId: string,
  contractId: string,
  db: UnityDb = getDb(),
) {
  const [row] = await db
    .select({ key: contracts.signedPdfStorageKey })
    .from(contracts)
    .where(
      and(
        eq(contracts.clientId, clientId),
        eq(contracts.id, contractId),
        eq(contracts.status, "Signed"),
      ),
    )
    .limit(1);
  return row?.key;
}

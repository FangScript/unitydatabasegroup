import { createServerFn } from "@tanstack/react-start";
import { deleteCookie, getCookie, getRequestHeader, setCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { hasPermission, type Permission } from "./rbac";

const CLIENT_SESSION_COOKIE = "unity_client_session";
const ADMIN_SESSION_COOKIE = "unity_admin_session";

const LOGIN_RATE_WINDOW_MS = 1000 * 60 * 15;
const MAX_LOGIN_FAILED_ATTEMPTS = 10;
const TICKET_RATE_WINDOW_MS = 1000 * 60 * 10;
const MAX_TICKET_REQUESTS = 15;
const MAX_RATE_ENTRIES = 5000;

const portalLoginFailureMap = new Map<string, number[]>();
const portalTicketRateMap = new Map<string, number[]>();

function pruneRateMap(map: Map<string, number[]>, windowMs: number, now: number) {
  if (map.size < MAX_RATE_ENTRIES) return;
  const cutoff = now - windowMs;
  for (const [k, timestamps] of map.entries()) {
    const fresh = timestamps.filter((ts) => ts > cutoff);
    if (fresh.length === 0) map.delete(k);
    else map.set(k, fresh);
  }
  if (map.size >= MAX_RATE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

function isPortalLoginRateLimited(emailKey: string): boolean {
  const now = Date.now();
  const cutoff = now - LOGIN_RATE_WINDOW_MS;
  const recent = (portalLoginFailureMap.get(emailKey) ?? []).filter((ts) => ts > cutoff);
  if (recent.length === 0) {
    portalLoginFailureMap.delete(emailKey);
    return false;
  }
  portalLoginFailureMap.set(emailKey, recent);
  return recent.length >= MAX_LOGIN_FAILED_ATTEMPTS;
}

function recordPortalLoginFailure(emailKey: string): void {
  const now = Date.now();
  pruneRateMap(portalLoginFailureMap, LOGIN_RATE_WINDOW_MS, now);
  const cutoff = now - LOGIN_RATE_WINDOW_MS;
  const recent = (portalLoginFailureMap.get(emailKey) ?? []).filter((ts) => ts > cutoff);
  recent.push(now);
  portalLoginFailureMap.set(emailKey, recent);
}

function clearPortalLoginFailures(emailKey: string): void {
  portalLoginFailureMap.delete(emailKey);
}

function enforceTicketRateLimit(clientUserId: string): void {
  const now = Date.now();
  pruneRateMap(portalTicketRateMap, TICKET_RATE_WINDOW_MS, now);
  const cutoff = now - TICKET_RATE_WINDOW_MS;
  const recent = (portalTicketRateMap.get(clientUserId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= MAX_TICKET_REQUESTS) {
    portalTicketRateMap.set(clientUserId, recent);
    throw new Error("Too many support requests. Please wait a few minutes and try again.");
  }
  recent.push(now);
  portalTicketRateMap.set(clientUserId, recent);
}

function readCookieFromHeader(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function readSessionCookie(name: string): string | undefined {
  const direct = typeof getCookie === "function" ? getCookie(name) : undefined;
  if (direct) return direct;
  if (typeof getRequestHeader === "function") {
    return readCookieFromHeader(getRequestHeader("cookie"), name);
  }
  return undefined;
}

function requireDatabaseConfigured() {
  if (!process.env["DATABASE_URL"]?.trim()) {
    throw new Error("PostgreSQL DATABASE_URL is required");
  }
}

async function requireClientPortalSession() {
  requireDatabaseConfigured();
  const token = readSessionCookie(CLIENT_SESSION_COOKIE);
  if (!token) throw new Error("Unauthorized");
  const { getClientPortalSessionContext } =
    await import("../db/repositories/client-portal.repository");
  const context = await getClientPortalSessionContext(token);
  if (!context) throw new Error("Unauthorized");
  return { token, ...context };
}

async function requirePortalAdminSession(permission: Permission) {
  requireDatabaseConfigured();
  const token = readSessionCookie(ADMIN_SESSION_COOKIE);
  if (!token) throw new Error("Unauthorized");
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(token);
  if (!session) throw new Error("Unauthorized");
  if (!hasPermission(session.role, permission)) {
    throw new Error(`Forbidden: requires ${permission}`);
  }
  return session;
}

async function insertPortalAudit(
  actorUserId: string | null,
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

function normalizeNullableId(val: string | null | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

const PortalLoginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(256),
});

const SwitchPortalClientSchema = z.object({
  clientId: z.string().trim().min(1).max(128),
});

const PortalTicketDetailSchema = z.object({
  ticketId: z.string().trim().min(1).max(128),
});

const PortalInvoiceDetailSchema = z.object({
  invoiceId: z.string().trim().min(1).max(128),
});

const ReviewPortalDeliverableSchema = z.object({
  deliverableId: z.string().trim().min(1).max(128),
  decision: z.enum(["Approved", "Changes Requested"]),
  feedback: z.string().max(2000).optional(),
});

const CreatePortalTicketSchema = z.object({
  subject: z.string().trim().min(1, "Ticket subject is required").max(255),
  description: z.string().max(4000).optional(),
  category: z.string().trim().min(1).max(48).optional(),
  priority: z.enum(["Low", "Medium", "High", "Urgent", "Critical"]).optional(),
  projectId: z.string().max(128).nullable().optional(),
});

const ReplyPortalTicketSchema = z.object({
  ticketId: z.string().trim().min(1).max(128),
  body: z.string().trim().min(1, "Reply message cannot be empty").max(4000),
});

const PortalAdminWorkspaceSchema = z.object({});

const CreatePortalAdminUserSchema = z.object({
  email: z.string().trim().email("Valid email is required").max(255),
  fullName: z.string().trim().min(1, "Full name is required").max(200),
  password: z.string().min(12, "Password must be at least 12 characters").max(256),
  clientId: z.string().trim().min(1, "Client organization is required").max(128),
  role: z.enum(["Client Administrator", "Client User"]).default("Client User"),
});

const AddPortalMembershipSchema = z.object({
  clientUserId: z.string().trim().min(1).max(128),
  clientId: z.string().trim().min(1).max(128),
  role: z.enum(["Client Administrator", "Client User"]).default("Client User"),
});

const RemovePortalMembershipSchema = z.object({
  clientUserId: z.string().trim().min(1).max(128),
  clientId: z.string().trim().min(1).max(128),
});

const UpdatePortalUserStatusSchema = z.object({
  clientUserId: z.string().trim().min(1).max(128),
  status: z.enum(["Active", "Invited", "Suspended"]),
});

const ResetPortalUserPasswordSchema = z.object({
  clientUserId: z.string().trim().min(1).max(128),
  newPassword: z.string().min(12, "Password must be at least 12 characters").max(256),
});

// ============================================================================
// Customer Portal Endpoints (unity_client_session ONLY)
// ============================================================================

export const getPortalSessionFn = createServerFn({ method: "GET" }).handler(async () => {
  if (!process.env["DATABASE_URL"]?.trim()) {
    return { authenticated: false as const };
  }
  const token = readSessionCookie(CLIENT_SESSION_COOKIE);
  if (!token) {
    return { authenticated: false as const };
  }
  const { getClientPortalSessionContext } =
    await import("../db/repositories/client-portal.repository");
  const context = await getClientPortalSessionContext(token);
  if (!context) {
    return { authenticated: false as const };
  }
  return {
    authenticated: true as const,
    user: context.user,
    activeClient: context.activeClient,
    memberships: context.memberships,
  };
});

export const loginClientPortalFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof PortalLoginSchema>) => PortalLoginSchema.parse(data))
  .handler(async ({ data }) => {
    requireDatabaseConfigured();
    const normalizedEmail = data.email.trim().toLowerCase();
    if (isPortalLoginRateLimited(normalizedEmail)) {
      return {
        ok: false as const,
        error: "Too many failed login attempts. Please try again in 15 minutes.",
      };
    }

    const { createClientSession } = await import("../db/repositories/client-portal.repository");
    const session = await createClientSession(normalizedEmail, data.password);
    if (!session) {
      recordPortalLoginFailure(normalizedEmail);
      return {
        ok: false as const,
        error: "Invalid email or password.",
      };
    }

    clearPortalLoginFailures(normalizedEmail);
    const { shouldUseSecureCookies } = await import("./env.server");
    setCookie(CLIENT_SESSION_COOKIE, session.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: shouldUseSecureCookies(),
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return {
      ok: true as const,
      user: session.user,
      activeClientId: session.activeClientId,
      role: session.role,
    };
  });

export const logoutClientPortalFn = createServerFn({ method: "POST" }).handler(async () => {
  const token = readSessionCookie(CLIENT_SESSION_COOKIE);
  if (token && process.env["DATABASE_URL"]?.trim()) {
    const { revokeClientSession } = await import("../db/repositories/client-portal.repository");
    await revokeClientSession(token);
  }
  deleteCookie(CLIENT_SESSION_COOKIE, { path: "/" });
  return { ok: true as const };
});

export const switchPortalClientFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof SwitchPortalClientSchema>) =>
    SwitchPortalClientSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const { token } = await requireClientPortalSession();
    const { switchClientPortalOrganization } =
      await import("../db/repositories/client-portal.repository");
    const updated = await switchClientPortalOrganization(token, data.clientId);
    if (!updated) throw new Error("Unauthorized");
    return {
      ok: true as const,
      user: updated.user,
      activeClient: updated.activeClient,
      memberships: updated.memberships,
    };
  });

export const getPortalDashboardFn = createServerFn({ method: "GET" }).handler(async () => {
  const session = await requireClientPortalSession();
  const { getClientPortalSummary } = await import("../db/repositories/client-portal.repository");
  const summary = await getClientPortalSummary(session.activeClient.id);
  return {
    ok: true as const,
    activeClient: session.activeClient,
    summary,
  };
});

export const getPortalInvoiceDetailFn = createServerFn({ method: "GET" })
  .validator((data: z.input<typeof PortalInvoiceDetailSchema>) =>
    PortalInvoiceDetailSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireClientPortalSession();
    const { getClientPortalInvoiceDetail } =
      await import("../db/repositories/client-portal.repository");
    const detail = await getClientPortalInvoiceDetail(session.activeClient.id, data.invoiceId);
    if (!detail) {
      throw new Error("Invoice not found");
    }
    return { ok: true as const, ...detail };
  });

export const reviewPortalDeliverableFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof ReviewPortalDeliverableSchema>) =>
    ReviewPortalDeliverableSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireClientPortalSession();
    if (session.activeClient.role !== "Client Administrator") {
      throw new Error("Forbidden: requires Client Administrator role to review deliverables.");
    }
    const { reviewClientPortalDeliverable } =
      await import("../db/repositories/client-portal.repository");
    const deliverable = await reviewClientPortalDeliverable({
      clientId: session.activeClient.id,
      clientUserId: session.user.id,
      deliverableId: data.deliverableId,
      decision: data.decision,
      ...(data.feedback !== undefined ? { feedback: data.feedback } : {}),
    });
    await insertPortalAudit(
      null,
      "portal_deliverable.reviewed",
      "project_deliverables",
      deliverable.id,
      {
        clientUserId: session.user.id,
        clientEmail: session.user.email,
        clientId: session.activeClient.id,
        deliverableId: deliverable.id,
        status: deliverable.status,
        feedback: deliverable.feedback,
      },
    );
    return { ok: true as const, deliverable };
  });

export const getPortalTicketDetailFn = createServerFn({ method: "GET" })
  .validator((data: z.input<typeof PortalTicketDetailSchema>) =>
    PortalTicketDetailSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireClientPortalSession();
    const { getClientPortalTicketDetail } =
      await import("../db/repositories/client-portal.repository");
    const detail = await getClientPortalTicketDetail(session.activeClient.id, data.ticketId);
    if (!detail) {
      throw new Error("Ticket not found");
    }
    return { ok: true as const, ...detail };
  });

export const createPortalTicketFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof CreatePortalTicketSchema>) =>
    CreatePortalTicketSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireClientPortalSession();
    enforceTicketRateLimit(session.user.id);
    const { createClientPortalTicket } =
      await import("../db/repositories/client-portal.repository");
    const ticket = await createClientPortalTicket(session.activeClient.id, {
      projectId: normalizeNullableId(data.projectId),
      subject: data.subject,
      description: data.description ?? "",
      category: data.category ?? "General",
      priority: data.priority ?? "Medium",
    });
    return { ok: true as const, ticket };
  });

export const replyPortalTicketFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof ReplyPortalTicketSchema>) => ReplyPortalTicketSchema.parse(data))
  .handler(async ({ data }) => {
    const session = await requireClientPortalSession();
    enforceTicketRateLimit(session.user.id);
    const { addClientPortalTicketReply } =
      await import("../db/repositories/client-portal.repository");
    const result = await addClientPortalTicketReply(
      session.activeClient.id,
      session.user.id,
      session.user.fullName,
      data.ticketId,
      data.body,
    );
    return { ok: true as const, ...result };
  });

// ============================================================================
// Admin Portal Management Endpoints (unity_admin_session ONLY)
// ============================================================================

export const listPortalAdminWorkspaceFn = createServerFn({ method: "GET" })
  .validator((data?: z.input<typeof PortalAdminWorkspaceSchema>) =>
    PortalAdminWorkspaceSchema.parse(data ?? {}),
  )
  .handler(async () => {
    const session = await requirePortalAdminSession("users:read");
    const { listClientPortalUsers, listPortalAdminClients } =
      await import("../db/repositories/client-portal.repository");
    const [users, clients] = await Promise.all([listClientPortalUsers(), listPortalAdminClients()]);
    return {
      ok: true as const,
      canManage: hasPermission(session.role, "users:manage"),
      users,
      clients,
    };
  });

export const createPortalAdminUserFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof CreatePortalAdminUserSchema>) =>
    CreatePortalAdminUserSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requirePortalAdminSession("users:manage");
    const { createClientPortalUser } = await import("../db/repositories/client-portal.repository");
    const user = await createClientPortalUser({
      email: data.email,
      fullName: data.fullName,
      password: data.password,
      clientId: data.clientId,
      role: data.role,
    });
    await insertPortalAudit(session.userId, "portal_user.created", "client_users", user.id, {
      email: user.email,
      clientId: data.clientId,
      role: data.role,
    });
    return { ok: true as const, user };
  });

export const addPortalMembershipFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof AddPortalMembershipSchema>) =>
    AddPortalMembershipSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requirePortalAdminSession("users:manage");
    const { addClientMembership } = await import("../db/repositories/client-portal.repository");
    const membership = await addClientMembership({
      clientUserId: data.clientUserId,
      clientId: data.clientId,
      role: data.role,
    });
    await insertPortalAudit(
      session.userId,
      "portal_membership.added",
      "client_memberships",
      membership.id,
      {
        clientUserId: data.clientUserId,
        clientId: data.clientId,
        role: data.role,
      },
    );
    return { ok: true as const, membership };
  });

export const removePortalMembershipFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof RemovePortalMembershipSchema>) =>
    RemovePortalMembershipSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requirePortalAdminSession("users:manage");
    const { removeClientMembership } = await import("../db/repositories/client-portal.repository");
    const res = await removeClientMembership({
      clientUserId: data.clientUserId,
      clientId: data.clientId,
    });
    await insertPortalAudit(
      session.userId,
      "portal_membership.removed",
      "client_memberships",
      `${data.clientUserId}:${data.clientId}`,
      {
        clientUserId: data.clientUserId,
        clientId: data.clientId,
        remainingCount: res.remainingMemberships.length,
      },
    );
    return { ok: true as const, ...res };
  });

export const updatePortalUserStatusFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof UpdatePortalUserStatusSchema>) =>
    UpdatePortalUserStatusSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requirePortalAdminSession("users:manage");
    const { updateClientPortalUserStatus } =
      await import("../db/repositories/client-portal.repository");
    const user = await updateClientPortalUserStatus({
      clientUserId: data.clientUserId,
      status: data.status,
    });
    await insertPortalAudit(session.userId, "portal_user.status_updated", "client_users", user.id, {
      status: data.status,
    });
    return { ok: true as const, user };
  });

export const resetPortalUserPasswordFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof ResetPortalUserPasswordSchema>) =>
    ResetPortalUserPasswordSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requirePortalAdminSession("users:manage");
    const { resetClientPortalUserPassword } =
      await import("../db/repositories/client-portal.repository");
    const user = await resetClientPortalUserPassword({
      clientUserId: data.clientUserId,
      newPassword: data.newPassword,
    });
    await insertPortalAudit(session.userId, "portal_user.password_reset", "client_users", user.id, {
      email: user.email,
    });
    return { ok: true as const, user };
  });

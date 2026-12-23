import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, isNull, ne } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  adminSessions,
  adminUsers,
  auditLogs,
  passwordResetTokens,
  userInvitations,
} from "../schema";

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const RATE_LIMIT_WINDOW_MS = 1000 * 60 * 15; // 15 minutes
const MAX_FAILED_ATTEMPTS = 5;

const failedAttempts = new Map<string, { count: number; resetAt: number }>();

/** Hash a password using scrypt with a 16-byte random salt. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

/** Verify a plaintext password against a stored scrypt hash in constant time. */
export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  const expected = Buffer.from(hexDigest, "hex");
  const actual = scryptSync(password, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry) return false;
  if (now > entry.resetAt) {
    failedAttempts.delete(key);
    return false;
  }
  return entry.count >= MAX_FAILED_ATTEMPTS;
}

function recordFailedAttempt(key: string): void {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    failedAttempts.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearRateLimit(key: string): void {
  failedAttempts.delete(key);
}

/**
 * Authenticate an admin user against PostgreSQL, enforcing rate limiting and
 * creating a revocable server-side session without exposing account existence.
 */
export async function authenticateAdmin(
  email: string,
  password: string,
  meta: { ipAddress?: string; userAgent?: string } = {},
  db: UnityDb = getDb(),
): Promise<
  { ok: true; token: string; userId: string; email: string } | { ok: false; error: string }
> {
  const normalizedEmail = email.trim().toLowerCase();
  const rateKey = `${normalizedEmail}|${meta.ipAddress ?? "unknown"}`;

  if (isRateLimited(rateKey)) {
    await db.insert(auditLogs).values({
      action: "auth.rate_limited",
      entityType: "admin_users",
      metadata: { ipAddress: meta.ipAddress ?? "" },
    });
    return { ok: false, error: "Too many login attempts. Please try again later." };
  }

  const [user] = await db
    .select()
    .from(adminUsers)
    .where(eq(adminUsers.email, normalizedEmail))
    .limit(1);

  if (!user || user.status !== "Active" || !verifyPassword(password, user.passwordHash)) {
    recordFailedAttempt(rateKey);
    await db.insert(auditLogs).values({
      actorUserId: user?.id ?? null,
      action: "auth.login_failed",
      entityType: "admin_users",
      entityId: user?.id ?? "",
      metadata: { ipAddress: meta.ipAddress ?? "" },
    });
    return { ok: false, error: "Invalid email or password." };
  }

  clearRateLimit(rateKey);
  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  await db.transaction(async (tx) => {
    await tx.insert(adminSessions).values({
      userId: user.id,
      tokenHash,
      ipAddress: meta.ipAddress ?? "",
      userAgent: meta.userAgent ?? "",
      expiresAt,
    });
    await tx
      .update(adminUsers)
      .set({ lastLoginAt: now, updatedAt: now })
      .where(eq(adminUsers.id, user.id));
    await tx.insert(auditLogs).values({
      actorUserId: user.id,
      action: "auth.login_success",
      entityType: "admin_users",
      entityId: user.id,
      metadata: { ipAddress: meta.ipAddress ?? "" },
    });
  });

  return { ok: true, token: rawToken, userId: user.id, email: user.email };
}

/** Verify a raw session cookie token against active, non-expired server-side sessions. */
export async function verifySession(
  rawToken: string | undefined,
  db: UnityDb = getDb(),
): Promise<{
  userId: string;
  email: string;
  role: string;
  isAuthorizedSignatory: boolean;
} | null> {
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  const [row] = await db
    .select({
      userId: adminUsers.id,
      email: adminUsers.email,
      role: adminUsers.role,
      status: adminUsers.status,
      isAuthorizedSignatory: adminUsers.isAuthorizedSignatory,
    })
    .from(adminSessions)
    .innerJoin(adminUsers, eq(adminSessions.userId, adminUsers.id))
    .where(
      and(
        eq(adminSessions.tokenHash, tokenHash),
        isNull(adminSessions.revokedAt),
        gt(adminSessions.expiresAt, now),
      ),
    )
    .limit(1);

  if (!row || row.status !== "Active") return null;
  return {
    userId: row.userId,
    email: row.email,
    role: row.role,
    isAuthorizedSignatory: row.isAuthorizedSignatory === true,
  };
}

/** Revoke a server-side session token on logout. */
export async function revokeSession(
  rawToken: string | undefined,
  db: UnityDb = getDb(),
): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const [revoked] = await db
    .update(adminSessions)
    .set({ revokedAt: now })
    .where(and(eq(adminSessions.tokenHash, tokenHash), isNull(adminSessions.revokedAt)))
    .returning({ userId: adminSessions.userId });

  if (revoked) {
    await db.insert(auditLogs).values({
      actorUserId: revoked.userId,
      action: "auth.logout",
      entityType: "admin_sessions",
      entityId: revoked.userId,
    });
  }
}

/** Protect the last active Super Admin from accidental deactivation, demotion, or deletion. */
export async function assertNotLastSuperAdmin(
  targetUserId: string,
  nextRole?: string,
  nextStatus?: string,
  isDelete = false,
  db: UnityDb = getDb(),
): Promise<void> {
  const [target] = await db
    .select({ id: adminUsers.id, role: adminUsers.role, status: adminUsers.status })
    .from(adminUsers)
    .where(eq(adminUsers.id, targetUserId))
    .limit(1);

  if (!target || target.role !== "Super Admin" || target.status !== "Active") return;

  const removingPrivilege =
    isDelete ||
    (nextRole !== undefined && nextRole !== "Super Admin") ||
    (nextStatus !== undefined && nextStatus !== "Active");
  if (!removingPrivilege) return;

  const others = await db
    .select({ id: adminUsers.id })
    .from(adminUsers)
    .where(
      and(
        eq(adminUsers.role, "Super Admin"),
        eq(adminUsers.status, "Active"),
        ne(adminUsers.id, targetUserId),
      ),
    )
    .limit(1);

  if (others.length === 0) {
    throw new Error("Cannot deactivate, demote, or delete the last active Super Admin.");
  }
}

/** List active sessions for a user (admin-only). */
export async function listUserSessions(userId: string, db: UnityDb = getDb()) {
  const rows = await db
    .select({
      id: adminSessions.id,
      ipAddress: adminSessions.ipAddress,
      userAgent: adminSessions.userAgent,
      expiresAt: adminSessions.expiresAt,
      revokedAt: adminSessions.revokedAt,
      createdAt: adminSessions.createdAt,
    })
    .from(adminSessions)
    .where(eq(adminSessions.userId, userId))
    .orderBy(desc(adminSessions.createdAt))
    .limit(10);

  return rows.map((r) => ({
    id: r.id,
    ipAddress: r.ipAddress,
    userAgent: r.userAgent,
    expiresAt: r.expiresAt.toISOString(),
    revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));
}

/** Revoke a specific session by ID. */
export async function revokeSessionById(
  sessionId: string,
  actorUserId: string,
  db: UnityDb = getDb(),
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(adminSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(adminSessions.id, sessionId), isNull(adminSessions.revokedAt)));
    await tx.insert(auditLogs).values({
      actorUserId,
      action: "auth.session_revoked",
      entityType: "admin_sessions",
      entityId: sessionId,
    });
  });
}

/** Create a single-use 48-hour invitation token for a new CMS user. */
export async function createUserInvitation(
  email: string,
  role: string,
  invitedBy: string,
  db: UnityDb = getDb(),
): Promise<{ token: string; expiresAt: string }> {
  const rawToken = randomBytes(24).toString("base64url");
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 48);

  await db.transaction(async (tx) => {
    await tx.insert(userInvitations).values({
      email: email.trim().toLowerCase(),
      role,
      tokenHash,
      invitedBy,
      expiresAt,
    });
    await tx.insert(auditLogs).values({
      actorUserId: invitedBy,
      action: "user.invited",
      entityType: "user_invitations",
      metadata: { email: email.trim().toLowerCase(), role },
    });
  });

  return { token: rawToken, expiresAt: expiresAt.toISOString() };
}

/** Accept a single-use invitation token and create/activate the admin user. */
export async function acceptUserInvitation(
  rawToken: string,
  name: string,
  password: string,
  db: UnityDb = getDb(),
): Promise<{ email: string }> {
  if (password.length < 12) {
    throw new Error("Password must be at least 12 characters.");
  }
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  const [invite] = await db
    .select()
    .from(userInvitations)
    .where(
      and(
        eq(userInvitations.tokenHash, tokenHash),
        isNull(userInvitations.acceptedAt),
        gt(userInvitations.expiresAt, now),
      ),
    )
    .limit(1);

  if (!invite) {
    throw new Error("Invitation token is invalid or expired.");
  }

  const userId = `user-${Date.now()}`;
  const passwordHash = hashPassword(password);

  await db.transaction(async (tx) => {
    await tx
      .insert(adminUsers)
      .values({
        id: userId,
        name: name.trim(),
        email: invite.email,
        role: invite.role,
        status: "Active",
        passwordHash,
      })
      .onConflictDoUpdate({
        target: adminUsers.email,
        set: {
          name: name.trim(),
          role: invite.role,
          status: "Active",
          passwordHash,
          updatedAt: now,
        },
      });
    await tx
      .update(userInvitations)
      .set({ acceptedAt: now })
      .where(eq(userInvitations.id, invite.id));
    await tx.insert(auditLogs).values({
      actorUserId: userId,
      action: "user.invitation_accepted",
      entityType: "admin_users",
      entityId: userId,
    });
  });

  return { email: invite.email };
}

/** Create a single-use 1-hour password reset token without revealing account existence. */
export async function createPasswordResetToken(
  email: string,
  db: UnityDb = getDb(),
): Promise<{ token: string | null }> {
  const [user] = await db
    .select({ id: adminUsers.id, status: adminUsers.status })
    .from(adminUsers)
    .where(eq(adminUsers.email, email.trim().toLowerCase()))
    .limit(1);

  if (!user || user.status !== "Active") {
    return { token: null };
  }

  const rawToken = randomBytes(24).toString("base64url");
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60);

  await db.transaction(async (tx) => {
    await tx.insert(passwordResetTokens).values({
      userId: user.id,
      tokenHash,
      expiresAt,
    });
    await tx.insert(auditLogs).values({
      actorUserId: user.id,
      action: "auth.password_reset_requested",
      entityType: "admin_users",
      entityId: user.id,
    });
  });

  return { token: rawToken };
}

/** Consume a single-use password reset token, update password, and revoke existing sessions. */
export async function consumePasswordResetToken(
  rawToken: string,
  newPassword: string,
  db: UnityDb = getDb(),
): Promise<void> {
  if (newPassword.length < 12) {
    throw new Error("Password must be at least 12 characters.");
  }
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  const [resetRow] = await db
    .select()
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, now),
      ),
    )
    .limit(1);

  if (!resetRow) {
    throw new Error("Password reset token is invalid or expired.");
  }

  const passwordHash = hashPassword(newPassword);

  await db.transaction(async (tx) => {
    await tx
      .update(adminUsers)
      .set({ passwordHash, updatedAt: now })
      .where(eq(adminUsers.id, resetRow.userId));
    await tx
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(eq(passwordResetTokens.id, resetRow.id));
    await tx
      .update(adminSessions)
      .set({ revokedAt: now })
      .where(and(eq(adminSessions.userId, resetRow.userId), isNull(adminSessions.revokedAt)));
    await tx.insert(auditLogs).values({
      actorUserId: resetRow.userId,
      action: "auth.password_reset_completed",
      entityType: "admin_users",
      entityId: resetRow.userId,
    });
  });
}

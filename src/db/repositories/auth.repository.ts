import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import { adminSessions, adminUsers, auditLogs } from "../schema";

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
): Promise<{ userId: string; email: string; role: string } | null> {
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  const [row] = await db
    .select({
      userId: adminUsers.id,
      email: adminUsers.email,
      role: adminUsers.role,
      status: adminUsers.status,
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
  return { userId: row.userId, email: row.email, role: row.role };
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

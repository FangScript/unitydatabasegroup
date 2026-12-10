import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import { auditLogs, notifications } from "../schema";

export type NotificationItem = {
  id: string;
  category: string;
  title: string;
  message: string;
  linkUrl: string;
  readAt: string | null;
  createdAt: string;
};

export type AuditLogItem = {
  id: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, string | number | boolean | null> | null;
  createdAt: string;
};

export async function createNotification(
  input: { category: string; title: string; message: string; linkUrl?: string },
  db: UnityDb = getDb(),
): Promise<void> {
  await db.insert(notifications).values({
    category: input.category,
    title: input.title,
    message: input.message,
    linkUrl: input.linkUrl ?? "",
  });
}

export async function listNotifications(
  limit = 25,
  db: UnityDb = getDb(),
): Promise<{ items: NotificationItem[]; unreadCount: number }> {
  const [rows, [unreadRow]] = await Promise.all([
    db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(limit),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(isNull(notifications.readAt)),
  ]);

  return {
    items: rows.map((r) => ({
      id: r.id,
      category: r.category,
      title: r.title,
      message: r.message,
      linkUrl: r.linkUrl,
      readAt: r.readAt ? r.readAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    })),
    unreadCount: unreadRow?.count ?? 0,
  };
}

export async function markNotificationRead(id: string, db: UnityDb = getDb()): Promise<void> {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.id, id), isNull(notifications.readAt)));
}

export async function markAllNotificationsRead(db: UnityDb = getDb()): Promise<void> {
  await db.update(notifications).set({ readAt: new Date() }).where(isNull(notifications.readAt));
}

export async function listAuditLogs(
  filters: { action?: string; entityType?: string; query?: string; limit?: number } = {},
  db: UnityDb = getDb(),
): Promise<AuditLogItem[]> {
  const conditions = [];
  if (filters.action) conditions.push(eq(auditLogs.action, filters.action));
  if (filters.entityType) conditions.push(eq(auditLogs.entityType, filters.entityType));
  if (filters.query?.trim()) {
    const q = `%${filters.query.trim()}%`;
    conditions.push(
      or(ilike(auditLogs.action, q), ilike(auditLogs.entityType, q), ilike(auditLogs.entityId, q)),
    );
  }

  const rows = await db
    .select()
    .from(auditLogs)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(auditLogs.createdAt))
    .limit(filters.limit ?? 50);

  return rows.map((r) => ({
    id: r.id,
    actorUserId: r.actorUserId,
    action: r.action,
    entityType: r.entityType,
    entityId: r.entityId,
    metadata: (r.metadata as Record<string, string | number | boolean | null> | null) ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}

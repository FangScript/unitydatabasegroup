import { desc, eq, gte, sql } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import { auditLogs, leads, pageViews, pages, services } from "../schema";

export type DashboardMetrics = {
  totalLeads: number;
  pageViewsCount: number;
  publishedPagesCount: number;
  activeServicesCount: number;
  leadSources: { label: string; count: number; pct: number }[];
  recentAuditLogs: {
    id: string;
    action: string;
    entityType: string;
    entityId: string;
    createdAt: string;
  }[];
  dailySeries: { label: string; views: number; leads: number }[];
};

/** Record a public page view in PostgreSQL. */
export async function recordPageView(path: string, db: UnityDb = getDb()): Promise<void> {
  await db.insert(pageViews).values({ path: path.slice(0, 256) || "/" });
}

/** Aggregate live dashboard metrics from PostgreSQL for the requested lookback window. */
export async function getDashboardMetrics(
  days = 30,
  db: UnityDb = getDb(),
): Promise<DashboardMetrics> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [
    [leadCountRow],
    [viewCountRow],
    [pageCountRow],
    [serviceCountRow],
    sourceRows,
    auditRows,
    recentViewRows,
    recentLeadRows,
  ] = await Promise.all([
    db.select({ count: sql<number>`count(*)::int` }).from(leads),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(pageViews)
      .where(gte(pageViews.createdAt, since)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(pages)
      .where(eq(pages.status, "Published")),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(services)
      .where(eq(services.status, "Published")),
    db
      .select({ source: leads.source, count: sql<number>`count(*)::int` })
      .from(leads)
      .groupBy(leads.source),
    db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(6),
    db
      .select({ createdAt: pageViews.createdAt })
      .from(pageViews)
      .where(gte(pageViews.createdAt, since)),
    db.select({ createdAt: leads.createdAt }).from(leads).where(gte(leads.createdAt, since)),
  ]);

  const totalLeads = leadCountRow?.count ?? 0;
  const sumSources = sourceRows.reduce((acc, r) => acc + r.count, 0) || 1;
  const leadSources = sourceRows
    .map((r) => ({
      label: r.source || "Website Form",
      count: r.count,
      pct: Math.round((r.count / sumSources) * 100),
    }))
    .sort((a, b) => b.count - a.count);

  // Build 7 evenly-spaced buckets across the selected period
  const buckets = 7;
  const bucketMs = (days * 24 * 60 * 60 * 1000) / buckets;
  const dailySeries = Array.from({ length: buckets }, (_, idx) => {
    const start = since.getTime() + idx * bucketMs;
    const end = start + bucketMs;
    const views = recentViewRows.filter(
      (r) => r.createdAt.getTime() >= start && r.createdAt.getTime() < end,
    ).length;
    const leadHits = recentLeadRows.filter(
      (r) => r.createdAt.getTime() >= start && r.createdAt.getTime() < end,
    ).length;
    const d = new Date(end);
    return {
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      views,
      leads: leadHits,
    };
  });

  return {
    totalLeads,
    pageViewsCount: viewCountRow?.count ?? 0,
    publishedPagesCount: pageCountRow?.count ?? 0,
    activeServicesCount: serviceCountRow?.count ?? 0,
    leadSources,
    recentAuditLogs: auditRows.map((a) => ({
      id: a.id,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      createdAt: a.createdAt.toISOString(),
    })),
    dailySeries,
  };
}

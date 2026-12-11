import { and, desc, eq, lte, sql } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  auditLogs,
  blogPosts,
  caseStudies,
  contentRevisions,
  knowledgeItems,
  pages,
  services,
} from "../schema";
import { emitCmsUpdate } from "../../lib/cms-events.server";
import type { Collection, DemoRecord } from "@/lib/demo-data";

export type RevisionItem = {
  id: string;
  collection: string;
  recordId: string;
  version: number;
  snapshot: DemoRecord;
  createdBy: string | null;
  createdAt: string;
};

/** Record a versioned snapshot of a CMS record. */
export async function saveContentRevision(
  collection: Collection,
  recordId: string,
  snapshot: DemoRecord,
  createdBy?: string,
  db: UnityDb = getDb(),
): Promise<void> {
  const [maxRow] = await db
    .select({ maxVer: sql<number>`coalesce(max(${contentRevisions.version}), 0)::int` })
    .from(contentRevisions)
    .where(
      and(eq(contentRevisions.collection, collection), eq(contentRevisions.recordId, recordId)),
    );

  const nextVersion = (maxRow?.maxVer ?? 0) + 1;
  await db.insert(contentRevisions).values({
    collection,
    recordId,
    version: nextVersion,
    snapshot,
    createdBy: createdBy ?? null,
  });
}

/** List revision history for a specific CMS record. */
export async function listContentRevisions(
  collection: Collection,
  recordId: string,
  db: UnityDb = getDb(),
): Promise<RevisionItem[]> {
  const rows = await db
    .select()
    .from(contentRevisions)
    .where(
      and(eq(contentRevisions.collection, collection), eq(contentRevisions.recordId, recordId)),
    )
    .orderBy(desc(contentRevisions.version))
    .limit(20);

  return rows.map((r) => ({
    id: r.id,
    collection: r.collection,
    recordId: r.recordId,
    version: r.version,
    snapshot: r.snapshot as DemoRecord,
    createdBy: r.createdBy,
    createdAt: r.createdAt.toISOString(),
  }));
}

/** Delete a single revision log entry by ID. */
export async function deleteContentRevision(id: string, db: UnityDb = getDb()): Promise<void> {
  await db.delete(contentRevisions).where(eq(contentRevisions.id, id));
}

/** Delete all revision log entries for a specific CMS record. */
export async function clearContentRevisions(
  collection: Collection,
  recordId: string,
  db: UnityDb = getDb(),
): Promise<void> {
  await db
    .delete(contentRevisions)
    .where(
      and(eq(contentRevisions.collection, collection), eq(contentRevisions.recordId, recordId)),
    );
}

/** Server-side scheduled publication runner: transitions due 'Scheduled' records to 'Published'. */
export async function publishDueScheduledContent(db: UnityDb = getDb()): Promise<number> {
  const now = new Date();
  let publishedCount = 0;

  const tables = [
    { name: "pages", tbl: pages },
    { name: "services", tbl: services },
    { name: "case-studies", tbl: caseStudies },
    { name: "blog-posts", tbl: blogPosts },
    { name: "knowledge", tbl: knowledgeItems },
  ] as const;

  for (const { name, tbl } of tables) {
    const due = await db
      .update(tbl)
      .set({ status: "Published", publishedAt: now, updatedAt: now })
      .where(and(eq(tbl.status, "Scheduled"), lte(tbl.scheduledAt, now)))
      .returning({ id: tbl.id });

    if (due.length > 0) {
      publishedCount += due.length;
      for (const row of due) {
        await db.insert(auditLogs).values({
          action: "content.scheduled_published",
          entityType: name,
          entityId: row.id,
        });
      }
    }
  }

  if (publishedCount > 0) {
    emitCmsUpdate("content.published");
  }

  return publishedCount;
}

import { desc, eq } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import { auditLogs, contentRevisions, siteSettings } from "../schema";
import { createDefaultHomepageConfig, type HomepageConfig } from "@/lib/homepage-config";
import {
  listCatalogServices,
  listServiceCategories,
  reconcileDefaultServiceCatalog,
} from "./services-catalog.repository";
import { readAllCollections } from "./cms.repository";

const DRAFT_KEY = "homepage_config_draft";
const PUBLISHED_KEY = "homepage_config_published";

async function readConfigRow(key: string, db: UnityDb): Promise<HomepageConfig | null> {
  const [row] = await db
    .select({ navItems: siteSettings.navItems })
    .from(siteSettings)
    .where(eq(siteSettings.id, key))
    .limit(1);
  if (!row?.navItems) return null;
  const candidate = row.navItems as unknown as HomepageConfig;
  if (!Array.isArray(candidate?.sections) || candidate.sections.length === 0) return null;
  return candidate;
}

export async function getHomepageDraftAndPublished(db: UnityDb = getDb()) {
  const [draftRow, publishedRow, revisions] = await Promise.all([
    readConfigRow(DRAFT_KEY, db),
    readConfigRow(PUBLISHED_KEY, db),
    db
      .select()
      .from(contentRevisions)
      .where(eq(contentRevisions.collection, "homepage"))
      .orderBy(desc(contentRevisions.version))
      .limit(20),
  ]);
  const fallback = createDefaultHomepageConfig();
  return {
    draft: draftRow ?? publishedRow ?? fallback,
    published: publishedRow ?? fallback,
    revisions: revisions.map((r) => ({
      id: r.id,
      version: r.version,
      createdAt: r.createdAt.toISOString(),
      createdBy: r.createdBy ?? "system",
      snapshot: r.snapshot as HomepageConfig,
    })),
  };
}

export async function saveHomepageDraft(
  input: {
    config: HomepageConfig;
    expectedVersion: number;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
): Promise<HomepageConfig> {
  const now = new Date();
  return db.transaction(async (tx) => {
    const existing = await readConfigRow(DRAFT_KEY, tx as unknown as UnityDb);
    const currentVersion = existing?.version ?? 1;
    if (existing && currentVersion !== input.expectedVersion) {
      throw new Error(
        `Concurrent edit conflict: expected homepage v${input.expectedVersion}, found v${currentVersion}. Reload before saving.`,
      );
    }
    const next: HomepageConfig = {
      ...input.config,
      version: currentVersion + 1,
      status: "Draft",
      updatedAt: now.toISOString(),
    };
    await tx
      .insert(siteSettings)
      .values({
        id: DRAFT_KEY,
        navItems: next as unknown as { label: string; to: string }[],
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: siteSettings.id,
        set: {
          navItems: next as unknown as { label: string; to: string }[],
          updatedAt: now,
        },
      });
    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: "homepage.draft.save",
      entityType: "homepage",
      entityId: DRAFT_KEY,
      metadata: { version: next.version },
    });
    return next;
  });
}

export async function publishHomepageConfig(
  input: {
    expectedVersion?: number;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
): Promise<HomepageConfig> {
  const now = new Date();
  return db.transaction(async (tx) => {
    const draft =
      (await readConfigRow(DRAFT_KEY, tx as unknown as UnityDb)) ?? createDefaultHomepageConfig();
    if (typeof input.expectedVersion === "number" && draft.version !== input.expectedVersion) {
      throw new Error(
        `Publish conflict: expected homepage v${input.expectedVersion}, found v${draft.version}. Reload before publishing.`,
      );
    }
    const published: HomepageConfig = {
      ...draft,
      status: "Published",
      updatedAt: now.toISOString(),
    };
    await tx
      .insert(siteSettings)
      .values({
        id: PUBLISHED_KEY,
        navItems: published as unknown as { label: string; to: string }[],
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: siteSettings.id,
        set: {
          navItems: published as unknown as { label: string; to: string }[],
          updatedAt: now,
        },
      });
    await tx.insert(contentRevisions).values({
      collection: "homepage",
      recordId: "home",
      version: published.version,
      snapshot: published,
      createdBy: input.actorUserId,
    });
    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: "homepage.publish",
      entityType: "homepage",
      entityId: PUBLISHED_KEY,
      metadata: { version: published.version },
    });
    return published;
  });
}

/**
 * Authoritative SSR public snapshot for `/`.
 * Never returns drafts, unpublished categories, or private collections.
 */
export async function getPublicHomepageSnapshot(db: UnityDb = getDb()) {
  await reconcileDefaultServiceCatalog(db).catch(() => {});
  const [publishedConfig, allCategories, allServices, collections] = await Promise.all([
    readConfigRow(PUBLISHED_KEY, db),
    listServiceCategories(db),
    listCatalogServices(db),
    readAllCollections({ includeUnpublished: false, includePrivate: false }, db),
  ]);

  const categories = allCategories.filter((c) => c.status === "Published" && c.showOnHomepage);
  const publishedServices = allServices.filter((s) => s.status === "Published");
  const aiServices = publishedServices.filter(
    (s) => s.sourceKey.startsWith("ai:") || s.categoryId === "cat-ai-automation",
  );
  const featuredServices = publishedServices
    .filter((s) => s.showOnHomepage && s.featured && !s.sourceKey.startsWith("ai:"))
    .slice(0, 6);

  return {
    config: publishedConfig ?? createDefaultHomepageConfig(),
    categories,
    aiServices,
    featuredServices:
      featuredServices.length > 0
        ? featuredServices
        : publishedServices.filter((s) => s.showOnHomepage).slice(0, 6),
    caseStudies: collections["case-studies"].slice(0, 3),
    insights: collections["blog-posts"].slice(0, 3),
    trainings: collections.trainings.slice(0, 3),
    careers: collections.careers.slice(0, 3),
  };
}

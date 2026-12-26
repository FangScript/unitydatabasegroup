import { asc, desc, eq } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  auditLogs,
  blogPosts,
  caseStudies,
  jobPostings,
  pageBlocks,
  pages,
  redirects,
  serviceCategories,
  services,
  trainingCourses,
} from "../schema";
import { AI_SERVICES } from "@/lib/ai-services";

export type RedirectItem = {
  id: string;
  fromPath: string;
  toPath: string;
  statusCode: number;
  enabled: boolean;
  createdAt: string;
};

export type PageBlockConfig = Record<string, string | number | boolean | null>;

export type PageBlockItem = {
  id?: string;
  pageSlug: string;
  blockType: string;
  sortOrder: number;
  visible: boolean;
  config: PageBlockConfig;
};

export async function listRedirects(db: UnityDb = getDb()): Promise<RedirectItem[]> {
  const rows = await db.select().from(redirects).orderBy(desc(redirects.createdAt));
  return rows.map((r) => ({
    id: r.id,
    fromPath: r.fromPath,
    toPath: r.toPath,
    statusCode: r.statusCode,
    enabled: r.enabled,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function upsertRedirect(
  input: { fromPath: string; toPath: string; statusCode?: number; enabled?: boolean },
  actorUserId?: string,
  db: UnityDb = getDb(),
): Promise<RedirectItem[]> {
  const fromPath = input.fromPath.startsWith("/")
    ? input.fromPath.trim()
    : `/${input.fromPath.trim()}`;
  const toPath = input.toPath.trim();
  const statusCode = input.statusCode === 302 ? 302 : 301;
  const enabled = input.enabled ?? true;

  await db.transaction(async (tx) => {
    await tx
      .insert(redirects)
      .values({ fromPath, toPath, statusCode, enabled })
      .onConflictDoUpdate({
        target: redirects.fromPath,
        set: { toPath, statusCode, enabled },
      });
    if (actorUserId) {
      await tx.insert(auditLogs).values({
        actorUserId,
        action: "seo.redirect_saved",
        entityType: "redirects",
        entityId: fromPath,
      });
    }
  });
  return listRedirects(db);
}

export async function deleteRedirect(
  id: string,
  actorUserId?: string,
  db: UnityDb = getDb(),
): Promise<RedirectItem[]> {
  await db.transaction(async (tx) => {
    await tx.delete(redirects).where(eq(redirects.id, id));
    if (actorUserId) {
      await tx.insert(auditLogs).values({
        actorUserId,
        action: "seo.redirect_deleted",
        entityType: "redirects",
        entityId: id,
      });
    }
  });
  return listRedirects(db);
}

export async function findActiveRedirect(
  pathname: string,
  db: UnityDb = getDb(),
): Promise<{ toPath: string; statusCode: number } | null> {
  const [row] = await db
    .select({
      toPath: redirects.toPath,
      statusCode: redirects.statusCode,
      enabled: redirects.enabled,
    })
    .from(redirects)
    .where(eq(redirects.fromPath, pathname))
    .limit(1);
  if (!row || !row.enabled) return null;
  return { toPath: row.toPath, statusCode: row.statusCode };
}

export async function listPageBlocks(
  pageSlug: string,
  db: UnityDb = getDb(),
): Promise<PageBlockItem[]> {
  const rows = await db
    .select()
    .from(pageBlocks)
    .where(eq(pageBlocks.pageSlug, pageSlug))
    .orderBy(asc(pageBlocks.sortOrder));
  return rows.map((r) => ({
    id: r.id,
    pageSlug: r.pageSlug,
    blockType: r.blockType,
    sortOrder: r.sortOrder,
    visible: r.visible,
    config: r.config,
  }));
}

export async function savePageBlocks(
  pageSlug: string,
  blocks: Omit<PageBlockItem, "pageSlug">[],
  actorUserId?: string,
  db: UnityDb = getDb(),
): Promise<PageBlockItem[]> {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.delete(pageBlocks).where(eq(pageBlocks.pageSlug, pageSlug));
    if (blocks.length > 0) {
      await tx.insert(pageBlocks).values(
        blocks.map((b, idx) => ({
          pageSlug,
          blockType: b.blockType,
          sortOrder: idx,
          visible: b.visible,
          config: b.config,
          updatedAt: now,
        })),
      );
    }
    if (actorUserId) {
      await tx.insert(auditLogs).values({
        actorUserId,
        action: "page_builder.saved",
        entityType: "page_blocks",
        entityId: pageSlug,
      });
    }
  });
  return listPageBlocks(pageSlug, db);
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export async function generateSitemapXml(origin: string, db: UnityDb = getDb()): Promise<string> {
  const [pubPages, allServices, pubCategories, pubCases, pubPosts, pubTrainings, pubJobs] =
    await Promise.all([
      db.select({ slug: pages.slug }).from(pages).where(eq(pages.status, "Published")),
      db
        .select({
          slug: services.slug,
          status: services.status,
          sourceKey: services.sourceKey,
          categoryId: services.categoryId,
        })
        .from(services),
      db
        .select({ slug: serviceCategories.slug })
        .from(serviceCategories)
        .where(eq(serviceCategories.status, "Published")),
      db
        .select({ slug: caseStudies.slug })
        .from(caseStudies)
        .where(eq(caseStudies.status, "Published")),
      db.select({ slug: blogPosts.slug }).from(blogPosts).where(eq(blogPosts.status, "Published")),
      db
        .select({ id: trainingCourses.id, slug: trainingCourses.slug })
        .from(trainingCourses)
        .where(eq(trainingCourses.status, "Published")),
      db
        .select({ id: jobPostings.id })
        .from(jobPostings)
        .where(eq(jobPostings.status, "Published")),
    ]);

  const urls = new Set<string>([
    "/",
    "/services",
    "/services/ai-business-automation",
    "/solutions",
    "/how-we-work",
    "/about",
    "/training",
    "/careers",
    "/case-studies",
    "/insights",
    "/contact",
    "/privacy",
    "/terms",
  ]);

  for (const p of pubPages) urls.add(p.slug.startsWith("/") ? p.slug : `/${p.slug}`);

  for (const cat of pubCategories) {
    if (cat.slug === "ai-business-automation") {
      urls.add("/services/ai-business-automation");
    } else if (cat.slug) {
      urls.add(`/services/${cat.slug}`);
    }
  }

  const overriddenAiSlugs = new Set<string>();
  for (const s of allServices) {
    const isAi = s.sourceKey.startsWith("ai:") || s.categoryId === "cat-ai-automation";
    if (isAi) {
      overriddenAiSlugs.add(s.slug);
      if (s.sourceKey.startsWith("ai:")) {
        overriddenAiSlugs.add(s.sourceKey.slice(3));
      }
    }
    if (s.status !== "Published") continue;
    if (isAi) {
      urls.add(`/services/ai-business-automation/${s.slug}`);
    } else {
      urls.add(`/services/${s.slug}`);
    }
  }

  for (const ai of AI_SERVICES) {
    if (ai.visible && !overriddenAiSlugs.has(ai.slug)) {
      urls.add(`/services/ai-business-automation/${ai.slug}`);
    }
  }

  for (const c of pubCases) urls.add(`/case-studies/${c.slug}`);
  for (const b of pubPosts) urls.add(`/insights/${b.slug}`);
  for (const t of pubTrainings) {
    const courseRef = (t.slug || t.id).trim();
    if (courseRef) urls.add(`/training?course=${encodeURIComponent(courseRef)}`);
  }
  for (const j of pubJobs) {
    if (j.id.trim()) urls.add(`/careers?job=${encodeURIComponent(j.id.trim())}`);
  }

  const normalizedOrigin = origin.replace(/\/+$/, "");
  const entries = Array.from(urls)
    .map((u) => `  <url><loc>${escapeXml(`${normalizedOrigin}${u}`)}</loc></url>`)
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>`;
}

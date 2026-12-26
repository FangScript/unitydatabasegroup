import { beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { BUILTIN_MEDIA_ASSETS, findMediaReferences, MEDIA_FOLDERS } from "../lib/media-library";
import { DEFAULT_FOOTER_CONFIG, DEFAULT_NAV_CONFIG } from "../lib/site-structure-admin";
import { isPublicSafeEvent } from "../lib/cms-events.server";
import { getDb } from "../db/client.server";
import {
  jobPostings,
  pageDocuments,
  pages,
  serviceCategories,
  services,
  trainingCourses,
} from "../db/schema";
import {
  readAllCollections,
  replaceMediaAssetInDb,
  safeDeleteMediaAssetInDb,
  saveMediaAssetWithVariants,
  scanMediaUsageReferences,
} from "../db/repositories/cms.repository";
import { generateSitemapXml } from "../db/repositories/seo.repository";
import { createNode } from "../lib/builder/tree-ops";

const HAS_TEST_DB = Boolean(process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"]);

const publicDir = path.resolve(import.meta.dirname, "..", "..", "public");

describe("Slice #3 CMS Sync, Media Picker, Navigation, Footer & SSE", () => {
  it("defines all 13 standard media folders and verifies every built-in WebP file exists", () => {
    expect(MEDIA_FOLDERS).toHaveLength(13);
    expect(BUILTIN_MEDIA_ASSETS.length).toBeGreaterThanOrEqual(20);
    for (const asset of BUILTIN_MEDIA_ASSETS) {
      const diskPath = path.join(publicDir, asset.url.replace(/^\//, ""));
      expect(existsSync(diskPath), `Missing asset on disk: ${asset.url}`).toBe(true);
    }
  });

  it("identifies active media references to prevent accidental deletion", () => {
    const refs = findMediaReferences("/assets/division-ai-automation.webp", [
      { location: "Homepage Hero Slide 2", url: "/assets/division-ai-automation.webp" },
      { location: "Database Division", url: "/assets/service-performance.webp" },
    ]);
    expect(refs).toEqual(["Homepage Hero Slide 2"]);
  });

  it("keeps default navigation and footer configs clean and valid", () => {
    expect(DEFAULT_NAV_CONFIG.length).toBeGreaterThanOrEqual(6);
    expect(DEFAULT_FOOTER_CONFIG.columns.length).toBeGreaterThanOrEqual(2);
    expect(DEFAULT_FOOTER_CONFIG.contactEmail).toContain("@");
  });

  it("allows only public-safe content.published events to anonymous SSE clients", () => {
    expect(isPublicSafeEvent("content.published")).toBe(true);
    expect(isPublicSafeEvent("content.updated")).toBe(false);
    expect(isPublicSafeEvent("lead.created")).toBe(false);
  });
});

describe.skipIf(!HAS_TEST_DB)("Media Library Lifecycle & Sitemap PostgreSQL Integration", () => {
  beforeAll(() => {
    if (!process.env["DATABASE_URL"] && process.env["TEST_DATABASE_URL"]) {
      process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
    }
  });

  it("persists WebP variants, scans usage across CMS/Builder, replaces in-place, and enforces safe delete", async () => {
    const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const mediaId = `media-synth-${uid}`;
    const primaryUrl = `/api/media/${mediaId}-hero.png`;
    const webpUrl = `/api/media/${mediaId}-hero.webp`;
    const mobileUrl = `/api/media/${mediaId}-hero-sm.webp`;
    const pageId = `page-media-${uid}`;
    const svcId = `svc-media-${uid}`;
    const db = getDb();

    try {
      await saveMediaAssetWithVariants(
        {
          id: mediaId,
          title: "Synthetic Media Hero",
          filename: "hero.png",
          category: "Image",
          urlOrKey: primaryUrl,
          altText: "Synthetic media alt",
          folder: "Homepage",
          mimeType: "image/png",
          fileSize: 2048,
          width: 1280,
          height: 720,
          displayDate: "Dec 25, 2026",
          variants: {
            webpUrl,
            mobileUrl,
            width: 1280,
            height: 720,
            mobileWidth: 640,
            mobileHeight: 360,
          },
        },
        undefined,
        db,
      );

      const cols = await readAllCollections({ includeUnpublished: true }, db);
      const loadedMedia = cols.media.find((m) => m.id === mediaId);
      expect(loadedMedia?.mediaVariants?.webpUrl).toBe(webpUrl);
      expect(loadedMedia?.mediaVariants?.mobileUrl).toBe(mobileUrl);

      await db.insert(pages).values({
        id: pageId,
        slug: `/media-ref-${uid}`,
        title: "Media Ref Page",
        status: "Draft",
        content: "Body",
        image: primaryUrl,
        displayDate: "Dec 25, 2026",
      });
      await db.insert(pageDocuments).values({
        pageId,
        draftTree: {
          version: 1,
          pageId,
          children: [createNode("image", { id: `img-${uid}`, props: { src: primaryUrl } })],
        },
        publishedTree: null,
        draftVersion: 1,
        publishedVersion: 0,
        lastEditedBy: "vitest",
      });
      await db.insert(services).values({
        id: svcId,
        slug: `svc-media-${uid}`,
        title: "Media Ref Service",
        subtitle: "Sub",
        category: "Database Engineering",
        status: "Draft",
        description: "Desc",
        image: "",
        mediaConfig: { heroIllustration: webpUrl },
        displayDate: "Dec 25, 2026",
      });

      const refs = await scanMediaUsageReferences({ id: mediaId, urlOrKey: primaryUrl }, db);
      expect(refs.some((r) => r.table === "pages" && r.recordId === pageId)).toBe(true);
      expect(refs.some((r) => r.table === "page_documents" && r.recordId === pageId)).toBe(true);
      expect(
        refs.some(
          (r) =>
            r.table === "services" &&
            r.recordId === svcId &&
            r.field === "mediaConfig.heroIllustration",
        ),
      ).toBe(true);

      // Blocked delete when referenced without unlinkReferences
      const blocked = await safeDeleteMediaAssetInDb(
        mediaId,
        { unlinkReferences: false },
        undefined,
        db,
      );
      expect(blocked.blocked).toBe(true);
      expect(blocked.deleted).toBe(false);
      expect(blocked.references.length).toBeGreaterThanOrEqual(3);

      // In-place replace preserves stable ID and urlOrKey
      const replaced = await replaceMediaAssetInDb(
        {
          id: mediaId,
          title: "Synthetic Media Hero v2",
          filename: "hero-v2.png",
          category: "Image",
          altText: "Updated alt",
          folder: "Homepage",
          mimeType: "image/png",
          fileSize: 4096,
          width: 1600,
          height: 900,
          displayDate: "Dec 25, 2026",
          variants: {
            webpUrl,
            mobileUrl,
            width: 1600,
            height: 900,
            mobileWidth: 640,
            mobileHeight: 360,
          },
        },
        undefined,
        db,
      );
      expect(replaced.id).toBe(mediaId);
      expect(replaced.urlOrKey).toBe(primaryUrl);
      expect(replaced.width).toBe(1600);

      // Safe delete with unlinkReferences scrubs references across tables and builder trees
      const deleted = await safeDeleteMediaAssetInDb(
        mediaId,
        { unlinkReferences: true },
        undefined,
        db,
      );
      expect(deleted.blocked).toBe(false);
      expect(deleted.deleted).toBe(true);
      const afterRefs = await scanMediaUsageReferences({ id: mediaId, urlOrKey: primaryUrl }, db);
      expect(afterRefs).toHaveLength(0);
    } finally {
      await db
        .delete(pageDocuments)
        .where(eq(pageDocuments.pageId, pageId))
        .catch(() => {});
      await db
        .delete(pages)
        .where(eq(pages.id, pageId))
        .catch(() => {});
      await db
        .delete(services)
        .where(eq(services.id, svcId))
        .catch(() => {});
      await safeDeleteMediaAssetInDb(mediaId, { unlinkReferences: true }, undefined, db).catch(
        () => {},
      );
    }
  });

  it("includes AI services, published service categories, trainings, and careers in sitemap.xml", async () => {
    const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const catId = `cat-sitemap-${uid}`;
    const courseId = `course-sitemap-${uid}`;
    const jobId = `job-sitemap-${uid}`;
    const draftPageId = `draft-page-sitemap-${uid}`;
    const db = getDb();

    try {
      await db.insert(serviceCategories).values({
        id: catId,
        slug: `division-${uid}`,
        name: "Sitemap Division",
        headline: "Headline",
        description: "Desc",
        icon: "layers",
        displayOrder: 99,
        status: "Published",
      });
      await db.insert(trainingCourses).values({
        id: courseId,
        slug: `course-${uid}`,
        title: "Sitemap Course",
        status: "Published",
        displayDate: "Dec 25, 2026",
      });
      await db.insert(jobPostings).values({
        id: jobId,
        title: "Sitemap Engineer",
        status: "Published",
        displayDate: "Dec 25, 2026",
      });
      await db.insert(pages).values({
        id: draftPageId,
        slug: `/secret-draft-${uid}`,
        title: "Secret Draft",
        status: "Draft",
        content: "",
        displayDate: "Dec 25, 2026",
      });

      const xml = await generateSitemapXml("https://unitydatabasegroup.com", db);
      expect(xml).toContain(
        "<loc>https://unitydatabasegroup.com/services/ai-business-automation/agentic-workflow-engineering</loc>",
      );
      expect(xml).toContain(`<loc>https://unitydatabasegroup.com/services/division-${uid}</loc>`);
      expect(xml).toContain(
        `<loc>https://unitydatabasegroup.com/training?course=course-${uid}</loc>`,
      );
      expect(xml).toContain(`<loc>https://unitydatabasegroup.com/careers?job=${jobId}</loc>`);
      expect(xml).not.toContain(`/secret-draft-${uid}`);
    } finally {
      await db
        .delete(serviceCategories)
        .where(eq(serviceCategories.id, catId))
        .catch(() => {});
      await db
        .delete(trainingCourses)
        .where(eq(trainingCourses.id, courseId))
        .catch(() => {});
      await db
        .delete(jobPostings)
        .where(eq(jobPostings.id, jobId))
        .catch(() => {});
      await db
        .delete(pages)
        .where(eq(pages.id, draftPageId))
        .catch(() => {});
    }
  });
});

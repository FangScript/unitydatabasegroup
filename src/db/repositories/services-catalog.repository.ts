import { asc, desc, eq } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  auditLogs,
  serviceCategories,
  services,
  type ServiceContentConfig,
  type ServiceHeroConfig,
  type ServiceMediaConfig,
  type ServiceRelationshipsConfig,
  type ServiceTechnicalConfig,
} from "../schema";
import { AI_SERVICES } from "@/lib/ai-services";
import { DEFAULT_SERVICE_CATEGORIES } from "@/lib/service-catalog";

const DIVISION_ARTWORK: Record<string, string> = {
  "cat-database-engineering": "/assets/service-performance.webp",
  "cat-cloud-solutions": "/assets/service-cloud.webp",
  "cat-ai-automation": "/assets/division-ai-automation.webp",
  "cat-software-applications": "/assets/division-software-apps.webp",
  "cat-growth-creative": "/assets/division-growth-creative.webp",
};

const AI_ARTWORK: Record<string, string> = {
  "agentic-workflow-engineering": "/assets/ai-agentic-workflows.webp",
  "enterprise-knowledge-intelligence": "/assets/ai-rag-knowledge.webp",
  "intelligent-document-processing": "/assets/ai-document-processing.webp",
  "ai-customer-operations": "/assets/ai-customer-ops.webp",
  "business-process-orchestration": "/assets/ai-process-orchestration.webp",
  "llm-integration-evaluation": "/assets/ai-llm-evaluation.webp",
  "ai-observability-governance": "/assets/ai-observability-governance.webp",
};

function slugify(value: string, fallback: string): string {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || fallback
  );
}

/**
 * Idempotent reconciliation of the 5 business divisions and all 7 existing AI services
 * into PostgreSQL. Uses `onConflictDoNothing()` so admin-edited CMS records are never overwritten.
 */
export async function reconcileDefaultServiceCatalog(
  db: UnityDb = getDb(),
): Promise<{ categoriesInserted: number; aiServicesInserted: number }> {
  let categoriesInserted = 0;
  let aiServicesInserted = 0;

  for (const cat of DEFAULT_SERVICE_CATEGORIES) {
    const inserted = await db
      .insert(serviceCategories)
      .values({
        id: cat.id,
        slug: cat.slug,
        name: cat.name,
        headline: cat.headline,
        description: cat.description,
        icon: cat.icon,
        illustration: DIVISION_ARTWORK[cat.id] ?? "",
        displayOrder: cat.displayOrder,
        showInNav: true,
        showOnHomepage: true,
        status: "Published",
      })
      .onConflictDoNothing()
      .returning({ id: serviceCategories.id });
    if (inserted.length > 0) categoriesInserted++;
  }

  for (const ai of AI_SERVICES) {
    const inserted = await db
      .insert(services)
      .values({
        id: ai.cmsId,
        slug: ai.slug,
        title: ai.name,
        subtitle: ai.tagline,
        category: "AI and Business Automation",
        categoryId: "cat-ai-automation",
        sourceKey: `ai:${ai.slug}`,
        status: ai.visible ? "Published" : "Draft",
        description: ai.description,
        image: AI_ARTWORK[ai.slug] ?? "",
        displayOrder: ai.order,
        featured: ai.order <= 3,
        showOnHomepage: true,
        showInNav: true,
        heroConfig: {
          headline: ai.name,
          highlightedText: ai.tagline,
          supportingDescription: ai.description,
          primaryCtaLabel: ai.ctaLabel,
          primaryCtaHref: `/contact?service=${encodeURIComponent(ai.slug)}`,
        },
        contentConfig: {
          overview: ai.explanation,
          coreCapabilities: ai.capabilities,
          benefits: ai.benefits,
          useCases: ai.useCases,
          faqs: ai.faqs,
        },
        technicalConfig: {
          workflowSteps: ai.process,
        },
        mediaConfig: {
          serviceIcon: ai.icon,
          cardIllustration: AI_ARTWORK[ai.slug] ?? "",
          heroIllustration: AI_ARTWORK[ai.slug] ?? "",
        },
        seoTitle: ai.seoTitle,
        seoDescription: ai.seoDescription,
      })
      .onConflictDoNothing()
      .returning({ id: services.id });
    if (inserted.length > 0) aiServicesInserted++;
  }

  return { categoriesInserted, aiServicesInserted };
}

export async function listServiceCategories(db: UnityDb = getDb()) {
  return db
    .select()
    .from(serviceCategories)
    .orderBy(asc(serviceCategories.displayOrder), asc(serviceCategories.name));
}

export async function upsertServiceCategory(
  input: {
    id?: string;
    name: string;
    slug?: string;
    headline: string;
    description: string;
    icon: string;
    illustration?: string;
    heroImage?: string;
    displayOrder: number;
    showInNav: boolean;
    showOnHomepage: boolean;
    status: string;
    seoTitle?: string;
    seoDescription?: string;
    canonicalUrl?: string;
  },
  actorUserId?: string,
  db: UnityDb = getDb(),
) {
  const now = new Date();
  const slug = slugify(input.slug || input.name, `category-${Date.now()}`);
  const id = input.id?.trim() || `cat-${slug}`;

  await db.transaction(async (tx) => {
    await tx
      .insert(serviceCategories)
      .values({
        id,
        slug,
        name: input.name.trim(),
        headline: input.headline.trim(),
        description: input.description.trim(),
        icon: input.icon.trim() || "layers",
        illustration: input.illustration?.trim() || "",
        heroImage: input.heroImage?.trim() || "",
        displayOrder: input.displayOrder,
        showInNav: input.showInNav,
        showOnHomepage: input.showOnHomepage,
        status: input.status || "Draft",
        seoTitle: input.seoTitle?.trim() || "",
        seoDescription: input.seoDescription?.trim() || "",
        canonicalUrl: input.canonicalUrl?.trim() || "",
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: serviceCategories.id,
        set: {
          slug,
          name: input.name.trim(),
          headline: input.headline.trim(),
          description: input.description.trim(),
          icon: input.icon.trim() || "layers",
          illustration: input.illustration?.trim() || "",
          heroImage: input.heroImage?.trim() || "",
          displayOrder: input.displayOrder,
          showInNav: input.showInNav,
          showOnHomepage: input.showOnHomepage,
          status: input.status || "Draft",
          seoTitle: input.seoTitle?.trim() || "",
          seoDescription: input.seoDescription?.trim() || "",
          canonicalUrl: input.canonicalUrl?.trim() || "",
          updatedAt: now,
        },
      });

    if (actorUserId) {
      await tx.insert(auditLogs).values({
        actorUserId,
        action: "service_category.upsert",
        entityType: "service_categories",
        entityId: id,
        metadata: { status: input.status, slug },
      });
    }
  });

  return { id, slug };
}

export async function listCatalogServices(db: UnityDb = getDb()) {
  return db.select().from(services).orderBy(asc(services.displayOrder), desc(services.updatedAt));
}

export async function upsertCatalogService(
  input: {
    id?: string;
    slug?: string;
    title: string;
    subtitle: string;
    category: string;
    categoryId?: string | null;
    status: string;
    description: string;
    image?: string;
    displayOrder: number;
    featured: boolean;
    showOnHomepage: boolean;
    showInNav: boolean;
    heroConfig?: ServiceHeroConfig | null;
    contentConfig?: ServiceContentConfig | null;
    technicalConfig?: ServiceTechnicalConfig | null;
    mediaConfig?: ServiceMediaConfig | null;
    relationshipsConfig?: ServiceRelationshipsConfig | null;
    seoTitle?: string;
    seoDescription?: string;
    canonicalUrl?: string;
    ogTitle?: string;
    ogDescription?: string;
    ogImage?: string;
    robots?: string;
  },
  actorUserId?: string,
  db: UnityDb = getDb(),
) {
  const now = new Date();
  const slug = slugify(input.slug || input.title, `service-${Date.now()}`);
  const id = input.id?.trim() || `svc-${slug}`;
  const isPublished = input.status === "Published";

  await db.transaction(async (tx) => {
    await tx
      .insert(services)
      .values({
        id,
        slug,
        title: input.title.trim(),
        subtitle: input.subtitle.trim(),
        category: input.category.trim(),
        categoryId: input.categoryId || null,
        status: input.status || "Draft",
        description: input.description.trim(),
        image: input.image?.trim() || input.mediaConfig?.cardIllustration || "",
        displayOrder: input.displayOrder,
        featured: input.featured,
        showOnHomepage: input.showOnHomepage,
        showInNav: input.showInNav,
        heroConfig: input.heroConfig ?? null,
        contentConfig: input.contentConfig ?? null,
        technicalConfig: input.technicalConfig ?? null,
        mediaConfig: input.mediaConfig ?? null,
        relationshipsConfig: input.relationshipsConfig ?? null,
        seoTitle: input.seoTitle?.trim() || "",
        seoDescription: input.seoDescription?.trim() || "",
        canonicalUrl: input.canonicalUrl?.trim() || "",
        ogTitle: input.ogTitle?.trim() || "",
        ogDescription: input.ogDescription?.trim() || "",
        ogImage: input.ogImage?.trim() || "",
        robots: input.robots?.trim() || "index, follow",
        publishedAt: isPublished ? now : null,
        updatedBy: actorUserId ?? "",
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: services.id,
        set: {
          slug,
          title: input.title.trim(),
          subtitle: input.subtitle.trim(),
          category: input.category.trim(),
          categoryId: input.categoryId || null,
          status: input.status || "Draft",
          description: input.description.trim(),
          image: input.image?.trim() || input.mediaConfig?.cardIllustration || "",
          displayOrder: input.displayOrder,
          featured: input.featured,
          showOnHomepage: input.showOnHomepage,
          showInNav: input.showInNav,
          heroConfig: input.heroConfig ?? null,
          contentConfig: input.contentConfig ?? null,
          technicalConfig: input.technicalConfig ?? null,
          mediaConfig: input.mediaConfig ?? null,
          relationshipsConfig: input.relationshipsConfig ?? null,
          seoTitle: input.seoTitle?.trim() || "",
          seoDescription: input.seoDescription?.trim() || "",
          canonicalUrl: input.canonicalUrl?.trim() || "",
          ogTitle: input.ogTitle?.trim() || "",
          ogDescription: input.ogDescription?.trim() || "",
          ogImage: input.ogImage?.trim() || "",
          robots: input.robots?.trim() || "index, follow",
          ...(isPublished ? { publishedAt: now } : {}),
          updatedBy: actorUserId ?? "",
          updatedAt: now,
        },
      });

    if (actorUserId) {
      await tx.insert(auditLogs).values({
        actorUserId,
        action: "service.catalog.upsert",
        entityType: "services",
        entityId: id,
        metadata: { status: input.status, slug, categoryId: input.categoryId ?? null },
      });
    }
  });

  const [saved] = await db.select().from(services).where(eq(services.id, id)).limit(1);
  return saved!;
}

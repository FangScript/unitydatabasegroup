import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { hasPermission, type Permission } from "./rbac";
import type {
  ServiceContentConfig,
  ServiceHeroConfig,
  ServiceMediaConfig,
  ServiceRelationshipsConfig,
  ServiceTechnicalConfig,
} from "../db/schema";

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

async function requireCatalogSession(permission: Permission) {
  const token = readCookie(getRequestHeader("cookie"), "unity_admin_session");
  if (!token) throw new Error("Unauthorized");
  const isDevLocal =
    process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
  if (isDevLocal) {
    const { verifyDevSession } = await import("./dev-local-store.server");
    const email = verifyDevSession(token);
    if (!email) throw new Error("Unauthorized");
    return { userId: "dev-admin", email, role: "Super Admin" };
  }
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(token);
  if (!session) throw new Error("Unauthorized");
  if (!hasPermission(session.role, permission)) {
    throw new Error(`Forbidden: requires ${permission}`);
  }
  return session;
}

export type CatalogCategoryDto = {
  id: string;
  slug: string;
  name: string;
  headline: string;
  description: string;
  icon: string;
  illustration: string;
  heroImage: string;
  displayOrder: number;
  showInNav: boolean;
  showOnHomepage: boolean;
  status: string;
  seoTitle: string;
  seoDescription: string;
  canonicalUrl: string;
};

export type CatalogServiceDto = {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: string;
  categoryId: string | null;
  sourceKey: string;
  status: string;
  description: string;
  image: string;
  displayOrder: number;
  featured: boolean;
  showOnHomepage: boolean;
  showInNav: boolean;
  heroConfig: ServiceHeroConfig | null;
  contentConfig: ServiceContentConfig | null;
  technicalConfig: ServiceTechnicalConfig | null;
  mediaConfig: ServiceMediaConfig | null;
  relationshipsConfig: ServiceRelationshipsConfig | null;
  seoTitle: string;
  seoDescription: string;
  canonicalUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  robots: string;
};

export const getServicesCatalogWorkspaceFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<{
    ok: true;
    mode: "dev-local" | "postgres";
    categories: CatalogCategoryDto[];
    services: CatalogServiceDto[];
  }> => {
    await requireCatalogSession("cms:read");
    const isDevLocal =
      process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
    if (isDevLocal) {
      const { DEFAULT_SERVICE_CATEGORIES } = await import("./service-catalog");
      const { AI_SERVICES } = await import("./ai-services");
      return {
        ok: true,
        mode: "dev-local",
        categories: DEFAULT_SERVICE_CATEGORIES.map((c) => ({
          id: c.id,
          slug: c.slug,
          name: c.name,
          headline: c.headline,
          description: c.description,
          icon: c.icon,
          displayOrder: c.displayOrder,
          illustration: "",
          heroImage: "",
          showInNav: true,
          showOnHomepage: true,
          status: "Published",
          seoTitle: "",
          seoDescription: "",
          canonicalUrl: "",
        })),
        services: AI_SERVICES.map((ai) => ({
          id: ai.cmsId,
          slug: ai.slug,
          title: ai.name,
          subtitle: ai.tagline,
          category: "AI and Business Automation",
          categoryId: "cat-ai-automation",
          sourceKey: `ai:${ai.slug}`,
          status: ai.visible ? "Published" : "Draft",
          description: ai.description,
          image: "",
          displayOrder: ai.order,
          featured: ai.order <= 3,
          showOnHomepage: true,
          showInNav: true,
          heroConfig: {
            headline: ai.name,
            highlightedText: ai.tagline,
            supportingDescription: ai.description,
            primaryCtaLabel: ai.ctaLabel,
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
          mediaConfig: { serviceIcon: ai.icon },
          relationshipsConfig: {},
          seoTitle: ai.seoTitle,
          seoDescription: ai.seoDescription,
          canonicalUrl: "",
          ogTitle: "",
          ogDescription: "",
          ogImage: "",
          robots: "index, follow",
        })),
      };
    }

    const { listCatalogServices, listServiceCategories, reconcileDefaultServiceCatalog } =
      await import("../db/repositories/services-catalog.repository");
    await reconcileDefaultServiceCatalog();
    const [categories, services] = await Promise.all([
      listServiceCategories(),
      listCatalogServices(),
    ]);
    return { ok: true, mode: "postgres", categories, services };
  },
);

export const saveServiceCategoryFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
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
    }) => data,
  )
  .handler(async ({ data }) => {
    const perm: Permission = data.status === "Published" ? "cms:publish" : "cms:write";
    const session = await requireCatalogSession(perm);
    if (!data.name.trim()) throw new Error("Category name is required.");
    const { upsertServiceCategory } =
      await import("../db/repositories/services-catalog.repository");
    const res = await upsertServiceCategory(data, session.userId);
    const { emitCmsUpdate } = await import("./cms-events.server");
    emitCmsUpdate(data.status === "Published" ? "content.published" : "content.updated");
    return { ok: true, ...res };
  });

export const saveCatalogServiceFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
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
    }) => data,
  )
  .handler(async ({ data }) => {
    const perm: Permission = data.status === "Published" ? "cms:publish" : "cms:write";
    const session = await requireCatalogSession(perm);
    if (!data.title.trim()) throw new Error("Service name is required.");
    const { upsertCatalogService } = await import("../db/repositories/services-catalog.repository");
    const saved = await upsertCatalogService(data, session.userId);
    const { emitCmsUpdate } = await import("./cms-events.server");
    emitCmsUpdate(data.status === "Published" ? "content.published" : "content.updated");
    return { ok: true, service: saved };
  });

export const reconcileServiceCatalogFn = createServerFn({ method: "POST" }).handler(async () => {
  await requireCatalogSession("cms:write");
  const { reconcileDefaultServiceCatalog } =
    await import("../db/repositories/services-catalog.repository");
  const summary = await reconcileDefaultServiceCatalog();
  const { emitCmsUpdate } = await import("./cms-events.server");
  emitCmsUpdate("content.updated");
  return { ok: true, ...summary };
});

export type PublicAiServiceSnapshot = {
  slug: string;
  cmsId: string;
  name: string;
  tagline: string;
  description: string;
  explanation: string;
  icon: string;
  illustration: string;
  capabilities: string[];
  benefits: string[];
  useCases: { title: string; description: string }[];
  process: { title: string; detail: string }[];
  faqs: { question: string; answer: string }[];
  ctaLabel: string;
  seoTitle: string;
  seoDescription: string;
  canonicalUrl: string;
  source: "postgres" | "default";
};

const AI_DEFAULT_ARTWORK: Record<string, string> = {
  "agentic-workflow-engineering": "/assets/ai-agentic-workflows.webp",
  "enterprise-knowledge-intelligence": "/assets/ai-rag-knowledge.webp",
  "intelligent-document-processing": "/assets/ai-document-processing.webp",
  "ai-customer-operations": "/assets/ai-customer-ops.webp",
  "business-process-orchestration": "/assets/ai-process-orchestration.webp",
  "llm-integration-evaluation": "/assets/ai-llm-evaluation.webp",
  "ai-observability-governance": "/assets/ai-observability-governance.webp",
};

/**
 * Public SSR loader for `/services/ai-business-automation/$aiSlug`.
 * Returns the published DB-backed projection merged over rich defaults — never exposes drafts.
 */
export const getPublicAiServiceDetailFn = createServerFn({ method: "GET" })
  .validator((data: { aiSlug: string }) => data)
  .handler(async ({ data }): Promise<PublicAiServiceSnapshot | null> => {
    const { getAiServiceBySlug } = await import("./ai-services");
    const base = getAiServiceBySlug(data.aiSlug);
    const defaultImg = AI_DEFAULT_ARTWORK[data.aiSlug] ?? "/assets/division-ai-automation.webp";

    const isDevLocal =
      process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
    if (!isDevLocal) {
      const { isDbTemporarilyUnreachable, markDbUnreachable } = await import("../db/client.server");
      if (!isDbTemporarilyUnreachable()) {
        try {
          const { listCatalogServices } =
            await import("../db/repositories/services-catalog.repository");
          const rows = await listCatalogServices();
          const match = rows.find(
            (r) =>
              r.status === "Published" &&
              (r.slug === data.aiSlug || r.sourceKey === `ai:${data.aiSlug}`),
          );
          if (match) {
            return {
              slug: match.slug,
              cmsId: match.id,
              name: match.title,
              tagline: match.subtitle || base?.tagline || "",
              description: match.description || base?.description || "",
              explanation: match.contentConfig?.overview || base?.explanation || match.description,
              icon: match.mediaConfig?.serviceIcon || base?.icon || "sparkles",
              illustration: match.mediaConfig?.heroIllustration || match.image || defaultImg,
              capabilities:
                match.contentConfig?.coreCapabilities &&
                match.contentConfig.coreCapabilities.length > 0
                  ? match.contentConfig.coreCapabilities
                  : (base?.capabilities ?? []),
              benefits:
                match.contentConfig?.benefits && match.contentConfig.benefits.length > 0
                  ? match.contentConfig.benefits
                  : (base?.benefits ?? []),
              useCases:
                match.contentConfig?.useCases && match.contentConfig.useCases.length > 0
                  ? match.contentConfig.useCases
                  : (base?.useCases ?? []),
              process:
                match.technicalConfig?.workflowSteps &&
                match.technicalConfig.workflowSteps.length > 0
                  ? match.technicalConfig.workflowSteps
                  : (base?.process ?? []),
              faqs:
                match.contentConfig?.faqs && match.contentConfig.faqs.length > 0
                  ? match.contentConfig.faqs
                  : (base?.faqs ?? []),
              ctaLabel:
                match.heroConfig?.primaryCtaLabel || base?.ctaLabel || `Discuss ${match.title}`,
              seoTitle: match.seoTitle || base?.seoTitle || match.title,
              seoDescription: match.seoDescription || base?.seoDescription || match.description,
              canonicalUrl: match.canonicalUrl || "",
              source: "postgres",
            };
          }
        } catch (err) {
          markDbUnreachable(err);
          // Fall through to verified default definition when DB is unreachable
        }
      }
    }

    if (!base) return null;
    return {
      slug: base.slug,
      cmsId: base.cmsId,
      name: base.name,
      tagline: base.tagline,
      description: base.description,
      explanation: base.explanation,
      icon: base.icon,
      illustration: defaultImg,
      capabilities: base.capabilities,
      benefits: base.benefits,
      useCases: base.useCases,
      process: base.process,
      faqs: base.faqs,
      ctaLabel: base.ctaLabel,
      seoTitle: base.seoTitle,
      seoDescription: base.seoDescription,
      canonicalUrl: "",
      source: "default",
    };
  });

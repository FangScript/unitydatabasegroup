import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { hasPermission, type Permission } from "./rbac";
import { createDefaultHomepageConfig, type HomepageConfig } from "./homepage-config";
import { DEFAULT_SERVICE_CATEGORIES } from "./service-catalog";
import { AI_SERVICES } from "./ai-services";

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

async function requireHomepageSession(permission: Permission) {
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

export type PublicHomepageSnapshotDto = {
  config: HomepageConfig;
  categories: Array<{
    id: string;
    slug: string;
    name: string;
    headline: string;
    description: string;
    icon: string;
    illustration: string;
    displayOrder: number;
  }>;
  aiServices: Array<{
    id: string;
    slug: string;
    title: string;
    subtitle: string;
    description: string;
    ctaLabel: string;
    capabilities: string[];
    overview: string;
    icon: string;
  }>;
  featuredServices: Array<{
    id: string;
    slug: string;
    title: string;
    subtitle: string;
    description: string;
    category: string;
    image: string;
  }>;
  caseStudies: Array<{
    id: string;
    title: string;
    subtitle: string;
    category: string;
    content: string;
    image: string;
  }>;
  insights: Array<{
    id: string;
    title: string;
    subtitle: string;
    category: string;
    content: string;
    image: string;
  }>;
  trainings: Array<{
    id: string;
    title: string;
    subtitle: string;
    category: string;
    content: string;
  }>;
  careers: Array<{ id: string; title: string; subtitle: string; category: string; source: string }>;
};

function buildFallbackSnapshot(): PublicHomepageSnapshotDto {
  return {
    config: createDefaultHomepageConfig(),
    categories: DEFAULT_SERVICE_CATEGORIES.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      headline: c.headline,
      description: c.description,
      icon: c.icon,
      illustration: "",
      displayOrder: c.displayOrder,
    })),
    aiServices: AI_SERVICES.filter((a) => a.visible).map((a) => ({
      id: a.cmsId,
      slug: a.slug,
      title: a.name,
      subtitle: a.tagline,
      description: a.description,
      ctaLabel: a.ctaLabel,
      capabilities: a.capabilities,
      overview: a.explanation,
      icon: a.icon,
    })),
    featuredServices: [],
    caseStudies: [],
    insights: [],
    trainings: [],
    careers: [],
  };
}

/** Public SSR loader — returns published snapshot only (never drafts or private data). */
export const getPublicHomepageSnapshotFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicHomepageSnapshotDto> => {
    const isDevLocal =
      process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
    if (isDevLocal) {
      return buildFallbackSnapshot();
    }
    const { isDbTemporarilyUnreachable, markDbUnreachable } = await import("../db/client.server");
    if (isDbTemporarilyUnreachable()) {
      return buildFallbackSnapshot();
    }
    try {
      const { getPublicHomepageSnapshot } = await import("../db/repositories/homepage.repository");
      const snap = await getPublicHomepageSnapshot();
      return {
        config: snap.config,
        categories: snap.categories.map((c) => ({
          id: c.id,
          slug: c.slug,
          name: c.name,
          headline: c.headline,
          description: c.description,
          icon: c.icon,
          illustration: c.illustration,
          displayOrder: c.displayOrder,
        })),
        aiServices: snap.aiServices.map((s) => ({
          id: s.id,
          slug: s.slug,
          title: s.title,
          subtitle: s.subtitle,
          description: s.description,
          ctaLabel: s.heroConfig?.primaryCtaLabel || `Explore ${s.title}`,
          capabilities: s.contentConfig?.coreCapabilities ?? [],
          overview: s.contentConfig?.overview || s.description,
          icon: s.mediaConfig?.serviceIcon || "sparkles",
        })),
        featuredServices: snap.featuredServices.map((s) => ({
          id: s.id,
          slug: s.slug,
          title: s.title,
          subtitle: s.subtitle,
          description: s.description,
          category: s.category,
          image: s.image || s.mediaConfig?.cardIllustration || "",
        })),
        caseStudies: snap.caseStudies.map((r) => ({
          id: r.id,
          title: r.title,
          subtitle: r.subtitle,
          category: r.category,
          content: r.content,
          image: r.image,
        })),
        insights: snap.insights.map((r) => ({
          id: r.id,
          title: r.title,
          subtitle: r.subtitle,
          category: r.category,
          content: r.content,
          image: r.image,
        })),
        trainings: snap.trainings.map((r) => ({
          id: r.id,
          title: r.title,
          subtitle: r.subtitle,
          category: r.category,
          content: r.content,
        })),
        careers: snap.careers.map((r) => ({
          id: r.id,
          title: r.title,
          subtitle: r.subtitle,
          category: r.category,
          source: r.source,
        })),
      };
    } catch (err) {
      markDbUnreachable(err);
      return buildFallbackSnapshot();
    }
  },
);

export const getHomepageManagerFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireHomepageSession("cms:read");
  const isDevLocal =
    process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
  if (isDevLocal) {
    const def = createDefaultHomepageConfig();
    return { ok: true, mode: "dev-local" as const, draft: def, published: def, revisions: [] };
  }
  const { getHomepageDraftAndPublished } = await import("../db/repositories/homepage.repository");
  const state = await getHomepageDraftAndPublished();
  return { ok: true, mode: "postgres" as const, ...state };
});

export const saveHomepageDraftFn = createServerFn({ method: "POST" })
  .validator((data: { config: HomepageConfig; expectedVersion: number }) => data)
  .handler(async ({ data }) => {
    const session = await requireHomepageSession("cms:write");
    const isDevLocal =
      process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
    if (isDevLocal) {
      return {
        ok: true,
        draft: { ...data.config, version: data.expectedVersion + 1, status: "Draft" as const },
      };
    }
    const { saveHomepageDraft } = await import("../db/repositories/homepage.repository");
    const draft = await saveHomepageDraft({
      config: data.config,
      expectedVersion: data.expectedVersion,
      actorUserId: session.userId,
    });
    return { ok: true, draft };
  });

export const publishHomepageFn = createServerFn({ method: "POST" })
  .validator((data: { expectedVersion?: number }) => data)
  .handler(async ({ data }) => {
    const session = await requireHomepageSession("cms:publish");
    const { publishHomepageConfig } = await import("../db/repositories/homepage.repository");
    const published = await publishHomepageConfig({
      ...(typeof data.expectedVersion === "number"
        ? { expectedVersion: data.expectedVersion }
        : {}),
      actorUserId: session.userId,
    });
    // Emit ONLY AFTER transaction commits
    const { emitCmsUpdate } = await import("./cms-events.server");
    emitCmsUpdate("content.published");
    return { ok: true, published };
  });

export const restoreHomepageRevisionFn = createServerFn({ method: "POST" })
  .validator((data: { config: HomepageConfig; expectedVersion: number }) => data)
  .handler(async ({ data }) => {
    const session = await requireHomepageSession("cms:write");
    const isDevLocal =
      process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
    if (isDevLocal) {
      return {
        ok: true,
        draft: { ...data.config, version: data.expectedVersion + 1, status: "Draft" as const },
      };
    }
    const { saveHomepageDraft } = await import("../db/repositories/homepage.repository");
    const draft = await saveHomepageDraft({
      config: { ...data.config, status: "Draft" },
      expectedVersion: data.expectedVersion,
      actorUserId: session.userId,
    });
    return { ok: true, draft };
  });

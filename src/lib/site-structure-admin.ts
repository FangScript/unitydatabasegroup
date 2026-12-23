import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { hasPermission, type Permission } from "./rbac";
import {
  DEFAULT_FOOTER_CONFIG,
  DEFAULT_NAV_CONFIG,
  type FooterConfig,
  type NavItemConfig,
} from "./site-structure-types";

export { DEFAULT_FOOTER_CONFIG, DEFAULT_NAV_CONFIG };
export type { FooterConfig, NavItemConfig };

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

async function requireStructureSession(permission: Permission) {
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

function isDevLocal() {
  return process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
}

function devEnvelope<T>(data: T, version = 1, status: "Draft" | "Published" = "Published") {
  const now = new Date().toISOString();
  return {
    version,
    status,
    data,
    updatedAt: now,
    updatedBy: "dev-admin",
    publishedAt: status === "Published" ? now : null,
    publishedBy: status === "Published" ? "dev-admin" : null,
  };
}

/** Public SSR loader — returns published navigation & footer ONLY (never drafts). */
export const getPublicSiteStructureFn = createServerFn({ method: "GET" }).handler(async () => {
  if (isDevLocal()) {
    return { navigation: DEFAULT_NAV_CONFIG, footer: DEFAULT_FOOTER_CONFIG };
  }
  const { isDbTemporarilyUnreachable, markDbUnreachable } = await import("../db/client.server");
  if (isDbTemporarilyUnreachable()) {
    return { navigation: DEFAULT_NAV_CONFIG, footer: DEFAULT_FOOTER_CONFIG };
  }
  try {
    const { footerEditorial, navigationEditorial } =
      await import("../db/repositories/site-structure.repository");
    const [navigation, footer] = await Promise.all([
      navigationEditorial.getPublicPublished(),
      footerEditorial.getPublicPublished(),
    ]);
    return { navigation, footer };
  } catch (err) {
    markDbUnreachable(err);
    return { navigation: DEFAULT_NAV_CONFIG, footer: DEFAULT_FOOTER_CONFIG };
  }
});

// ======================== NAVIGATION EDITORIAL LIFECYCLE ========================

export const getNavigationEditorialFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireStructureSession("cms:read");
  if (isDevLocal()) {
    const env = devEnvelope(DEFAULT_NAV_CONFIG);
    return { ok: true, draft: env, published: env, hasUnpublishedChanges: false, revisions: [] };
  }
  const { navigationEditorial } = await import("../db/repositories/site-structure.repository");
  const state = await navigationEditorial.getState();
  return { ok: true, ...state };
});

export const saveNavigationDraftFn = createServerFn({ method: "POST" })
  .validator((data: { items: NavItemConfig[]; expectedVersion: number; note?: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireStructureSession("cms:write");
    if (isDevLocal()) {
      return { ok: true, draft: devEnvelope(data.items, data.expectedVersion + 1, "Draft") };
    }
    const { navigationEditorial } = await import("../db/repositories/site-structure.repository");
    const draft = await navigationEditorial.saveDraft({
      data: data.items,
      expectedVersion: data.expectedVersion,
      actorUserId: session.userId,
      ...(data.note ? { note: data.note } : {}),
    });
    return { ok: true, draft };
  });

export const discardNavigationDraftFn = createServerFn({ method: "POST" })
  .validator((data: { expectedVersion: number }) => data)
  .handler(async ({ data }) => {
    const session = await requireStructureSession("cms:write");
    if (isDevLocal()) {
      return { ok: true, draft: devEnvelope(DEFAULT_NAV_CONFIG, data.expectedVersion + 1) };
    }
    const { navigationEditorial } = await import("../db/repositories/site-structure.repository");
    const draft = await navigationEditorial.discardDraft({
      expectedVersion: data.expectedVersion,
      actorUserId: session.userId,
    });
    return { ok: true, draft };
  });

export const publishNavigationFn = createServerFn({ method: "POST" })
  .validator((data: { expectedVersion?: number }) => data)
  .handler(async ({ data }) => {
    const session = await requireStructureSession("cms:publish");
    if (isDevLocal()) {
      return {
        ok: true,
        published: devEnvelope(DEFAULT_NAV_CONFIG, data.expectedVersion ?? 1, "Published"),
      };
    }
    const { navigationEditorial } = await import("../db/repositories/site-structure.repository");
    const published = await navigationEditorial.publish({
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

export const restoreNavigationRevisionFn = createServerFn({ method: "POST" })
  .validator(
    (data: { items: NavItemConfig[]; expectedVersion: number; revisionVersion: number }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireStructureSession("cms:write");
    if (isDevLocal()) {
      return { ok: true, draft: devEnvelope(data.items, data.expectedVersion + 1, "Draft") };
    }
    const { navigationEditorial } = await import("../db/repositories/site-structure.repository");
    const draft = await navigationEditorial.restoreRevisionAsDraft({
      snapshot: data.items,
      expectedVersion: data.expectedVersion,
      revisionVersion: data.revisionVersion,
      actorUserId: session.userId,
    });
    return { ok: true, draft };
  });

// ======================== FOOTER EDITORIAL LIFECYCLE ========================

export const getFooterEditorialFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireStructureSession("cms:read");
  if (isDevLocal()) {
    const env = devEnvelope(DEFAULT_FOOTER_CONFIG);
    return { ok: true, draft: env, published: env, hasUnpublishedChanges: false, revisions: [] };
  }
  const { footerEditorial } = await import("../db/repositories/site-structure.repository");
  const state = await footerEditorial.getState();
  return { ok: true, ...state };
});

export const saveFooterDraftFn = createServerFn({ method: "POST" })
  .validator((data: { config: FooterConfig; expectedVersion: number; note?: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireStructureSession("cms:write");
    if (isDevLocal()) {
      return { ok: true, draft: devEnvelope(data.config, data.expectedVersion + 1, "Draft") };
    }
    const { footerEditorial } = await import("../db/repositories/site-structure.repository");
    const draft = await footerEditorial.saveDraft({
      data: data.config,
      expectedVersion: data.expectedVersion,
      actorUserId: session.userId,
      ...(data.note ? { note: data.note } : {}),
    });
    return { ok: true, draft };
  });

export const discardFooterDraftFn = createServerFn({ method: "POST" })
  .validator((data: { expectedVersion: number }) => data)
  .handler(async ({ data }) => {
    const session = await requireStructureSession("cms:write");
    if (isDevLocal()) {
      return { ok: true, draft: devEnvelope(DEFAULT_FOOTER_CONFIG, data.expectedVersion + 1) };
    }
    const { footerEditorial } = await import("../db/repositories/site-structure.repository");
    const draft = await footerEditorial.discardDraft({
      expectedVersion: data.expectedVersion,
      actorUserId: session.userId,
    });
    return { ok: true, draft };
  });

export const publishFooterFn = createServerFn({ method: "POST" })
  .validator((data: { expectedVersion?: number }) => data)
  .handler(async ({ data }) => {
    const session = await requireStructureSession("cms:publish");
    if (isDevLocal()) {
      return {
        ok: true,
        published: devEnvelope(DEFAULT_FOOTER_CONFIG, data.expectedVersion ?? 1, "Published"),
      };
    }
    const { footerEditorial } = await import("../db/repositories/site-structure.repository");
    const published = await footerEditorial.publish({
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

export const restoreFooterRevisionFn = createServerFn({ method: "POST" })
  .validator(
    (data: { config: FooterConfig; expectedVersion: number; revisionVersion: number }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireStructureSession("cms:write");
    if (isDevLocal()) {
      return { ok: true, draft: devEnvelope(data.config, data.expectedVersion + 1, "Draft") };
    }
    const { footerEditorial } = await import("../db/repositories/site-structure.repository");
    const draft = await footerEditorial.restoreRevisionAsDraft({
      snapshot: data.config,
      expectedVersion: data.expectedVersion,
      revisionVersion: data.revisionVersion,
      actorUserId: session.userId,
    });
    return { ok: true, draft };
  });

// ======================== BACKWARD-COMPATIBLE ALIASES ========================

export const getNavigationConfigFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireStructureSession("cms:read");
  if (isDevLocal()) return { ok: true, items: DEFAULT_NAV_CONFIG };
  const { navigationEditorial } = await import("../db/repositories/site-structure.repository");
  const state = await navigationEditorial.getState();
  return { ok: true, items: state.draft.data };
});

export const saveNavigationConfigFn = createServerFn({ method: "POST" })
  .validator((data: { items: NavItemConfig[] }) => data)
  .handler(async ({ data }) => {
    const session = await requireStructureSession("cms:publish");
    if (isDevLocal()) return { ok: true, items: data.items };
    const { navigationEditorial } = await import("../db/repositories/site-structure.repository");
    const current = await navigationEditorial.getState();
    const saved = await navigationEditorial.saveDraft({
      data: data.items,
      expectedVersion: current.draft.version,
      actorUserId: session.userId,
    });
    await navigationEditorial.publish({
      expectedVersion: saved.version,
      actorUserId: session.userId,
    });
    const { emitCmsUpdate } = await import("./cms-events.server");
    emitCmsUpdate("content.published");
    return { ok: true, items: data.items };
  });

export const getFooterConfigFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireStructureSession("cms:read");
  if (isDevLocal()) return { ok: true, config: DEFAULT_FOOTER_CONFIG };
  const { footerEditorial } = await import("../db/repositories/site-structure.repository");
  const state = await footerEditorial.getState();
  return { ok: true, config: state.draft.data };
});

export const saveFooterConfigFn = createServerFn({ method: "POST" })
  .validator((data: { config: FooterConfig }) => data)
  .handler(async ({ data }) => {
    const session = await requireStructureSession("cms:publish");
    if (isDevLocal()) return { ok: true, config: data.config };
    const { footerEditorial } = await import("../db/repositories/site-structure.repository");
    const current = await footerEditorial.getState();
    const saved = await footerEditorial.saveDraft({
      data: data.config,
      expectedVersion: current.draft.version,
      actorUserId: session.userId,
    });
    await footerEditorial.publish({
      expectedVersion: saved.version,
      actorUserId: session.userId,
    });
    const { emitCmsUpdate } = await import("./cms-events.server");
    emitCmsUpdate("content.published");
    return { ok: true, config: data.config };
  });

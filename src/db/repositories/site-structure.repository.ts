import { desc, eq } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import { auditLogs, contentRevisions, siteSettings } from "../schema";
import {
  DEFAULT_FOOTER_CONFIG,
  DEFAULT_NAV_CONFIG,
  type FooterConfig,
  type NavItemConfig,
} from "@/lib/site-structure-types";

export type EditorialEnvelope<T> = {
  version: number;
  status: "Draft" | "Published";
  data: T;
  updatedAt: string;
  updatedBy: string;
  publishedAt: string | null;
  publishedBy: string | null;
};

export type EditorialRevision<T> = {
  id: string;
  version: number;
  createdAt: string;
  createdBy: string;
  snapshot: EditorialEnvelope<T>;
};

export type EditorialState<T> = {
  draft: EditorialEnvelope<T>;
  published: EditorialEnvelope<T>;
  revisions: EditorialRevision<T>[];
  hasUnpublishedChanges: boolean;
};

const NAV_LEGACY_KEY = "site_navigation_config";
const NAV_DRAFT_KEY = "site_navigation_config_draft";
const NAV_PUBLISHED_KEY = "site_navigation_config_published";

const FOOTER_LEGACY_KEY = "site_footer_config";
const FOOTER_DRAFT_KEY = "site_footer_config_draft";
const FOOTER_PUBLISHED_KEY = "site_footer_config_published";

function makeDefaultEnvelope<T>(data: T, status: "Draft" | "Published"): EditorialEnvelope<T> {
  const now = new Date().toISOString();
  return {
    version: 1,
    status,
    data,
    updatedAt: now,
    updatedBy: "system",
    publishedAt: status === "Published" ? now : null,
    publishedBy: status === "Published" ? "system" : null,
  };
}

function isEnvelope<T>(raw: unknown): raw is EditorialEnvelope<T> {
  return (
    !!raw && typeof raw === "object" && !Array.isArray(raw) && "version" in raw && "data" in raw
  );
}

async function readRaw(key: string, db: UnityDb): Promise<unknown | null> {
  const [row] = await db
    .select({ navItems: siteSettings.navItems })
    .from(siteSettings)
    .where(eq(siteSettings.id, key))
    .limit(1);
  return row?.navItems ?? null;
}

async function readEnvelope<T>(
  key: string,
  legacyKey: string,
  isLegacyData: (raw: unknown) => raw is T,
  db: UnityDb,
): Promise<EditorialEnvelope<T> | null> {
  const raw = await readRaw(key, db);
  if (isEnvelope<T>(raw)) return raw;
  const legacy = await readRaw(legacyKey, db);
  if (isEnvelope<T>(legacy)) return legacy;
  if (legacy && isLegacyData(legacy)) {
    return makeDefaultEnvelope(legacy, "Published");
  }
  return null;
}

async function writeEnvelope<T>(
  key: string,
  envelope: EditorialEnvelope<T>,
  now: Date,
  tx: UnityDb,
) {
  await tx
    .insert(siteSettings)
    .values({
      id: key,
      navItems: envelope as unknown as { label: string; to: string }[],
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: siteSettings.id,
      set: {
        navItems: envelope as unknown as { label: string; to: string }[],
        updatedAt: now,
      },
    });
}

function createEditorialOps<T>(opts: {
  name: "navigation" | "footer";
  collection: "site_navigation" | "site_footer";
  recordId: string;
  draftKey: string;
  publishedKey: string;
  legacyKey: string;
  fallback: T;
  isLegacyData: (raw: unknown) => raw is T;
}) {
  async function getState(db: UnityDb = getDb()): Promise<EditorialState<T>> {
    const [draftRow, publishedRow, revisions] = await Promise.all([
      readEnvelope<T>(opts.draftKey, opts.legacyKey, opts.isLegacyData, db),
      readEnvelope<T>(opts.publishedKey, opts.legacyKey, opts.isLegacyData, db),
      db
        .select()
        .from(contentRevisions)
        .where(eq(contentRevisions.collection, opts.collection))
        .orderBy(desc(contentRevisions.version))
        .limit(30),
    ]);
    const published = publishedRow ?? makeDefaultEnvelope(opts.fallback, "Published");
    const draft = draftRow ?? { ...published, status: "Published" as const };
    const hasUnpublishedChanges =
      JSON.stringify(draft.data) !== JSON.stringify(published.data) || draft.status === "Draft";
    return {
      draft,
      published,
      hasUnpublishedChanges,
      revisions: revisions.map((r) => ({
        id: r.id,
        version: r.version,
        createdAt: r.createdAt.toISOString(),
        createdBy: r.createdBy ?? "system",
        snapshot: r.snapshot as EditorialEnvelope<T>,
      })),
    };
  }

  async function saveDraft(
    input: { data: T; expectedVersion: number; actorUserId: string; note?: string },
    db: UnityDb = getDb(),
  ): Promise<EditorialEnvelope<T>> {
    const now = new Date();
    return db.transaction(async (tx) => {
      const txDb = tx as unknown as UnityDb;
      const existing = await readEnvelope<T>(
        opts.draftKey,
        opts.legacyKey,
        opts.isLegacyData,
        txDb,
      );
      const currentVersion = existing?.version ?? 1;
      if (existing && currentVersion !== input.expectedVersion) {
        throw new Error(
          `Concurrent edit conflict: expected ${opts.name} v${input.expectedVersion}, found v${currentVersion}. Reload before saving.`,
        );
      }
      const next: EditorialEnvelope<T> = {
        version: currentVersion + 1,
        status: "Draft",
        data: input.data,
        updatedAt: now.toISOString(),
        updatedBy: input.actorUserId,
        publishedAt: existing?.publishedAt ?? null,
        publishedBy: existing?.publishedBy ?? null,
      };
      await writeEnvelope(opts.draftKey, next, now, txDb);
      await tx.insert(auditLogs).values({
        actorUserId: input.actorUserId,
        action: `${opts.name}.draft.save`,
        entityType: opts.collection,
        entityId: opts.draftKey,
        metadata: { version: next.version, note: input.note ?? "" },
      });
      return next;
    });
  }

  async function discardDraft(
    input: { expectedVersion: number; actorUserId: string },
    db: UnityDb = getDb(),
  ): Promise<EditorialEnvelope<T>> {
    const now = new Date();
    return db.transaction(async (tx) => {
      const txDb = tx as unknown as UnityDb;
      const existing = await readEnvelope<T>(
        opts.draftKey,
        opts.legacyKey,
        opts.isLegacyData,
        txDb,
      );
      const currentVersion = existing?.version ?? 1;
      if (existing && currentVersion !== input.expectedVersion) {
        throw new Error(
          `Concurrent edit conflict: expected ${opts.name} v${input.expectedVersion}, found v${currentVersion}. Reload before discarding.`,
        );
      }
      const published =
        (await readEnvelope<T>(opts.publishedKey, opts.legacyKey, opts.isLegacyData, txDb)) ??
        makeDefaultEnvelope(opts.fallback, "Published");
      const reset: EditorialEnvelope<T> = {
        ...published,
        version: currentVersion + 1,
        status: "Published",
        updatedAt: now.toISOString(),
        updatedBy: input.actorUserId,
      };
      await writeEnvelope(opts.draftKey, reset, now, txDb);
      await tx.insert(auditLogs).values({
        actorUserId: input.actorUserId,
        action: `${opts.name}.draft.discard`,
        entityType: opts.collection,
        entityId: opts.draftKey,
        metadata: { version: reset.version, revertedToPublishedVersion: published.version },
      });
      return reset;
    });
  }

  async function publish(
    input: { expectedVersion?: number; actorUserId: string },
    db: UnityDb = getDb(),
  ): Promise<EditorialEnvelope<T>> {
    const now = new Date();
    return db.transaction(async (tx) => {
      const txDb = tx as unknown as UnityDb;
      const draft =
        (await readEnvelope<T>(opts.draftKey, opts.legacyKey, opts.isLegacyData, txDb)) ??
        makeDefaultEnvelope(opts.fallback, "Draft");
      if (typeof input.expectedVersion === "number" && draft.version !== input.expectedVersion) {
        throw new Error(
          `Publish conflict: expected ${opts.name} v${input.expectedVersion}, found v${draft.version}. Reload before publishing.`,
        );
      }
      const published: EditorialEnvelope<T> = {
        ...draft,
        status: "Published",
        updatedAt: now.toISOString(),
        updatedBy: input.actorUserId,
        publishedAt: now.toISOString(),
        publishedBy: input.actorUserId,
      };
      await writeEnvelope(opts.publishedKey, published, now, txDb);
      await writeEnvelope(opts.draftKey, published, now, txDb);
      await tx.insert(contentRevisions).values({
        collection: opts.collection,
        recordId: opts.recordId,
        version: published.version,
        snapshot: published,
        createdBy: input.actorUserId,
      });
      await tx.insert(auditLogs).values({
        actorUserId: input.actorUserId,
        action: `${opts.name}.publish`,
        entityType: opts.collection,
        entityId: opts.publishedKey,
        metadata: { version: published.version },
      });
      return published;
    });
  }

  async function restoreRevisionAsDraft(
    input: { snapshot: T; expectedVersion: number; revisionVersion: number; actorUserId: string },
    db: UnityDb = getDb(),
  ): Promise<EditorialEnvelope<T>> {
    const saved = await saveDraft(
      {
        data: input.snapshot,
        expectedVersion: input.expectedVersion,
        actorUserId: input.actorUserId,
        note: `Restored revision v${input.revisionVersion} as draft`,
      },
      db,
    );
    await db.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: `${opts.name}.revision.restore`,
      entityType: opts.collection,
      entityId: opts.draftKey,
      metadata: { restoredFromVersion: input.revisionVersion, newDraftVersion: saved.version },
    });
    return saved;
  }

  async function getPublicPublished(db: UnityDb = getDb()): Promise<T> {
    const published = await readEnvelope<T>(
      opts.publishedKey,
      opts.legacyKey,
      opts.isLegacyData,
      db,
    );
    return published?.data ?? opts.fallback;
  }

  return { getState, saveDraft, discardDraft, publish, restoreRevisionAsDraft, getPublicPublished };
}

export const navigationEditorial = createEditorialOps<NavItemConfig[]>({
  name: "navigation",
  collection: "site_navigation",
  recordId: "global-header",
  draftKey: NAV_DRAFT_KEY,
  publishedKey: NAV_PUBLISHED_KEY,
  legacyKey: NAV_LEGACY_KEY,
  fallback: DEFAULT_NAV_CONFIG,
  isLegacyData: (raw): raw is NavItemConfig[] => Array.isArray(raw) && raw.length > 0,
});

export const footerEditorial = createEditorialOps<FooterConfig>({
  name: "footer",
  collection: "site_footer",
  recordId: "global-footer",
  draftKey: FOOTER_DRAFT_KEY,
  publishedKey: FOOTER_PUBLISHED_KEY,
  legacyKey: FOOTER_LEGACY_KEY,
  fallback: DEFAULT_FOOTER_CONFIG,
  isLegacyData: (raw): raw is FooterConfig =>
    !!raw && typeof raw === "object" && !Array.isArray(raw) && "companyDescription" in raw,
});

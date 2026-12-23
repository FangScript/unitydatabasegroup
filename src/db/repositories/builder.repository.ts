import { and, desc, eq } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  auditLogs,
  pageBuilderRevisions,
  pageDocuments,
  pagePublications,
  pages,
  pageTemplates,
  reusableBlocks,
} from "../schema";
import { buildPublicPageDocument, SYSTEM_TEMPLATES } from "../../lib/builder/templates";
import type { BuilderDocument, BuilderNode } from "../../lib/builder/types";
import { createNode } from "../../lib/builder/tree-ops";

const RESERVED_PREFIXES = ["/admin", "/api", "/assets", "/_build"];
const RESERVED_EXACT = new Set(["/sitemap.xml", "/robots.txt", "/favicon.ico"]);

export function normalizeSlug(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === "/" || trimmed === "") return "/";
  const withSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withSlash
    .replace(/[^a-z0-9/-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/\/$/, "");
}

export function assertAllowedNewSlug(slug: string): string {
  const clean = normalizeSlug(slug);
  if (clean === "/") {
    throw new Error('The root path "/" is already used by the Home page.');
  }
  if (
    RESERVED_EXACT.has(clean) ||
    RESERVED_PREFIXES.some((p) => clean === p || clean.startsWith(`${p}/`))
  ) {
    throw new Error(`Slug "${clean}" is reserved by the application.`);
  }
  return clean;
}

export async function ensureSystemTemplates(db: UnityDb = getDb()) {
  const existing = await db.select({ id: pageTemplates.id }).from(pageTemplates);
  const existingSet = new Set(existing.map((r) => r.id));
  for (const tpl of SYSTEM_TEMPLATES) {
    if (!existingSet.has(tpl.id)) {
      await db
        .insert(pageTemplates)
        .values({
          id: tpl.id,
          name: tpl.name,
          category: tpl.category,
          description: tpl.description,
          isSystem: true,
          tree: tpl.build("template"),
          createdBy: "system",
        })
        .onConflictDoNothing();
    }
  }
}

const CORE_PUBLIC_SLUGS = new Set([
  "/",
  "/services",
  "/solutions",
  "/how-we-work",
  "/about",
  "/careers",
  "/case-studies",
  "/insights",
  "/contact",
  "/privacy",
  "/terms",
]);

export function validateBuilderDocument(tree: BuilderDocument): void {
  if (!tree || typeof tree !== "object" || !Array.isArray(tree.children)) {
    throw new Error("Invalid BuilderDocument structure.");
  }
  const seenIds = new Set<string>();
  let totalNodes = 0;

  const walk = (nodes: BuilderNode[], depth: number) => {
    if (depth > 24) {
      throw new Error("BuilderDocument exceeds maximum nesting depth (24).");
    }
    for (const node of nodes) {
      totalNodes++;
      if (totalNodes > 500) {
        throw new Error("BuilderDocument exceeds maximum node count (500).");
      }
      if (!node.id || typeof node.id !== "string") {
        throw new Error("Every builder node must have a valid string ID.");
      }
      if (seenIds.has(node.id)) {
        throw new Error(`Duplicate builder node ID detected: "${node.id}".`);
      }
      seenIds.add(node.id);

      for (const urlKey of ["href", "src", "ctaHref", "primaryHref", "secondaryHref", "imageSrc"]) {
        const v = node.props?.[urlKey];
        if (typeof v === "string") {
          const lower = v.trim().toLowerCase();
          if (lower.startsWith("javascript:") || lower.startsWith("vbscript:")) {
            throw new Error(`Unsafe URL protocol in node "${node.id}" (${urlKey}).`);
          }
        }
      }
      if (Array.isArray(node.children) && node.children.length > 0) {
        walk(node.children, depth + 1);
      }
    }
  };

  walk(tree.children, 0);
}

function isFallbackPlaceholderTree(tree: BuilderDocument | null | undefined): boolean {
  if (!tree) return false;
  if (
    tree.children.some((c) => c.id === "services-grid" && c.type === "unity-services") ||
    tree.children.some((c) => c.id === "solutions-grid" && c.type === "unity-solutions") ||
    JSON.stringify(tree).includes('"type":"service-card"')
  ) {
    return true;
  }
  if (tree.children.length !== 1) return false;
  const sec = tree.children[0];
  if (!sec || sec.type !== "section" || (sec.children?.length ?? 0) !== 1) return false;
  const cont = sec.children?.[0];
  if (!cont || cont.type !== "container") return false;
  const kids = cont.children ?? [];
  return kids.length === 2 && kids[0]?.type === "heading" && kids[1]?.type === "paragraph";
}

export async function getOrInitPageDocument(pageId: string, db: UnityDb = getDb()) {
  const [page] = await db.select().from(pages).where(eq(pages.id, pageId)).limit(1);
  if (!page) throw new Error(`Page "${pageId}" not found.`);

  const [doc] = await db
    .select()
    .from(pageDocuments)
    .where(eq(pageDocuments.pageId, pageId))
    .limit(1);

  if (doc) {
    if (
      CORE_PUBLIC_SLUGS.has(page.slug) &&
      doc.draftVersion === 1 &&
      doc.publishedVersion <= 1 &&
      isFallbackPlaceholderTree(doc.draftTree)
    ) {
      const upgraded = buildPublicPageDocument(page.slug, page.id, page.title, page.content);
      if (upgraded) {
        const [updatedDoc] = await db
          .update(pageDocuments)
          .set({
            draftTree: upgraded,
            publishedTree:
              doc.publishedTree && isFallbackPlaceholderTree(doc.publishedTree)
                ? upgraded
                : doc.publishedTree,
            updatedAt: new Date(),
          })
          .where(eq(pageDocuments.pageId, page.id))
          .returning();
        return { page, doc: updatedDoc ?? doc };
      }
    }
    return { page, doc };
  }

  const initialTree: BuilderDocument = buildPublicPageDocument(
    page.slug,
    page.id,
    page.title,
    page.content,
  ) ?? {
    version: 1,
    pageId: page.id,
    children: [
      createNode("section", {
        children: [
          createNode("container", {
            children: [
              createNode("heading", { props: { text: page.title, level: 1 } }),
              createNode("paragraph", {
                props: {
                  text:
                    page.content || "Build your page by dragging elements from the left library.",
                },
              }),
            ],
          }),
        ],
      }),
    ],
  };

  const [inserted] = await db
    .insert(pageDocuments)
    .values({
      pageId: page.id,
      draftTree: initialTree,
      publishedTree: page.status === "Published" ? initialTree : null,
      draftVersion: 1,
      publishedVersion: page.status === "Published" ? 1 : 0,
      lastEditedBy: page.updatedBy || "system",
      publishedAt: page.status === "Published" ? new Date() : null,
    })
    .returning();

  return { page, doc: inserted! };
}

export async function savePageDraftDocument(params: {
  pageId: string;
  tree: BuilderDocument;
  expectedVersion: number;
  userId: string;
  createRevision?: boolean;
  revisionLabel?: string;
  db?: UnityDb;
}) {
  validateBuilderDocument(params.tree);
  const db = params.db ?? getDb();
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(pageDocuments)
      .where(eq(pageDocuments.pageId, params.pageId))
      .limit(1);

    if (!current) {
      throw new Error("Page document does not exist.");
    }
    if (current.draftVersion !== params.expectedVersion) {
      throw new Error(
        `Concurrent edit conflict: expected draft v${params.expectedVersion}, but v${current.draftVersion} is already saved. Reload before saving.`,
      );
    }

    const nextVersion = current.draftVersion + 1;
    const [updated] = await tx
      .update(pageDocuments)
      .set({
        draftTree: { ...params.tree, pageId: params.pageId },
        draftVersion: nextVersion,
        lastEditedBy: params.userId,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(pageDocuments.pageId, params.pageId),
          eq(pageDocuments.draftVersion, params.expectedVersion),
        ),
      )
      .returning();

    if (!updated) {
      throw new Error(
        `Concurrent edit conflict: expected draft v${params.expectedVersion}, but another editor saved first. Reload before saving.`,
      );
    }

    if (params.createRevision) {
      await tx.insert(pageBuilderRevisions).values({
        pageId: params.pageId,
        version: nextVersion,
        label: params.revisionLabel || `Draft v${nextVersion}`,
        tree: { ...params.tree, pageId: params.pageId },
        createdBy: params.userId,
      });
    }

    await tx
      .update(pages)
      .set({ updatedBy: params.userId, updatedAt: new Date() })
      .where(eq(pages.id, params.pageId));

    return updated!;
  });
}

export async function publishPageDocument(params: {
  pageId: string;
  tree?: BuilderDocument;
  userId: string;
  notes?: string;
  db?: UnityDb;
}) {
  const db = params.db ?? getDb();
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(pageDocuments)
      .where(eq(pageDocuments.pageId, params.pageId))
      .limit(1);

    if (!current) throw new Error("Page document not found.");

    const [pageRow] = await tx.select().from(pages).where(eq(pages.id, params.pageId)).limit(1);

    const treeToPublish = params.tree
      ? { ...params.tree, pageId: params.pageId }
      : current.draftTree;
    validateBuilderDocument(treeToPublish);
    if (pageRow && CORE_PUBLIC_SLUGS.has(pageRow.slug) && treeToPublish.children.length === 0) {
      throw new Error(
        `Cannot publish an empty document over core public page "${pageRow.slug}". Add at least one section first.`,
      );
    }
    const nextDraftVersion = params.tree ? current.draftVersion + 1 : current.draftVersion;
    const nextPubVersion = current.publishedVersion + 1;
    const now = new Date();

    const [updated] = await tx
      .update(pageDocuments)
      .set({
        draftTree: treeToPublish,
        publishedTree: treeToPublish,
        draftVersion: nextDraftVersion,
        publishedVersion: nextPubVersion,
        lastEditedBy: params.userId,
        publishedAt: now,
        updatedAt: now,
      })
      .where(eq(pageDocuments.pageId, params.pageId))
      .returning();

    await tx
      .update(pages)
      .set({
        status: "Published",
        publishedAt: now,
        updatedBy: params.userId,
        updatedAt: now,
      })
      .where(eq(pages.id, params.pageId));

    await tx.insert(pagePublications).values({
      pageId: params.pageId,
      version: nextPubVersion,
      publishedBy: params.userId,
      notes: params.notes ?? "Published from Visual Builder",
      publishedAt: now,
    });

    await tx.insert(pageBuilderRevisions).values({
      pageId: params.pageId,
      version: nextDraftVersion,
      label: `Published v${nextPubVersion}`,
      tree: treeToPublish,
      createdBy: params.userId,
    });

    await tx.insert(auditLogs).values({
      actorUserId: null,
      action: "builder.page.published",
      entityType: "pages",
      entityId: params.pageId,
      metadata: { actor: params.userId, publishedVersion: nextPubVersion },
    });

    return updated!;
  });
}

export async function unpublishPageDocument(pageId: string, userId: string, db: UnityDb = getDb()) {
  return db.transaction(async (tx) => {
    await tx
      .update(pages)
      .set({ status: "Draft", updatedBy: userId, updatedAt: new Date() })
      .where(eq(pages.id, pageId));
    await tx.insert(auditLogs).values({
      actorUserId: null,
      action: "builder.page.unpublished",
      entityType: "pages",
      entityId: pageId,
      metadata: { actor: userId },
    });
  });
}

export async function createBuilderPage(params: {
  title: string;
  slug: string;
  templateId?: string;
  duplicateFromPageId?: string;
  userId: string;
  db?: UnityDb;
}) {
  const db = params.db ?? getDb();
  const cleanSlug = assertAllowedNewSlug(params.slug);
  const existing = await db
    .select({ id: pages.id })
    .from(pages)
    .where(eq(pages.slug, cleanSlug))
    .limit(1);
  if (existing[0]) {
    throw new Error(`A page with slug "${cleanSlug}" already exists.`);
  }

  const pageId = `page-${Date.now()}`;
  let tree: BuilderDocument = { version: 1, pageId, children: [] };

  if (params.duplicateFromPageId) {
    const src = await getOrInitPageDocument(params.duplicateFromPageId, db);
    tree = { ...src.doc.draftTree, pageId };
  } else if (params.templateId) {
    const sys = SYSTEM_TEMPLATES.find((t) => t.id === params.templateId);
    if (sys) {
      tree = sys.build(pageId);
    } else {
      const [customTpl] = await db
        .select()
        .from(pageTemplates)
        .where(eq(pageTemplates.id, params.templateId))
        .limit(1);
      if (customTpl) tree = { ...customTpl.tree, pageId };
    }
  }

  await db.transaction(async (tx) => {
    await tx.insert(pages).values({
      id: pageId,
      slug: cleanSlug,
      title: params.title.trim(),
      status: "Draft",
      content: `${params.title.trim()} — created with Unity Visual Builder.`,
      image: "/assets/hero-premium.png",
      displayDate: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      updatedBy: params.userId,
    });

    await tx.insert(pageDocuments).values({
      pageId,
      draftTree: tree,
      publishedTree: null,
      draftVersion: 1,
      publishedVersion: 0,
      lastEditedBy: params.userId,
    });
  });

  return { pageId, slug: cleanSlug };
}

export async function getPublishedPageDocumentBySlug(slug: string, db: UnityDb = getDb()) {
  const clean = normalizeSlug(slug);
  const [page] = await db
    .select()
    .from(pages)
    .where(and(eq(pages.slug, clean), eq(pages.status, "Published")))
    .limit(1);
  if (!page) return null;

  const [doc] = await db
    .select()
    .from(pageDocuments)
    .where(eq(pageDocuments.pageId, page.id))
    .limit(1);

  return {
    page,
    tree: doc?.publishedTree ?? null,
  };
}

export async function listBuilderRevisions(pageId: string, db: UnityDb = getDb()) {
  const rows = await db
    .select()
    .from(pageBuilderRevisions)
    .where(eq(pageBuilderRevisions.pageId, pageId))
    .orderBy(desc(pageBuilderRevisions.version))
    .limit(25);
  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function listAllTemplates(db: UnityDb = getDb()) {
  await ensureSystemTemplates(db);
  const rows = await db
    .select()
    .from(pageTemplates)
    .orderBy(desc(pageTemplates.isSystem), pageTemplates.name);
  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function saveCustomTemplate(params: {
  id?: string;
  name: string;
  category: string;
  description: string;
  tree: BuilderDocument;
  userId: string;
  db?: UnityDb;
}) {
  const db = params.db ?? getDb();
  const id = params.id || `tpl-custom-${Date.now()}`;
  const [row] = await db
    .insert(pageTemplates)
    .values({
      id,
      name: params.name.trim(),
      category: params.category.trim() || "Custom",
      description: params.description.trim(),
      isSystem: false,
      tree: params.tree,
      createdBy: params.userId,
    })
    .onConflictDoUpdate({
      target: pageTemplates.id,
      set: {
        name: params.name.trim(),
        category: params.category.trim() || "Custom",
        description: params.description.trim(),
        tree: params.tree,
        updatedAt: new Date(),
      },
    })
    .returning();
  return row!;
}

export async function deleteCustomTemplate(id: string, db: UnityDb = getDb()) {
  await db
    .delete(pageTemplates)
    .where(and(eq(pageTemplates.id, id), eq(pageTemplates.isSystem, false)));
}

export async function listAllReusableBlocks(db: UnityDb = getDb()) {
  const rows = await db.select().from(reusableBlocks).orderBy(desc(reusableBlocks.updatedAt));
  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function saveReusableBlockItem(params: {
  id?: string;
  name: string;
  category: string;
  tree: BuilderNode;
  userId: string;
  db?: UnityDb;
}) {
  const db = params.db ?? getDb();
  if (params.tree.type === "reusable-ref") {
    throw new Error("Circular reusable block references are not permitted.");
  }
  const id = params.id || `block-${Date.now()}`;
  const [row] = await db
    .insert(reusableBlocks)
    .values({
      id,
      name: params.name.trim(),
      category: params.category.trim() || "Section",
      tree: params.tree,
      createdBy: params.userId,
    })
    .onConflictDoUpdate({
      target: reusableBlocks.id,
      set: {
        name: params.name.trim(),
        category: params.category.trim() || "Section",
        tree: params.tree,
        updatedAt: new Date(),
      },
    })
    .returning();
  return row!;
}

export async function deleteReusableBlockItem(id: string, db: UnityDb = getDb()) {
  await db.delete(reusableBlocks).where(eq(reusableBlocks.id, id));
}

import { beforeAll, describe, expect, it } from "vitest";
import {
  alignNodes,
  bringForward,
  canDropInto,
  computeSnap,
  createNode,
  distributeNodes,
  duplicateNode,
  duplicateNodes,
  findNode,
  groupNodes,
  insertNode,
  moveNode,
  normalizeSelection,
  nudgeNodes,
  pasteNodes,
  removeNode,
  removeNodes,
  sanitizeBuilderUrl,
  sendBackward,
  toggleNodeLock,
  ungroupNode,
  updateNodeAnimation,
  updateNodeLabel,
  updateNodeProps,
  updateNodeStyle,
} from "@/lib/builder/tree-ops";
import {
  buildHomepageDocument,
  buildPublicPageDocument,
  SYSTEM_TEMPLATES,
} from "@/lib/builder/templates";
import type { BuilderDocument } from "@/lib/builder/types";
import { buildResponsiveTreeCss } from "@/lib/builder/responsive-css";
import {
  assertAllowedNewSlug,
  createBuilderPage,
  getOrInitPageDocument,
  getPublishedPageDocumentBySlug,
  listBuilderRevisions,
  publishPageDocument,
  saveCustomTemplate,
  savePageDraftDocument,
  saveReusableBlockItem,
  unpublishPageDocument,
  validateBuilderDocument,
} from "@/db/repositories/builder.repository";
import { getDb } from "@/db/client.server";
import { pages } from "@/db/schema";

const HAS_TEST_DB = Boolean(process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"]);

describe("Visual Website Builder Tree & Rules", () => {
  it("inserts, nests, moves, duplicates, updates styles/props/animations, and removes nodes", () => {
    let doc: BuilderDocument = { version: 1, pageId: "test-page", children: [] };
    const section = createNode("section", { id: "sec-1" });
    const heading = createNode("heading", { id: "hd-1", props: { text: "Initial", level: 1 } });
    const btn = createNode("button", { id: "btn-1" });

    doc = insertNode(doc, "root", section);
    doc = insertNode(doc, "sec-1", heading);
    doc = insertNode(doc, "sec-1", btn);
    expect(doc.children[0]?.children).toHaveLength(2);

    doc = updateNodeProps(doc, "hd-1", { text: "Updated Hero" });
    expect(findNode(doc.children, "hd-1")?.props["text"]).toBe("Updated Hero");

    doc = updateNodeStyle(doc, "hd-1", "mobile", { fontSize: "24px" });
    expect(findNode(doc.children, "hd-1")?.styles?.mobile?.fontSize).toBe("24px");

    doc = updateNodeAnimation(doc, "hd-1", { preset: "fade-up", duration: 0.7 });
    expect(findNode(doc.children, "hd-1")?.animation?.preset).toBe("fade-up");

    doc = duplicateNode(doc, "hd-1");
    expect(doc.children[0]?.children).toHaveLength(3);

    doc = moveNode(doc, "btn-1", "sec-1", 0);
    expect(doc.children[0]?.children?.[0]?.id).toBe("btn-1");

    doc = removeNode(doc, "btn-1");
    expect(findNode(doc.children, "btn-1")).toBeNull();
  });

  it("enforces valid nesting and sanitizes unsafe URLs", () => {
    expect(canDropInto("section", "container")).toBe(true);
    expect(canDropInto("heading", "paragraph")).toBe(false);
    expect(canDropInto("container", "section")).toBe(false);
    expect(sanitizeBuilderUrl("javascript:alert(1)")).toBe("#");
    expect(sanitizeBuilderUrl("https://unitydatabasegroup.com/services")).toBe(
      "https://unitydatabasegroup.com/services",
    );
  });

  it("provides system templates and full homepage conversion document", () => {
    const home = buildHomepageDocument("0");
    expect(home.children.some((n) => n.type === "unity-hero")).toBe(true);
    expect(home.children.some((n) => n.type === "unity-services")).toBe(true);
    expect(SYSTEM_TEMPLATES.length).toBeGreaterThanOrEqual(8);
  });

  it("blocks reserved application slugs", () => {
    expect(() => assertAllowedNewSlug("/admin/hack")).toThrow();
    expect(() => assertAllowedNewSlug("/api/media")).toThrow();
    expect(assertAllowedNewSlug("Database Migration Consulting")).toBe(
      "/database-migration-consulting",
    );
  });
});

describe.skipIf(!HAS_TEST_DB)("Visual Website Builder PostgreSQL Integration", () => {
  beforeAll(() => {
    if (!process.env["DATABASE_URL"] && process.env["TEST_DATABASE_URL"]) {
      process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
    }
  });

  it("creates page, saves draft with concurrency check, publishes, unpublishes, and manages templates/blocks", async () => {
    const uniqueSlug = `/builder-test-${Date.now()}`;
    const created = await createBuilderPage({
      title: "Builder Test Page",
      slug: uniqueSlug,
      templateId: "tpl-migration",
      userId: "vitest",
    });

    const loaded = await getOrInitPageDocument(created.pageId);
    expect(loaded.doc.draftVersion).toBe(1);
    expect(loaded.doc.publishedTree).toBeNull();

    // Draft must NOT be exposed publicly before publishing
    expect(await getPublishedPageDocumentBySlug(uniqueSlug)).toBeNull();

    // Save draft v2
    const updatedTree = updateNodeProps(loaded.doc.draftTree, "mig-hero-sec", {
      background: "lavender",
    });
    const saved = await savePageDraftDocument({
      pageId: created.pageId,
      tree: updatedTree,
      expectedVersion: 1,
      userId: "vitest",
      createRevision: true,
      revisionLabel: "v2 test",
    });
    expect(saved.draftVersion).toBe(2);

    // Stale version must fail with optimistic concurrency error
    await expect(
      savePageDraftDocument({
        pageId: created.pageId,
        tree: updatedTree,
        expectedVersion: 1,
        userId: "vitest",
      }),
    ).rejects.toThrow(/Concurrent edit conflict/);

    // Publish and verify public visibility
    await publishPageDocument({ pageId: created.pageId, tree: updatedTree, userId: "vitest" });
    const pub = await getPublishedPageDocumentBySlug(uniqueSlug);
    expect(pub?.page.title).toBe("Builder Test Page");
    expect(pub?.tree?.children.length).toBeGreaterThan(0);

    // Unpublish hides it immediately
    await unpublishPageDocument(created.pageId, "vitest");
    expect(await getPublishedPageDocumentBySlug(uniqueSlug)).toBeNull();

    // Restore an earlier revision as draft without overwriting publishedTree
    const pubDoc = await publishPageDocument({
      pageId: created.pageId,
      tree: updatedTree,
      userId: "vitest",
    });
    const v3Tree = updateNodeProps(updatedTree, "mig-hero-sec", { background: "card" });
    const savedV5 = await savePageDraftDocument({
      pageId: created.pageId,
      tree: v3Tree,
      expectedVersion: pubDoc.draftVersion,
      userId: "vitest",
      createRevision: true,
      revisionLabel: "v5 draft",
    });
    expect(savedV5.draftVersion).toBe(pubDoc.draftVersion + 1);
    const revisions = await listBuilderRevisions(created.pageId);
    const v2Rev = revisions.find((r) => r.label === "v2 test");
    expect(v2Rev).toBeDefined();
    const restored = await savePageDraftDocument({
      pageId: created.pageId,
      tree: v2Rev!.tree,
      expectedVersion: savedV5.draftVersion,
      userId: "vitest",
      createRevision: true,
      revisionLabel: "Restored from v2 test",
    });
    expect(findNode(restored.draftTree.children, "mig-hero-sec")?.props["background"]).toBe(
      "lavender",
    );
    expect(
      findNode(restored.publishedTree?.children ?? [], "mig-hero-sec")?.props["background"],
    ).toBe("lavender");

    // Reusable block & custom template persistence
    const blk = await saveReusableBlockItem({
      name: "Test CTA",
      category: "Section",
      tree: createNode("unity-cta"),
      userId: "vitest",
    });
    expect(blk.id).toBeTruthy();

    const tpl = await saveCustomTemplate({
      name: `Custom Tpl ${Date.now()}`,
      category: "Custom",
      description: "Test template",
      tree: updatedTree,
      userId: "vitest",
    });
    expect(tpl.isSystem).toBe(false);
  });

  it("migrates Services and Solutions with full public parity and blocks empty core publishes", async () => {
    const servicesDoc = buildPublicPageDocument("/services", "1");
    expect(servicesDoc?.children.map((c) => c.type)).toEqual([
      "unity-page-intro",
      "section",
      "section",
      "unity-process",
      "unity-cta",
    ]);

    const solutionsDoc = buildPublicPageDocument("/solutions", "2");
    expect(solutionsDoc?.children.map((c) => c.type)).toEqual([
      "unity-page-intro",
      "section",
      "unity-cta",
    ]);

    if (servicesDoc) {
      const renamed = updateNodeLabel(servicesDoc, "services-intro", "Hero Header");
      expect(findNode(renamed.children, "services-intro")?.label).toBe("Hero Header");
    }

    if (HAS_TEST_DB) {
      await getDb()
        .insert(pages)
        .values({
          id: "1",
          slug: "/services",
          title: "Services",
          status: "Published",
          content: "Comprehensive database and cloud services.",
          image: "servers",
          displayDate: "Dec 6, 2026",
        })
        .onConflictDoNothing();

      const svcPage = await getOrInitPageDocument("1");
      expect(svcPage.doc.draftTree.children.length).toBeGreaterThanOrEqual(4);
      await expect(
        publishPageDocument({
          pageId: "1",
          tree: { version: 1, pageId: "1", children: [] },
          userId: "vitest",
        }),
      ).rejects.toThrow(/Cannot publish an empty document/);
    }
  });

  it("supports multi-selection, grouping/ungrouping, locking, nudging, alignment, distribution, snapping, and layer ordering", () => {
    const a = createNode("heading", {
      id: "n-a",
      styles: {
        desktop: {
          positionMode: "free",
          left: "100px",
          top: "40px",
          width: "120px",
          height: "40px",
        },
      },
    });
    const b = createNode("paragraph", {
      id: "n-b",
      styles: {
        desktop: {
          positionMode: "free",
          left: "260px",
          top: "90px",
          width: "140px",
          height: "40px",
        },
      },
    });
    const c = createNode("button", {
      id: "n-c",
      styles: {
        desktop: {
          positionMode: "free",
          left: "500px",
          top: "140px",
          width: "100px",
          height: "40px",
        },
      },
    });
    const container = createNode("container", { id: "c-1", children: [a, b, c] });
    let doc: BuilderDocument = { version: 1, pageId: "adv-test", children: [container] };

    // Prevent ancestor + descendant double-selection
    expect(normalizeSelection(doc, ["c-1", "n-a", "n-b"])).toEqual(["c-1"]);
    expect(normalizeSelection(doc, ["n-a", "n-b", "n-a"])).toEqual(["n-a", "n-b"]);

    // Group free-positioned siblings and preserve relative coordinates
    const grouped = groupNodes(doc, ["n-a", "n-b"], "Hero Group", "desktop");
    expect(grouped.groupId).toBeTruthy();
    doc = grouped.doc;
    const grp = findNode(doc.children, grouped.groupId!);
    expect(grp?.type).toBe("group");
    expect(grp?.styles?.desktop?.left).toBe("100px");
    expect(grp?.children?.[0]?.styles?.desktop?.left).toBe("0px");
    expect(grp?.children?.[1]?.styles?.desktop?.left).toBe("160px");

    // Ungroup restores global coordinates
    const ungrouped = ungroupNode(doc, grouped.groupId!, "desktop");
    doc = ungrouped.doc;
    expect(ungrouped.childIds).toEqual(["n-a", "n-b"]);
    expect(findNode(doc.children, "n-b")?.styles?.desktop?.left).toBe("260px");

    // Lock prevents deletion and nudging
    doc = toggleNodeLock(doc, "n-a", true);
    doc = removeNodes(doc, ["n-a"]);
    expect(findNode(doc.children, "n-a")).not.toBeNull();
    doc = nudgeNodes(doc, ["n-a", "n-b"], "desktop", 15, 10);
    expect(findNode(doc.children, "n-a")?.styles?.desktop?.left).toBe("100px");
    expect(findNode(doc.children, "n-b")?.styles?.desktop?.left).toBe("275px");
    doc = toggleNodeLock(doc, "n-a", false);

    // Alignment & Distribution
    const rects = [
      { id: "n-a", left: 100, top: 40, width: 120, height: 40 },
      { id: "n-b", left: 275, top: 100, width: 140, height: 40 },
      { id: "n-c", left: 500, top: 140, width: 100, height: 40 },
    ];
    const aligned = alignNodes(doc, ["n-a", "n-b"], "desktop", "top", rects);
    expect(findNode(aligned.children, "n-b")?.styles?.desktop?.top).toBe("40px");

    const distributed = distributeNodes(doc, ["n-a", "n-b", "n-c"], "desktop", "horizontal", rects);
    // Total span 100..600 (500px), sum widths 120+140+100 = 360px -> gap = 70px -> n-b at 100+120+70 = 290px
    expect(findNode(distributed.children, "n-b")?.styles?.desktop?.left).toBe("290px");

    // Snap engine
    const snapped = computeSnap(
      { left: 97, top: 43, width: 100, height: 40 },
      [{ left: 100, top: 40, width: 120, height: 40 }],
      8,
      6,
      false,
    );
    expect(snapped.left).toBe(100);
    expect(snapped.top).toBe(40);
    expect(snapped.guides.length).toBeGreaterThan(0);

    // Layer ordering & copy/paste/duplicate
    doc = bringForward(doc, "n-a");
    expect(findNode(doc.children, "c-1")?.children?.[1]?.id).toBe("n-a");
    doc = sendBackward(doc, "n-a");
    expect(findNode(doc.children, "c-1")?.children?.[0]?.id).toBe("n-a");

    const dup = duplicateNodes(doc, ["n-a"]);
    expect(dup.newIds.length).toBe(1);
    const pasted = pasteNodes(dup.doc, "c-1", [a]);
    expect(pasted.newIds.length).toBe(1);
  });

  it("generates sanitized responsive @media CSS and validates BuilderDocument security rules", () => {
    const node = createNode("grid", {
      id: "resp-grid",
      styles: {
        desktop: { gridColumns: "repeat(3, 1fr)", gap: "24px" },
        tablet: { gridColumns: "repeat(2, 1fr)" },
        mobile: { gridColumns: "1fr", hidden: false },
      },
    });
    const css = buildResponsiveTreeCss([node]);
    expect(css).toContain(
      '[data-pub-node="resp-grid"]{grid-template-columns:repeat(3, 1fr);gap:24px}',
    );
    expect(css).toContain("@media (max-width:1024px)");
    expect(css).toContain("@media (max-width:767px)");

    expect(() =>
      validateBuilderDocument({
        version: 1,
        pageId: "x",
        children: [
          createNode("heading", { id: "dup-id" }),
          createNode("paragraph", { id: "dup-id" }),
        ],
      }),
    ).toThrow(/Duplicate builder node ID/);

    expect(() =>
      validateBuilderDocument({
        version: 1,
        pageId: "x",
        children: [
          createNode("button", {
            id: "bad-btn",
            props: { label: "Click", href: "javascript:alert(1)" },
          }),
        ],
      }),
    ).toThrow(/Unsafe URL protocol/);
  });
});

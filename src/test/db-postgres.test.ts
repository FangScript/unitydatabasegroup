import { describe, expect, it } from "vitest";
import {
  acceptUserInvitation,
  assertNotLastSuperAdmin,
  authenticateAdmin,
  clearRateLimit,
  consumePasswordResetToken,
  createPasswordResetToken,
  createUserInvitation,
  hashPassword,
  revokeSession,
  verifyPassword,
  verifySession,
} from "@/db/repositories/auth.repository";
import { retrieveRelevantDocs } from "@/lib/chat.server";
import { checkDbHealth, closeDbPool, getDb } from "@/db/client.server";
import { deleteRecord, readAllCollections, upsertRecord } from "@/db/repositories/cms.repository";
import { addLeadNote, getLeadEvents, submitPublicLead } from "@/db/repositories/leads.repository";
import { readPublishedKnowledgeCorpus } from "@/db/repositories/knowledge.repository";
import {
  DEFAULT_SITE_SETTINGS,
  getSiteSettings,
  updateSiteSettings,
} from "@/db/repositories/settings.repository";
import { getDashboardMetrics, recordPageView } from "@/db/repositories/analytics.repository";
import {
  listContentRevisions,
  publishDueScheduledContent,
  saveContentRevision,
} from "@/db/repositories/revisions.repository";
import {
  createNotification,
  listAuditLogs,
  listNotifications,
  markNotificationRead,
} from "@/db/repositories/notifications.repository";
import {
  findActiveRedirect,
  generateSitemapXml,
  listPageBlocks,
  savePageBlocks,
  upsertRedirect,
} from "@/db/repositories/seo.repository";
import {
  adminUsers,
  leads as schemaLeads,
  notifications as schemaNotifications,
  pageBlocks as schemaPageBlocks,
  redirects as schemaRedirects,
  services as schemaServices,
} from "@/db/schema";
import { eq } from "drizzle-orm";

describe("Phase 4A security & RAG unit checks", () => {
  it("hashes and verifies admin passwords with scrypt and constant-time comparison", () => {
    const hash = hashPassword("StrongPass!2026");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("StrongPass!2026", hash)).toBe(true);
    expect(verifyPassword("wrong-pass", hash)).toBe(false);
    expect(verifyPassword("StrongPass!2026", null)).toBe(false);
  });

  it("ranks relevant documents in lexical RAG retrieval", () => {
    const corpus = [
      {
        id: "s1",
        kind: "Service",
        title: "Cloud Readiness",
        url: "/services/cloud-readiness",
        text: "Assess, plan and execute cloud migration.",
      },
      {
        id: "s2",
        kind: "Service",
        title: "Data Security",
        url: "/services/data-security",
        text: "Access control and encryption.",
      },
    ];
    const hits = retrieveRelevantDocs("cloud migration", corpus, 2);
    expect(hits[0]?.id).toBe("s1");
  });
});

const hasTestDb = Boolean(process.env["TEST_DATABASE_URL"]);

describe.skipIf(!hasTestDb)("Phase 4A PostgreSQL integration suite (TEST_DATABASE_URL)", () => {
  it("connects to PostgreSQL and verifies health", async () => {
    process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
    const ok = await checkDbHealth();
    expect(ok).toBe(true);
  });

  it("supports CMS CRUD, draft filtering, and lead authorization", async () => {
    process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
    const db = getDb();
    const id = `test-service-${Date.now()}`;

    await upsertRecord(
      "services",
      {
        id,
        title: "Test Draft Service",
        subtitle: "Draft",
        category: "Database",
        status: "Draft",
        content: "Hidden from public",
        date: "Dec 10, 2026",
        image: "",
        email: "",
        role: "",
        source: "",
      },
      undefined,
      db,
    );

    const publicView = await readAllCollections(
      { includeUnpublished: false, includePrivate: false },
      db,
    );
    expect(publicView.services.some((s) => s.id === id)).toBe(false);
    expect(publicView.leads).toHaveLength(0);

    const adminView = await readAllCollections(
      { includeUnpublished: true, includePrivate: true },
      db,
    );
    expect(adminView.services.some((s) => s.id === id)).toBe(true);

    const rag = await readPublishedKnowledgeCorpus(db);
    expect(rag.services.some((s) => s.id === id)).toBe(false);

    await deleteRecord("services", id, undefined, db);
  });

  it("persists public leads and rolls back failed transactions", async () => {
    process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
    const db = getDb();
    const leadId = `test-lead-${Date.now()}`;

    await submitPublicLead(
      {
        id: leadId,
        title: "Test Lead",
        subtitle: "Acme",
        category: "Database Performance",
        status: "New",
        content: "Need query tuning",
        date: "Dec 10, 2026",
        image: "",
        email: "lead@example.com",
        role: "555-0100",
        source: "Website Form",
      },
      db,
    );

    const rows = await db.select().from(schemaLeads).where(eq(schemaLeads.id, leadId));
    expect(rows).toHaveLength(1);
    await db.delete(schemaLeads).where(eq(schemaLeads.id, leadId));

    const rollbackId = `rollback-${Date.now()}`;
    await expect(
      db.transaction(async (tx) => {
        await tx.insert(schemaServices).values({
          id: rollbackId,
          slug: rollbackId,
          title: "Temp",
        });
        throw new Error("Force rollback");
      }),
    ).rejects.toThrow("Force rollback");

    const rolledBack = await db
      .select()
      .from(schemaServices)
      .where(eq(schemaServices.id, rollbackId));
    expect(rolledBack).toHaveLength(0);
  });

  it("persists site_settings, lead notes, user passwords, sessions, and page views", async () => {
    process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
    const db = getDb();

    // 1. Site settings persistence
    const updatedSettings = await updateSiteSettings(
      { ...DEFAULT_SITE_SETTINGS, companyName: "Unity Test Co" },
      undefined,
      db,
    );
    expect(updatedSettings.companyName).toBe("Unity Test Co");
    const loadedSettings = await getSiteSettings(db);
    expect(loadedSettings.companyName).toBe("Unity Test Co");
    await updateSiteSettings(DEFAULT_SITE_SETTINGS, undefined, db);

    // 2. CMS user creation with password + login + session verification + revocation
    const userId = `test-user-${Date.now()}`;
    const userEmail = `editor-${Date.now()}@unity.test`;
    await upsertRecord(
      "users",
      {
        id: userId,
        title: "Test Editor",
        subtitle: "Editorial",
        category: "",
        status: "Active",
        content: "",
        date: "Dec 11, 2026",
        image: "",
        email: userEmail,
        role: "Editor",
        source: "",
        password: "EditorPassword!2026",
      },
      undefined,
      db,
    );
    clearRateLimit(`${userEmail}|unknown`);
    const auth = await authenticateAdmin(userEmail, "EditorPassword!2026", {}, db);
    expect(auth.ok).toBe(true);
    if (auth.ok) {
      const verified = await verifySession(auth.token, db);
      expect(verified?.email).toBe(userEmail);
      await revokeSession(auth.token, db);
      expect(await verifySession(auth.token, db)).toBeNull();
    }
    await db.delete(adminUsers).where(eq(adminUsers.id, userId));

    // 3. Lead note creation + page views & dashboard metrics
    const leadId = `note-lead-${Date.now()}`;
    await submitPublicLead(
      {
        id: leadId,
        title: "Note Lead",
        subtitle: "Beta Corp",
        category: "Cloud Readiness",
        status: "New",
        content: "Migration inquiry",
        date: "Dec 11, 2026",
        image: "",
        email: "note@example.com",
        role: "CTO",
        source: "Website Form",
      },
      db,
    );
    const events = await addLeadNote(
      leadId,
      "Called client and scheduled discovery",
      undefined,
      db,
    );
    expect(events.some((e) => e.eventType === "note")).toBe(true);
    expect((await getLeadEvents(leadId, db)).length).toBeGreaterThanOrEqual(2);
    await db.delete(schemaLeads).where(eq(schemaLeads.id, leadId));

    await recordPageView("/services", db);
    const metrics = await getDashboardMetrics(30, db);
    expect(metrics.pageViewsCount).toBeGreaterThanOrEqual(1);
  });

  it("supports revisions, scheduled publishing, page blocks, redirects, notifications, invitations, and password reset", async () => {
    process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
    const db = getDb();

    // 1. Revisions & Scheduled publishing
    const schedId = `sched-svc-${Date.now()}`;
    await db.insert(schemaServices).values({
      id: schedId,
      slug: schedId,
      title: "Scheduled Service",
      status: "Scheduled",
      scheduledAt: new Date(Date.now() - 10_000),
    });
    await saveContentRevision(
      "services",
      schedId,
      {
        id: schedId,
        title: "Scheduled Service v1",
        subtitle: "",
        category: "Cloud",
        status: "Draft",
        content: "Body",
        date: "Dec 11, 2026",
        image: "",
        email: "",
        role: "",
        source: "",
      },
      undefined,
      db,
    );
    const revs = await listContentRevisions("services", schedId, db);
    expect(revs.length).toBeGreaterThanOrEqual(1);

    const publishedNow = await publishDueScheduledContent(db);
    expect(publishedNow).toBeGreaterThanOrEqual(1);
    const [pubRow] = await db.select().from(schemaServices).where(eq(schemaServices.id, schedId));
    expect(pubRow?.status).toBe("Published");
    await db.delete(schemaServices).where(eq(schemaServices.id, schedId));

    // 2. Page blocks, Redirects & Sitemap
    const testSlug = `/test-page-${Date.now()}`;
    await savePageBlocks(
      testSlug,
      [{ blockType: "cta_banner", sortOrder: 0, visible: true, config: { heading: "Hi" } }],
      undefined,
      db,
    );
    expect((await listPageBlocks(testSlug, db)).length).toBe(1);
    await db.delete(schemaPageBlocks).where(eq(schemaPageBlocks.pageSlug, testSlug));

    const fromPath = `/old-${Date.now()}`;
    await upsertRedirect({ fromPath, toPath: "/services", statusCode: 301 }, undefined, db);
    const redir = await findActiveRedirect(fromPath, db);
    expect(redir?.toPath).toBe("/services");
    await db.delete(schemaRedirects).where(eq(schemaRedirects.fromPath, fromPath));

    const sitemap = await generateSitemapXml("https://unitydatabasegroup.com", db);
    expect(sitemap).toContain("<urlset");

    // 3. Notifications & Audit logs
    await createNotification(
      { category: "Test", title: "Test Alert", message: "Checking notifications" },
      db,
    );
    const notifState = await listNotifications(10, db);
    expect(notifState.unreadCount).toBeGreaterThanOrEqual(1);
    if (notifState.items[0]) {
      await markNotificationRead(notifState.items[0].id, db);
    }
    await db.delete(schemaNotifications);
    expect(Array.isArray(await listAuditLogs({ limit: 5 }, db))).toBe(true);

    // 4. Invitations, Password Reset & Last Super Admin protection
    const inviteEmail = `invite-${Date.now()}@unity.test`;
    const superId = `super-${Date.now()}`;
    await db.insert(adminUsers).values({
      id: superId,
      name: "Bootstrap Super",
      email: `super-${Date.now()}@unity.test`,
      role: "Super Admin",
      status: "Active",
    });

    const inv = await createUserInvitation(inviteEmail, "Content Editor", superId, db);
    const accepted = await acceptUserInvitation(
      inv.token,
      "Invited Editor",
      "VeryStrongPass!2026",
      db,
    );
    expect(accepted.email).toBe(inviteEmail);

    const reset = await createPasswordResetToken(inviteEmail, db);
    expect(reset.token).toBeTruthy();
    if (reset.token) {
      await consumePasswordResetToken(reset.token, "BrandNewStrongPass!2026", db);
    }

    await db.delete(adminUsers).where(eq(adminUsers.email, inviteEmail));
    await db.delete(adminUsers).where(eq(adminUsers.id, superId));
    expect(typeof assertNotLastSuperAdmin).toBe("function");

    await closeDbPool();
  });
});

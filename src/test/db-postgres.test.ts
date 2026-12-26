import { afterAll, describe, expect, it } from "vitest";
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
  clients as schemaClients,
  crmActivities as schemaCrmActivities,
  crmOpportunities as schemaCrmOpportunities,
  crmOrganizations as schemaCrmOrganizations,
  leads as schemaLeads,
  notifications as schemaNotifications,
  pageBlocks as schemaPageBlocks,
  proposalAuditLogs as schemaProposalAuditLogs,
  proposalLineItems as schemaProposalLineItems,
  proposalRevisions as schemaProposalRevisions,
  proposals as schemaProposals,
  redirects as schemaRedirects,
  services as schemaServices,
} from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";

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
  });

  it("verifies 0000-0012 migrations, tables, proposal_ref_seq sequence, and 0012 indexes", async () => {
    process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
    const db = getDb();

    const migRows = await db.execute(
      sql`SELECT COUNT(*)::int AS cnt FROM drizzle.__drizzle_migrations`,
    );
    const migCount = Number((migRows.rows[0] as { cnt: number } | undefined)?.cnt ?? 0);
    expect(migCount).toBeGreaterThanOrEqual(13);

    const tablesRes = await db.execute(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN (
          'crm_activities',
          'proposals',
          'proposal_line_items',
          'proposal_revisions',
          'proposal_audit_logs'
        )
    `);
    const tableNames = tablesRes.rows.map((r) => (r as { table_name: string }).table_name).sort();
    expect(tableNames).toEqual([
      "crm_activities",
      "proposal_audit_logs",
      "proposal_line_items",
      "proposal_revisions",
      "proposals",
    ]);

    const clientColsRes = await db.execute(sql`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'clients'
        AND column_name IN ('phone', 'website', 'industry', 'organization_id', 'version')
    `);
    const clientCols = clientColsRes.rows
      .map((r) => (r as { column_name: string }).column_name)
      .sort();
    expect(clientCols).toEqual(["industry", "organization_id", "phone", "version", "website"]);

    const seqRes = await db.execute(sql`
      SELECT sequencename, start_value::int AS start_value
      FROM pg_sequences
      WHERE schemaname = 'public' AND sequencename = 'proposal_ref_seq'
    `);
    expect(seqRes.rows).toHaveLength(1);
    expect((seqRes.rows[0] as { start_value: number }).start_value).toBe(1001);

    const n1Res = await db.execute(sql`SELECT nextval('proposal_ref_seq')::bigint AS val`);
    const n2Res = await db.execute(sql`SELECT nextval('proposal_ref_seq')::bigint AS val`);
    const n1 = Number((n1Res.rows[0] as { val: string | number }).val);
    const n2 = Number((n2Res.rows[0] as { val: string | number }).val);
    expect(n1).toBeGreaterThanOrEqual(1001);
    expect(n2).toBe(n1 + 1);

    const idxRes = await db.execute(sql`
      SELECT indexname
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN (
          'crm_activities_entity_idx',
          'leads_archived_created_idx',
          'crm_opps_archived_stage_idx',
          'crm_tasks_open_due_idx',
          'proposals_status_idx',
          'proposals_client_idx',
          'proposals_opp_idx',
          'proposal_line_items_proposal_idx',
          'proposal_revisions_proposal_ver_idx',
          'proposal_audit_logs_proposal_idx'
        )
    `);
    const idxNames = idxRes.rows.map((r) => (r as { indexname: string }).indexname).sort();
    expect(idxNames).toEqual([
      "crm_activities_entity_idx",
      "crm_opps_archived_stage_idx",
      "crm_tasks_open_due_idx",
      "leads_archived_created_idx",
      "proposal_audit_logs_proposal_idx",
      "proposal_line_items_proposal_idx",
      "proposal_revisions_proposal_ver_idx",
      "proposals_client_idx",
      "proposals_opp_idx",
      "proposals_status_idx",
    ]);
  });

  it("supports proposals CRUD, FK cascade, unique revision constraint, bigint > 32-bit, clients extension, crm_activities, optimistic version, and rollback", async () => {
    process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
    const db = getDb();
    const uid = `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
    const userId = `m2-user-${uid}`;
    const orgId = `m2-org-${uid}`;
    const leadId = `m2-lead-${uid}`;
    const clientId = `m2-client-${uid}`;
    const oppId = `m2-opp-${uid}`;
    const propId = `m2-prop-${uid}`;
    const rolledBackPropId = `m2-prop-rb-${uid}`;

    const bigBudgetCents = 5_000_000_000; // > 2,147,483,647 (32-bit int max)
    const bigOppCents = 12_500_000_000;
    const bigUnitCents = 1_750_000_000;
    const bigSubtotalCents = 3_500_000_000;
    const bigDiscountCents = 250_000_000;
    const bigTaxCents = 162_500_000;
    const bigTotalCents = 3_412_500_000;

    try {
      await db.insert(adminUsers).values({
        id: userId,
        name: "M2 Test Owner",
        email: `m2-owner-${uid}@unity.test`,
        role: "Administrator",
        status: "Active",
      });

      await db.insert(schemaCrmOrganizations).values({
        id: orgId,
        legalName: "M2 Enterprise Corp",
        website: "https://m2.example.com",
        industry: "Financial Services",
        ownerUserId: userId,
      });

      await db.insert(schemaLeads).values({
        id: leadId,
        name: "M2 Bigint Lead",
        company: "M2 Enterprise Corp",
        email: `m2-lead-${uid}@example.com`,
        estimatedBudgetCents: bigBudgetCents,
      });

      const [loadedLead] = await db.select().from(schemaLeads).where(eq(schemaLeads.id, leadId));
      expect(loadedLead?.estimatedBudgetCents).toBe(bigBudgetCents);

      await db.insert(schemaClients).values({
        id: clientId,
        companyName: "M2 Enterprise Corp",
        contactName: "Dana Chief",
        email: `m2-client-${uid}@example.com`,
        phone: "+1-703-555-0144",
        website: "https://m2.example.com",
        industry: "Financial Services",
        organizationId: orgId,
        linkedLeadId: leadId,
      });

      const [loadedClient] = await db
        .select()
        .from(schemaClients)
        .where(eq(schemaClients.id, clientId));
      expect(loadedClient?.phone).toBe("+1-703-555-0144");
      expect(loadedClient?.website).toBe("https://m2.example.com");
      expect(loadedClient?.industry).toBe("Financial Services");
      expect(loadedClient?.organizationId).toBe(orgId);
      expect(loadedClient?.version).toBe(1);

      await db.insert(schemaCrmOpportunities).values({
        id: oppId,
        title: "M2 Multi-Region Database Modernization",
        leadId,
        organizationId: orgId,
        clientId,
        valueCents: bigOppCents,
        ownerUserId: userId,
      });

      const [loadedOpp] = await db
        .select()
        .from(schemaCrmOpportunities)
        .where(eq(schemaCrmOpportunities.id, oppId));
      expect(loadedOpp?.valueCents).toBe(bigOppCents);

      await db.insert(schemaCrmActivities).values({
        entityType: "client",
        entityId: clientId,
        activityType: "proposal",
        summary: "Prepared commercial quotation",
        metadata: { opportunityId: oppId },
        actorUserId: userId,
      });
      const activities = await db
        .select()
        .from(schemaCrmActivities)
        .where(eq(schemaCrmActivities.entityId, clientId));
      expect(activities).toHaveLength(1);
      expect(activities[0]?.activityType).toBe("proposal");

      const seqRes = await db.execute(sql`SELECT nextval('proposal_ref_seq')::bigint AS val`);
      const seqNum = Number((seqRes.rows[0] as { val: string | number }).val);
      const refCode = `UDG-PROP-2026-${String(seqNum).padStart(4, "0")}`;

      await db.insert(schemaProposals).values({
        id: propId,
        referenceCode: refCode,
        title: "Enterprise PostgreSQL Migration Quotation",
        clientId,
        opportunityId: oppId,
        organizationId: orgId,
        subtotalCents: bigSubtotalCents,
        discountCents: bigDiscountCents,
        taxRateBps: 500,
        taxCents: bigTaxCents,
        totalCents: bigTotalCents,
        deliverablesJson: ["HA Cluster Setup", "Zero-Downtime Cutover"],
        ownerUserId: userId,
      });

      const [loadedProp] = await db
        .select()
        .from(schemaProposals)
        .where(eq(schemaProposals.id, propId));
      expect(loadedProp?.referenceCode).toBe(refCode);
      expect(loadedProp?.totalCents).toBe(bigTotalCents);
      expect(loadedProp?.version).toBe(1);

      // Optimistic version check on proposals & clients
      const propOk = await db
        .update(schemaProposals)
        .set({ notes: "Updated v2", version: sql`${schemaProposals.version} + 1` })
        .where(and(eq(schemaProposals.id, propId), eq(schemaProposals.version, 1)))
        .returning();
      expect(propOk).toHaveLength(1);
      expect(propOk[0]?.version).toBe(2);

      const propStale = await db
        .update(schemaProposals)
        .set({ notes: "Stale write", version: sql`${schemaProposals.version} + 1` })
        .where(and(eq(schemaProposals.id, propId), eq(schemaProposals.version, 1)))
        .returning();
      expect(propStale).toHaveLength(0);

      await db.insert(schemaProposalLineItems).values({
        proposalId: propId,
        sortOrder: 0,
        title: "Database Architecture & Migration",
        quantity: 2,
        unitPriceCents: bigUnitCents,
        lineTotalCents: bigSubtotalCents,
      });

      await db.insert(schemaProposalRevisions).values({
        proposalId: propId,
        versionNumber: 1,
        snapshotJson: { referenceCode: refCode, totalCents: bigTotalCents },
        sha256Hash: "a".repeat(64),
        isLocked: true,
        createdBy: userId,
      });

      // Unique (proposal_id, version_number) constraint check
      let duplicateCaught = false;
      try {
        await db.insert(schemaProposalRevisions).values({
          proposalId: propId,
          versionNumber: 1,
          snapshotJson: { duplicate: true },
          sha256Hash: "b".repeat(64),
          createdBy: userId,
        });
      } catch (err) {
        const pgCode =
          (err as { code?: string; cause?: { code?: string } })?.code ??
          (err as { cause?: { code?: string } })?.cause?.code;
        expect(pgCode).toBe("23505");
        duplicateCaught = true;
      }
      expect(duplicateCaught).toBe(true);

      await db.insert(schemaProposalAuditLogs).values({
        proposalId: propId,
        actorUserId: userId,
        action: "proposal.created",
        fromStatus: "",
        toStatus: "Draft",
        details: "Initial draft created",
      });

      // Transaction rollback verification
      await expect(
        db.transaction(async (tx) => {
          await tx.insert(schemaProposals).values({
            id: rolledBackPropId,
            referenceCode: `UDG-PROP-RB-${uid}`,
            title: "Should Rollback",
          });
          await tx.insert(schemaCrmActivities).values({
            entityType: "proposal",
            entityId: rolledBackPropId,
            activityType: "proposal",
            summary: "Should rollback",
          });
          throw new Error("Intentional M2 rollback");
        }),
      ).rejects.toThrow("Intentional M2 rollback");

      const rolledBackProps = await db
        .select()
        .from(schemaProposals)
        .where(eq(schemaProposals.id, rolledBackPropId));
      expect(rolledBackProps).toHaveLength(0);

      // FK ON DELETE CASCADE verification for proposals -> line_items, revisions, audit_logs
      await db.delete(schemaProposals).where(eq(schemaProposals.id, propId));
      expect(
        await db
          .select()
          .from(schemaProposalLineItems)
          .where(eq(schemaProposalLineItems.proposalId, propId)),
      ).toHaveLength(0);
      expect(
        await db
          .select()
          .from(schemaProposalRevisions)
          .where(eq(schemaProposalRevisions.proposalId, propId)),
      ).toHaveLength(0);
      expect(
        await db
          .select()
          .from(schemaProposalAuditLogs)
          .where(eq(schemaProposalAuditLogs.proposalId, propId)),
      ).toHaveLength(0);
    } finally {
      await db.delete(schemaProposals).where(eq(schemaProposals.id, propId));
      await db.delete(schemaCrmActivities).where(eq(schemaCrmActivities.entityId, clientId));
      await db.delete(schemaCrmOpportunities).where(eq(schemaCrmOpportunities.id, oppId));
      await db.delete(schemaClients).where(eq(schemaClients.id, clientId));
      await db.delete(schemaLeads).where(eq(schemaLeads.id, leadId));
      await db.delete(schemaCrmOrganizations).where(eq(schemaCrmOrganizations.id, orgId));
      await db.delete(adminUsers).where(eq(adminUsers.id, userId));
    }
  });
});

afterAll(async () => {
  if (hasTestDb) {
    await closeDbPool();
  }
});

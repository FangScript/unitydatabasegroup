import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/db/repositories/auth.repository";
import { retrieveRelevantDocs } from "@/lib/chat.server";
import { checkDbHealth, closeDbPool, getDb } from "@/db/client.server";
import { deleteRecord, readAllCollections, upsertRecord } from "@/db/repositories/cms.repository";
import { submitPublicLead } from "@/db/repositories/leads.repository";
import { readPublishedKnowledgeCorpus } from "@/db/repositories/knowledge.repository";
import { services as schemaServices, leads as schemaLeads } from "@/db/schema";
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
    await closeDbPool();
  });
});

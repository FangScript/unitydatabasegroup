import crypto from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq, or, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockCookies } = vi.hoisted(() => ({
  mockCookies: new Map<string, string>(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validatorFn: ((input: unknown) => unknown) | undefined;
    const builder = {
      validator(fn: (input: unknown) => unknown) {
        validatorFn = fn;
        return builder;
      },
      inputValidator(fn: (input: unknown) => unknown) {
        validatorFn = fn;
        return builder;
      },
      handler(fn: (ctx: { data: unknown }) => unknown) {
        return async (arg?: { data?: unknown }) => {
          const raw = arg?.data;
          const validated = validatorFn ? validatorFn(raw) : raw;
          return fn({ data: validated });
        };
      },
    };
    return builder;
  },
}));

vi.mock("@tanstack/react-start/server", () => ({
  getCookie: (name: string) => mockCookies.get(name),
  getRequestHeader: (name: string) => {
    if (name.toLowerCase() === "cookie") {
      return Array.from(mockCookies.entries())
        .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
        .join("; ");
    }
    return undefined;
  },
}));

import { closeDbPool, getDb } from "@/db/client.server";
import { authenticateAdmin, hashPassword } from "@/db/repositories/auth.repository";
import {
  createProposal,
  createProposalRevision,
  duplicateProposal,
  getProposalDetail,
  prepareContractDraftFromProposal,
  transitionProposalStatus,
  updateProposal,
} from "@/db/repositories/proposals.repository";
import {
  adminUsers,
  clients,
  contracts,
  crmActivities,
  crmContacts,
  crmOpportunities,
  crmOrganizations,
  leads,
  proposals,
  services,
} from "@/db/schema";
import {
  buildProposalRevisionSnapshot,
  canTransitionProposal,
  cloneProposalRevision,
  computeProposalLineTotal,
  computeProposalRevisionDiff,
  computeProposalTotals,
  CreateProposalInputSchema,
  isImmutableProposalStatus,
  NON_BINDING_PROPOSAL_DISCLAIMER,
} from "@/lib/proposals";
import {
  compareProposalRevisionsFn,
  createProposalFn,
  getProposalDetailFn,
  getProposalsWorkspaceFn,
  transitionProposalFn,
} from "@/lib/proposals-admin";
import { handleProposalPdfRequest } from "@/server/proposals/http";
import { renderProposalPdfBytes, resolveContainedProposalPdfPath } from "@/server/proposals/pdf";

describe("M6 Proposals & Quotations Unit Tests", () => {
  it("computes exact integer-cent line totals, optional item exclusion, discount bounds, and tax rounding", () => {
    expect(computeProposalLineTotal(3, 125_050)).toBe(375_150);
    expect(() => computeProposalLineTotal(0, 100)).toThrow(/quantity/i);
    expect(() => computeProposalLineTotal(1, -1)).toThrow(/unit price/i);
    expect(() => computeProposalLineTotal(2, Number.MAX_SAFE_INTEGER)).toThrow(/MAX_SAFE_INTEGER/i);

    const totals = computeProposalTotals({
      lineItems: [
        { quantity: 2, unitPriceCents: 150_000, isOptional: false, isSelected: true },
        { quantity: 1, unitPriceCents: 99_900, isOptional: true, isSelected: false }, // excluded
        { quantity: 1, unitPriceCents: 50_005, isOptional: true, isSelected: true }, // included
      ],
      discountCents: 25_000,
      taxRateBps: 825, // 8.25%
    });

    // subtotal = 300,000 + 50,005 = 350,005
    expect(totals.subtotalCents).toBe(350_005);
    // net = 350,005 - 25,000 = 325,005; tax = Math.round(325005 * 825 / 10000) = Math.round(26812.9125) = 26813
    expect(totals.taxCents).toBe(26_813);
    expect(totals.totalCents).toBe(351_818);

    // Discount exceeding subtotal must fail
    expect(() =>
      computeProposalTotals({
        lineItems: [{ quantity: 1, unitPriceCents: 10_000 }],
        discountCents: 10_001,
        taxRateBps: 0,
      }),
    ).toThrow(/exceed proposal subtotal/i);
  });

  it("enforces Zod bounds with Number.MAX_SAFE_INTEGER", () => {
    const valid = CreateProposalInputSchema.safeParse({
      title: "Cloud HA Architecture",
      currency: "USD",
      discountCents: 0,
      taxRateBps: 500,
      lineItems: [
        {
          title: "Primary Cluster",
          quantity: 1,
          unitPriceCents: 5_000_000,
        },
      ],
    });
    expect(valid.success).toBe(true);

    const overflow = CreateProposalInputSchema.safeParse({
      title: "Overflow",
      lineItems: [
        {
          title: "Too Big",
          quantity: 1,
          unitPriceCents: Number.MAX_SAFE_INTEGER + 1,
        },
      ],
    });
    expect(overflow.success).toBe(false);
  });

  it("enforces proposal lifecycle transitions, immutability, and non-binding disclaimer", () => {
    expect(NON_BINDING_PROPOSAL_DISCLAIMER).toBe(
      "Non-Binding Commercial Quotation — Not an Executed Contract",
    );

    expect(canTransitionProposal("Draft", "In Review")).toBe(true);
    expect(canTransitionProposal("In Review", "Approved")).toBe(true);
    expect(canTransitionProposal("Approved", "Sent")).toBe(true);
    expect(canTransitionProposal("Sent", "Accepted")).toBe(true);
    expect(canTransitionProposal("Sent", "Declined")).toBe(true);
    expect(canTransitionProposal("Sent", "Expired")).toBe(true);
    expect(canTransitionProposal("Accepted", "Archived")).toBe(true);

    // Invalid shortcuts blocked
    expect(canTransitionProposal("Draft", "Approved")).toBe(false);
    expect(canTransitionProposal("Draft", "Sent")).toBe(false);
    expect(canTransitionProposal("Draft", "Accepted")).toBe(false);
    expect(canTransitionProposal("Accepted", "Draft")).toBe(false);
    expect(canTransitionProposal("Archived", "Draft")).toBe(false);

    expect(isImmutableProposalStatus("Draft")).toBe(false);
    expect(isImmutableProposalStatus("In Review")).toBe(false);
    for (const st of ["Approved", "Sent", "Accepted", "Declined", "Expired", "Archived"]) {
      expect(isImmutableProposalStatus(st)).toBe(true);
    }
  });

  it("computes structured diffs between cloned proposal revisions", () => {
    const v1 = buildProposalRevisionSnapshot({
      referenceCode: "UDG-PROP-2026-1001",
      versionNumber: 1,
      title: "PostgreSQL HA Assessment",
      status: "Approved",
      clientId: "cli-1",
      opportunityId: null,
      organizationId: null,
      contactId: null,
      currency: "USD",
      subtotalCents: 200_000,
      discountCents: 0,
      taxRateBps: 0,
      taxCents: 0,
      totalCents: 200_000,
      validUntil: "2026-12-31",
      paymentSchedule: "100% Net 30",
      scopeSummary: "Initial scope",
      deliverables: ["Assessment Report"],
      exclusions: ["24/7 Pager"],
      assumptions: ["VPN access provided"],
      milestones: [],
      notes: "",
      serviceIds: [],
      lineItems: [
        {
          sortOrder: 0,
          serviceId: null,
          title: "Architecture Audit",
          description: "",
          isOptional: false,
          isSelected: true,
          quantity: 1,
          unitPriceCents: 200_000,
          lineTotalCents: 200_000,
        },
      ],
    });

    const v2 = cloneProposalRevision(v1);
    expect(v2.versionNumber).toBe(2);
    expect(v2.status).toBe("Draft");
    v2.scopeSummary = "Expanded HA + failover drill scope";
    v2.totalCents = 350_000;
    v2.subtotalCents = 350_000;
    v2.lineItems.push({
      sortOrder: 1,
      serviceId: null,
      title: "Failover Drill",
      description: "",
      isOptional: false,
      isSelected: true,
      quantity: 1,
      unitPriceCents: 150_000,
      lineTotalCents: 150_000,
    });

    const diff = computeProposalRevisionDiff(v1, v2);
    expect(diff.hasChanges).toBe(true);
    expect(diff.fromVersion).toBe(1);
    expect(diff.toVersion).toBe(2);
    expect(diff.totalDeltaCents).toBe(150_000);
    expect(diff.fieldChanges.some((c) => c.field === "scopeSummary")).toBe(true);
    expect(diff.lineItemChanges).toHaveLength(1);
    expect(diff.lineItemChanges[0]?.change).toBe("added");
    expect(diff.lineItemChanges[0]?.title).toBe("Failover Drill");
  });

  it("generates branded Unity PDF bytes with pdf-lib and blocks path traversal", async () => {
    const { bytes, sha256 } = await renderProposalPdfBytes({
      referenceCode: "UDG-PROP-2026-1099",
      versionNumber: 1,
      status: "Approved",
      title: "Enterprise Migration & HA — Phase 1 → Phase 2",
      currency: "USD",
      validUntil: "2026-12-31",
      paymentSchedule: "50% deposit, 50% on acceptance",
      scopeSummary: "Zero-downtime PostgreSQL upgrade and read-replica topology.",
      deliverables: ["Runbook", "Cutover Execution"],
      exclusions: ["Hardware procurement"],
      assumptions: ["Maintenance window approved"],
      milestones: [
        {
          title: "Kickoff & Staging",
          targetDate: "2026-11-15",
          percentage: 50,
          amountCents: 250_000,
        },
      ],
      notes: "Quoted in USD.",
      subtotalCents: 500_000,
      discountCents: 50_000,
      taxRateBps: 600,
      taxCents: 27_000,
      totalCents: 477_000,
      clientName: "Acme Corp",
      clientEmail: "cto@acme.test",
      lineItems: [
        {
          title: "Database Migration",
          description: "PG 14 -> PG 16",
          isOptional: false,
          isSelected: true,
          quantity: 1,
          unitPriceCents: 500_000,
          lineTotalCents: 500_000,
        },
        {
          title: "Optional DR Standby",
          description: "Cross-region replica",
          isOptional: true,
          isSelected: false,
          quantity: 1,
          unitPriceCents: 120_000,
          lineTotalCents: 120_000,
        },
      ],
    });

    expect(Buffer.from(bytes.slice(0, 5)).toString("ascii")).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(1500);
    expect(sha256).toMatch(/^[a-f0-9]{64}$/);

    expect(() => resolveContainedProposalPdfPath("../secret.pdf")).toThrow(/Invalid proposal PDF/i);
    expect(() => resolveContainedProposalPdfPath("sub/file.pdf")).toThrow(/Invalid proposal PDF/i);
    expect(() => resolveContainedProposalPdfPath("file.txt")).toThrow(/Unsafe proposal PDF/i);
  });
});

const hasTestDb = Boolean(process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"]);

describe.skipIf(!hasTestDb)("M6 Proposals PostgreSQL 16.16 Integration Suite", () => {
  let tmpContractsDir = "";
  const origContractsDir = process.env["CONTRACTS_DIR"];
  const uid = crypto.randomBytes(4).toString("hex");

  const adminId = `m6-adm-${uid}`;
  const leadMgrId = `m6-lm-${uid}`;
  const viewerId = `m6-vw-${uid}`;
  const serviceId = `m6-svc-${uid}`;
  const orgId = `m6-org-${uid}`;
  const leadId = `m6-lead-${uid}`;
  const clientId = `m6-cli-${uid}`;
  const contactId = `m6-con-${uid}`;
  const oppId = `m6-opp-${uid}`;

  const createdProposalIds: string[] = [];

  let adminToken = "";
  let leadMgrToken = "";
  let viewerToken = "";

  beforeAll(async () => {
    if (!process.env["DATABASE_URL"] && process.env["TEST_DATABASE_URL"]) {
      process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
    }
    tmpContractsDir = mkdtempSync(path.join(os.tmpdir(), "unity-m6-props-"));
    process.env["CONTRACTS_DIR"] = tmpContractsDir;

    const db = getDb();
    const pwHash = hashPassword("ProposalTest!2026");

    await db.insert(adminUsers).values([
      {
        id: adminId,
        name: "M6 Admin",
        email: `m6-admin-${uid}@unity.test`,
        role: "Administrator",
        status: "Active",
        passwordHash: pwHash,
      },
      {
        id: leadMgrId,
        name: "M6 LeadMgr",
        email: `m6-lm-${uid}@unity.test`,
        role: "Lead Manager",
        status: "Active",
        passwordHash: pwHash,
      },
      {
        id: viewerId,
        name: "M6 Viewer",
        email: `m6-viewer-${uid}@unity.test`,
        role: "Viewer",
        status: "Active",
        passwordHash: pwHash,
      },
    ]);

    const [admAuth, lmAuth, vwAuth] = await Promise.all([
      authenticateAdmin(`m6-admin-${uid}@unity.test`, "ProposalTest!2026", {}, db),
      authenticateAdmin(`m6-lm-${uid}@unity.test`, "ProposalTest!2026", {}, db),
      authenticateAdmin(`m6-viewer-${uid}@unity.test`, "ProposalTest!2026", {}, db),
    ]);
    if (!admAuth.ok || !lmAuth.ok || !vwAuth.ok) {
      throw new Error("Failed to authenticate test users.");
    }
    adminToken = admAuth.token;
    leadMgrToken = lmAuth.token;
    viewerToken = vwAuth.token;

    await db.insert(services).values({
      id: serviceId,
      slug: `m6-service-${uid}`,
      title: "PostgreSQL High Availability Engineering",
      category: "Database Engineering",
      status: "Published",
    });

    await db.insert(crmOrganizations).values({
      id: orgId,
      legalName: "Northwind Data Corp",
      country: "United States",
      address: "100 Enterprise Way, Reston, VA",
      ownerUserId: adminId,
    });

    await db.insert(leads).values({
      id: leadId,
      name: "Jordan Lee",
      company: "Northwind Data Corp",
      email: `jordan-${uid}@northwind.test`,
      status: "Qualified",
    });

    await db.insert(clients).values({
      id: clientId,
      companyName: "Northwind Data Corp",
      contactName: "Jordan Lee",
      email: `jordan-${uid}@northwind.test`,
      linkedLeadId: leadId,
      organizationId: orgId,
      address: "100 Enterprise Way, Reston, VA",
    });

    await db.insert(crmContacts).values({
      id: contactId,
      organizationId: orgId,
      leadId,
      fullName: "Jordan Lee",
      jobTitle: "VP Engineering",
      email: `jordan-${uid}@northwind.test`,
    });

    await db.insert(crmOpportunities).values({
      id: oppId,
      title: "Northwind PG16 Upgrade",
      leadId,
      organizationId: orgId,
      contactId,
      clientId,
      stage: "Proposal Sent",
      valueCents: 1_250_000,
      currency: "USD",
      ownerUserId: adminId,
    });
  });

  afterAll(async () => {
    const db = getDb();
    for (const pid of createdProposalIds) {
      await db.delete(crmActivities).where(eq(crmActivities.entityId, pid));
      await db.delete(proposals).where(eq(proposals.id, pid));
    }
    await db.delete(crmActivities).where(eq(crmActivities.entityId, oppId));
    await db.delete(crmActivities).where(eq(crmActivities.entityId, clientId));
    await db.delete(crmOpportunities).where(eq(crmOpportunities.id, oppId));
    await db.delete(crmContacts).where(eq(crmContacts.id, contactId));
    await db.delete(clients).where(eq(clients.id, clientId));
    await db.delete(leads).where(eq(leads.id, leadId));
    await db.delete(crmOrganizations).where(eq(crmOrganizations.id, orgId));
    await db.delete(services).where(eq(services.id, serviceId));
    await db.delete(adminUsers).where(eq(adminUsers.id, adminId));
    await db.delete(adminUsers).where(eq(adminUsers.id, leadMgrId));
    await db.delete(adminUsers).where(eq(adminUsers.id, viewerId));

    if (origContractsDir === undefined) delete process.env["CONTRACTS_DIR"];
    else process.env["CONTRACTS_DIR"] = origContractsDir;
    if (tmpContractsDir) rmSync(tmpContractsDir, { recursive: true, force: true });
    await closeDbPool();
  });

  beforeEach(() => {
    mockCookies.clear();
  });

  it("allocates atomic UDG-PROP reference codes via proposal_ref_seq under concurrent creates", async () => {
    const db = getDb();
    const [p1, p2] = await Promise.all([
      createProposal(
        {
          title: "Concurrent Prop A",
          opportunityId: oppId,
          currency: "USD",
          discountCents: 0,
          taxRateBps: 0,
          validUntil: "2026-12-31",
          paymentSchedule: "Net 30",
          scopeSummary: "Scope A",
          deliverables: ["Deliverable A"],
          exclusions: [],
          assumptions: [],
          milestones: [],
          notes: "",
          serviceIds: [],
          lineItems: [
            {
              serviceId,
              title: "PG HA Setup",
              description: "Setup",
              isOptional: false,
              isSelected: true,
              quantity: 1,
              unitPriceCents: 500_000,
            },
          ],
          actorUserId: adminId,
        },
        db,
      ),
      createProposal(
        {
          title: "Concurrent Prop B",
          clientId,
          currency: "USD",
          discountCents: 0,
          taxRateBps: 0,
          validUntil: "2026-12-31",
          paymentSchedule: "Net 30",
          scopeSummary: "Scope B",
          deliverables: ["Deliverable B"],
          exclusions: [],
          assumptions: [],
          milestones: [],
          notes: "",
          serviceIds: [],
          lineItems: [
            {
              title: "Audit",
              description: "",
              isOptional: false,
              isSelected: true,
              quantity: 2,
              unitPriceCents: 100_000,
            },
          ],
          actorUserId: adminId,
        },
        db,
      ),
    ]);
    createdProposalIds.push(p1.proposal.id, p2.proposal.id);

    expect(p1.proposal.referenceCode).toMatch(/^UDG-PROP-\d{4}-\d{4,}$/);
    expect(p2.proposal.referenceCode).toMatch(/^UDG-PROP-\d{4}-\d{4,}$/);
    expect(p1.proposal.referenceCode).not.toBe(p2.proposal.referenceCode);
    // Auto-populated from opportunity
    expect(p1.proposal.clientId).toBe(clientId);
    expect(p1.proposal.organizationId).toBe(orgId);
    expect(p1.proposal.contactId).toBe(contactId);
    expect(p1.proposal.serviceIds).toContain(serviceId);
  });

  it("enforces optimistic concurrency, server-side immutability, revision locking, cloning, duplication, and non-binding contract handoff", async () => {
    const db = getDb();
    const created = await createProposal(
      {
        title: "Lifecycle & Immutability Proposal",
        opportunityId: oppId,
        currency: "USD",
        discountCents: 50_000,
        taxRateBps: 500,
        validUntil: "2026-12-31",
        paymentSchedule: "50% upfront, 50% delivery",
        scopeSummary: "Initial v1 scope",
        deliverables: ["HA Cluster"],
        exclusions: ["Hardware"],
        assumptions: ["SSH/VPN access"],
        milestones: [
          {
            title: "Kickoff",
            targetDate: "2026-11-01",
            percentage: 50,
            amountCents: 475_000,
            description: "",
          },
        ],
        notes: "v1 notes",
        serviceIds: [serviceId],
        lineItems: [
          {
            serviceId,
            title: "HA Engineering",
            description: "Primary + Replica",
            isOptional: false,
            isSelected: true,
            quantity: 2,
            unitPriceCents: 500_000,
          },
          {
            title: "Optional 24/7 On-Call",
            description: "Excluded option",
            isOptional: true,
            isSelected: false,
            quantity: 1,
            unitPriceCents: 300_000,
          },
        ],
        actorUserId: adminId,
      },
      db,
    );
    createdProposalIds.push(created.proposal.id);

    // Subtotal = 1,000,000, discount = 50,000 -> net = 950,000, tax 5% = 47,500 -> total = 997,500
    expect(created.proposal.subtotalCents).toBe(1_000_000);
    expect(created.proposal.totalCents).toBe(997_500);
    expect(created.proposal.version).toBe(1);

    // Valid update increments version
    const updated = await updateProposal(
      {
        proposalId: created.proposal.id,
        expectedVersion: 1,
        title: "Lifecycle & Immutability Proposal (Updated)",
        clientId,
        opportunityId: oppId,
        organizationId: orgId,
        contactId,
        currency: "USD",
        discountCents: 50_000,
        taxRateBps: 500,
        validUntil: "2026-12-31",
        paymentSchedule: "50% upfront, 50% delivery",
        scopeSummary: "Updated v1 scope",
        deliverables: ["HA Cluster", "Runbook"],
        exclusions: ["Hardware"],
        assumptions: ["SSH/VPN access"],
        milestones: [],
        notes: "v1 updated",
        serviceIds: [serviceId],
        lineItems: [
          {
            serviceId,
            title: "HA Engineering",
            description: "Primary + Replica",
            isOptional: false,
            isSelected: true,
            quantity: 2,
            unitPriceCents: 500_000,
          },
        ],
        actorUserId: adminId,
      },
      db,
    );
    expect(updated.proposal.version).toBe(2);

    // Stale expectedVersion=1 must throw optimistic conflict
    await expect(
      updateProposal(
        {
          proposalId: created.proposal.id,
          expectedVersion: 1,
          title: "Stale Overwrite",
          currency: "USD",
          discountCents: 0,
          taxRateBps: 0,
          validUntil: "",
          paymentSchedule: "",
          scopeSummary: "",
          deliverables: [],
          exclusions: [],
          assumptions: [],
          milestones: [],
          notes: "",
          serviceIds: [],
          lineItems: [
            {
              title: "Stale",
              description: "",
              isOptional: false,
              isSelected: true,
              quantity: 1,
              unitPriceCents: 100,
            },
          ],
          actorUserId: adminId,
        },
        db,
      ),
    ).rejects.toThrow(/version conflict/i);

    // Draft -> In Review -> Approved -> Sent -> Accepted
    const inReview = await transitionProposalStatus(
      {
        proposalId: created.proposal.id,
        toStatus: "In Review",
        expectedVersion: 2,
        actorUserId: leadMgrId,
      },
      db,
    );
    const approved = await transitionProposalStatus(
      {
        proposalId: created.proposal.id,
        toStatus: "Approved",
        expectedVersion: inReview.proposal.version,
        actorUserId: adminId,
      },
      db,
    );
    expect(approved.revisionLocked).toBe(true);
    expect(approved.proposal.approvedBy).toBe(adminId);

    // Server-side immutability: direct edit on Approved must be rejected
    await expect(
      updateProposal(
        {
          proposalId: created.proposal.id,
          expectedVersion: approved.proposal.version,
          title: "Illegal Direct Edit",
          currency: "USD",
          discountCents: 0,
          taxRateBps: 0,
          validUntil: "",
          paymentSchedule: "",
          scopeSummary: "",
          deliverables: [],
          exclusions: [],
          assumptions: [],
          milestones: [],
          notes: "",
          serviceIds: [],
          lineItems: [
            {
              title: "Tamper",
              description: "",
              isOptional: false,
              isSelected: true,
              quantity: 1,
              unitPriceCents: 100,
            },
          ],
          actorUserId: adminId,
        },
        db,
      ),
    ).rejects.toThrow(/cannot be edited directly/i);

    const sent = await transitionProposalStatus(
      {
        proposalId: created.proposal.id,
        toStatus: "Sent",
        expectedVersion: approved.proposal.version,
        actorUserId: leadMgrId,
      },
      db,
    );

    // Non-binding boundary: Sent proposal cannot prepare contract draft yet
    await expect(prepareContractDraftFromProposal(created.proposal.id, db)).rejects.toThrow(
      /Only Accepted proposals/i,
    );

    const accepted = await transitionProposalStatus(
      {
        proposalId: created.proposal.id,
        toStatus: "Accepted",
        expectedVersion: sent.proposal.version,
        actorUserId: adminId,
      },
      db,
    );
    expect(accepted.proposal.status).toBe("Accepted");

    // Verify contracts table has NOT auto-created any contract for this client/proposal
    const contractScope = or(
      eq(contracts.clientId, clientId),
      eq(contracts.title, accepted.proposal.title),
    );
    const beforeContractsCountRes = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(contracts)
      .where(contractScope);
    const beforeContractsCount = Number(beforeContractsCountRes[0]?.count ?? 0);
    expect(beforeContractsCount).toBe(0);

    const prefill = await prepareContractDraftFromProposal(created.proposal.id, db);
    expect(prefill.proposalId).toBe(created.proposal.id);
    expect(prefill.proposalRef).toBe(created.proposal.referenceCode);
    expect(prefill.clientId).toBe(clientId);
    expect(prefill.title).toBe(accepted.proposal.title);
    expect(prefill.scopeSummary).toBe("Updated v1 scope");
    expect(prefill.totalCents).toBe(997_500);
    expect(prefill.nonBindingSourceNotice).toBe(NON_BINDING_PROPOSAL_DISCLAIMER);

    const afterContractsCountRes = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(contracts)
      .where(contractScope);
    expect(Number(afterContractsCountRes[0]?.count ?? 0)).toBe(0);

    // Clone v2 revision as editable Draft while keeping v1 locked
    const cloned = await createProposalRevision(
      {
        proposalId: created.proposal.id,
        expectedVersion: accepted.proposal.version,
        actorUserId: adminId,
      },
      db,
    );
    expect(cloned.proposal.currentVersion).toBe(2);
    expect(cloned.proposal.status).toBe("Draft");

    const v2Updated = await updateProposal(
      {
        proposalId: created.proposal.id,
        expectedVersion: cloned.proposal.version,
        title: "Lifecycle & Immutability Proposal v2",
        clientId,
        opportunityId: oppId,
        organizationId: orgId,
        contactId,
        currency: "USD",
        discountCents: 0,
        taxRateBps: 500,
        validUntil: "2027-01-15",
        paymentSchedule: "Net 30",
        scopeSummary: "Expanded v2 scope",
        deliverables: ["HA Cluster", "Runbook", "DR Drill"],
        exclusions: ["Hardware"],
        assumptions: ["SSH/VPN access"],
        milestones: [],
        notes: "v2 change order",
        serviceIds: [serviceId],
        lineItems: [
          {
            serviceId,
            title: "HA Engineering",
            description: "Primary + Replica",
            isOptional: false,
            isSelected: true,
            quantity: 3,
            unitPriceCents: 500_000,
          },
        ],
        actorUserId: adminId,
      },
      db,
    );
    expect(v2Updated.proposal.totalCents).toBe(1_575_000);

    const detail = await getProposalDetail(created.proposal.id, db);
    expect(detail?.revisions).toHaveLength(2);
    const v1Rev = detail?.revisions.find((r) => r.versionNumber === 1);
    const v2Rev = detail?.revisions.find((r) => r.versionNumber === 2);
    expect(v1Rev?.isLocked).toBe(true);
    expect(v1Rev?.sha256Hash).toMatch(/^[a-f0-9]{64}$/);
    expect(v2Rev?.isLocked).toBe(false);
    expect(detail?.auditLogs.length).toBeGreaterThanOrEqual(7);

    // Duplicate proposal
    const dup = await duplicateProposal(
      { proposalId: created.proposal.id, actorUserId: adminId },
      db,
    );
    createdProposalIds.push(dup.proposal.id);
    expect(dup.proposal.referenceCode).not.toBe(created.proposal.referenceCode);
    expect(dup.proposal.status).toBe("Draft");
    expect(dup.proposal.title).toContain("(Copy)");
  });

  it("enforces RBAC, Viewer monetary masking, and private PDF HTTP streaming with SHA-256", async () => {
    const db = getDb();
    const created = await createProposal(
      {
        title: "RBAC & PDF Test Proposal",
        opportunityId: oppId,
        currency: "USD",
        discountCents: 10_000,
        taxRateBps: 500,
        validUntil: "2026-12-31",
        paymentSchedule: "Net 15",
        scopeSummary: "Confidential commercial quotation",
        deliverables: ["Architecture Doc"],
        exclusions: [],
        assumptions: [],
        milestones: [
          {
            title: "Phase 1",
            targetDate: "2026-11-30",
            percentage: 100,
            amountCents: 199_500,
            description: "Full delivery",
          },
        ],
        notes: "Private",
        serviceIds: [serviceId],
        lineItems: [
          {
            serviceId,
            title: "Consulting",
            description: "Senior DBA",
            isOptional: false,
            isSelected: true,
            quantity: 1,
            unitPriceCents: 200_000,
          },
        ],
        actorUserId: adminId,
      },
      db,
    );
    createdProposalIds.push(created.proposal.id);

    // Viewer: masks all monetary fields as null & blocks create/PDF
    mockCookies.set("unity_admin_session", viewerToken);
    const viewerWs = await getProposalsWorkspaceFn();
    expect(viewerWs.permissions.canViewValues).toBe(false);
    const viewerItem = viewerWs.items.find((i) => i.id === created.proposal.id);
    expect(viewerItem).toBeTruthy();
    expect(viewerItem?.totalCents).toBeNull();
    expect(viewerItem?.subtotalCents).toBeNull();
    expect(viewerItem?.discountCents).toBeNull();
    expect(viewerItem?.taxCents).toBeNull();

    const viewerDetail = await getProposalDetailFn({ data: { proposalId: created.proposal.id } });
    expect(viewerDetail.detail.proposal.totalCents).toBeNull();
    expect(viewerDetail.detail.lineItems[0]?.unitPriceCents).toBeNull();
    expect(viewerDetail.detail.lineItems[0]?.lineTotalCents).toBeNull();
    expect(viewerDetail.detail.proposal.milestonesJson[0]?.amountCents).toBeNull();
    expect(viewerDetail.detail.revisions[0]?.snapshotJson["totalCents"]).toBeNull();
    expect(viewerDetail.detail.opportunity?.valueCents).toBeNull();

    const viewerDiff = await compareProposalRevisionsFn({
      data: { proposalId: created.proposal.id, fromVersion: 1, toVersion: 1 },
    });
    expect(viewerDiff.diff.totalDeltaCents).toBeNull();

    await expect(
      createProposalFn({
        data: {
          title: "Viewer Cannot Create",
          lineItems: [{ title: "Item", quantity: 1, unitPriceCents: 100 }],
        },
      }),
    ).rejects.toThrow(/proposals:write/);

    // Lead Manager: cannot approve (proposals:approve), CAN submit for review and mark Sent
    mockCookies.set("unity_admin_session", leadMgrToken);
    await transitionProposalFn({
      data: {
        proposalId: created.proposal.id,
        toStatus: "In Review",
        expectedVersion: 1,
      },
    });
    await expect(
      transitionProposalFn({
        data: {
          proposalId: created.proposal.id,
          toStatus: "Approved",
          expectedVersion: 2,
        },
      }),
    ).rejects.toThrow(/proposals:approve/);

    // Administrator approves
    mockCookies.set("unity_admin_session", adminToken);
    await transitionProposalFn({
      data: {
        proposalId: created.proposal.id,
        toStatus: "Approved",
        expectedVersion: 2,
      },
    });

    // Lead Manager marks Sent
    mockCookies.set("unity_admin_session", leadMgrToken);
    await transitionProposalFn({
      data: {
        proposalId: created.proposal.id,
        toStatus: "Sent",
        expectedVersion: 3,
      },
    });

    // HTTP PDF handler tests
    const unauthRes = await handleProposalPdfRequest(
      new Request(`https://unity.test/api/proposals/${created.proposal.id}/pdf`),
      created.proposal.id,
      db,
    );
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.headers.get("cache-control")).toBe("private, no-store");

    const viewerPdfRes = await handleProposalPdfRequest(
      new Request(`https://unity.test/api/proposals/${created.proposal.id}/pdf`, {
        headers: { cookie: `unity_admin_session=${encodeURIComponent(viewerToken)}` },
      }),
      created.proposal.id,
      db,
    );
    expect(viewerPdfRes.status).toBe(403);
    expect(viewerPdfRes.headers.get("cache-control")).toBe("private, no-store");
    expect(viewerPdfRes.headers.get("x-content-type-options")).toBe("nosniff");

    const badPathRes = await handleProposalPdfRequest(
      new Request("https://unity.test/api/proposals/..%2fsecret/pdf", {
        headers: { cookie: `unity_admin_session=${encodeURIComponent(adminToken)}` },
      }),
      "../secret",
      db,
    );
    expect(badPathRes.status).toBe(400);

    const missingRes = await handleProposalPdfRequest(
      new Request("https://unity.test/api/proposals/prop-nonexistent/pdf", {
        headers: { cookie: `unity_admin_session=${encodeURIComponent(adminToken)}` },
      }),
      "prop-nonexistent",
      db,
    );
    expect(missingRes.status).toBe(404);

    // Authorized Admin PDF download
    const okPdfRes = await handleProposalPdfRequest(
      new Request(`https://unity.test/api/proposals/${created.proposal.id}/pdf`, {
        headers: { cookie: `unity_admin_session=${encodeURIComponent(adminToken)}` },
      }),
      created.proposal.id,
      db,
    );
    expect(okPdfRes.status).toBe(200);
    expect(okPdfRes.headers.get("content-type")).toBe("application/pdf");
    expect(okPdfRes.headers.get("cache-control")).toBe("private, no-store");
    expect(okPdfRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(okPdfRes.headers.get("content-disposition")).toContain(
      `filename="${created.proposal.referenceCode}-v1.pdf"`,
    );

    const pdfBuf = Buffer.from(await okPdfRes.arrayBuffer());
    expect(pdfBuf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    const computedSha = crypto.createHash("sha256").update(pdfBuf).digest("hex");

    const refreshed = await getProposalDetail(created.proposal.id, db);
    expect(refreshed?.proposal.pdfSha256).toBe(computedSha);
    expect(refreshed?.proposal.pdfStorageKey).toMatch(/\.pdf$/);

    const storedPath = resolveContainedProposalPdfPath(refreshed!.proposal.pdfStorageKey);
    expect(storedPath.startsWith(path.resolve(tmpContractsDir, "proposals"))).toBe(true);
    expect(crypto.createHash("sha256").update(readFileSync(storedPath)).digest("hex")).toBe(
      computedSha,
    );
  });
});

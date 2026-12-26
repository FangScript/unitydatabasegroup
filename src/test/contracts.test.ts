// @vitest-environment node
import crypto from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { eq } from "drizzle-orm";
import type { PoolClient } from "pg";

const { mockCookieHeaderRef } = vi.hoisted(() => ({
  mockCookieHeaderRef: { current: undefined as string | undefined },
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
  getRequestHeader: (name: string) =>
    name.toLowerCase() === "cookie" ? mockCookieHeaderRef.current : undefined,
}));

import { closeDbPool, getDb, getPgPool } from "@/db/client.server";
import {
  adminSessions,
  adminUsers,
  clients,
  contractAuditLogs,
  contractParties,
  contracts,
  contractTemplates,
  contractVersions,
  hiringCases,
  hiringEvents,
  hiringMail,
  jobApplications,
  jobPostings,
  proposals,
  signatureEvents,
  candidates,
} from "@/db/schema";
import {
  createContractAmendmentVersion,
  createContractDraft,
  getContractDetail,
  getProposalPrefillData,
  inspectContractEvidence,
  listAcceptedProposalsForPrefill,
  normalizeAndValidateParties,
  processVerifiedEsignWebhookEvent,
  saveContractParties,
  transitionContractStatus,
  updateContractDraftVersion,
} from "@/db/repositories/contracts.repository";
import {
  createContractAmendmentFn,
  createContractDraftFn,
  getProposalPrefillFn,
  inspectContractEvidenceFn,
  saveContractPartiesFn,
  transitionContractFn,
} from "@/lib/contracts-admin";
import { computeVersionLineDiff } from "@/lib/contracts";
import { getEsignConfig } from "@/lib/env.server";
import { canApproveOrSignContracts } from "@/lib/rbac";
import { generateContractPreviewPdf, handleContractPreviewRequest } from "@/server/contracts/http";
import { computeDocumentSha256, getEsignAdapter } from "@/server/esign/adapter";
import { Documenso } from "@/server/esign/documenso";
import { operate } from "@/server/hiring";
import serverApp from "@/server";

const hasTestDb = Boolean(process.env["TEST_DATABASE_URL"]);

describe("M8 Contracts & Agreements — Unit Guards", () => {
  it("keeps e-signature disabled by default (ESIGN_ENABLED=false, ESIGN_PROVIDER=none)", async () => {
    vi.stubEnv("ESIGN_ENABLED", "false");
    vi.stubEnv("ESIGN_PROVIDER", "none");
    vi.stubEnv("UNITY_SIGNING_APPROVED", "");
    try {
      const cfg = getEsignConfig();
      expect(cfg.enabled).toBe(false);
      expect(cfg.provider).toBe("none");

      const adapter = getEsignAdapter();
      expect(adapter.enabled).toBe(false);
      expect(adapter.provider).toBe("none");
      await expect(
        adapter.createEnvelope({
          contractId: "ctr-unit",
          versionNumber: 1,
          title: "Unit Test",
          documentSha256: "a".repeat(64),
          documentText: "Body",
          recipients: [
            {
              name: "Alice",
              email: "alice@example.com",
              role: "Client",
              order: 1,
              verificationMethod: "email_otp",
            },
          ],
        }),
      ).rejects.toThrow(/disabled pending business approval/i);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("enforces canApproveOrSignContracts dual-gate", () => {
    expect(canApproveOrSignContracts("Super Admin", false, "contracts:approve")).toBe(false);
    expect(canApproveOrSignContracts("Super Admin", false, "contracts:sign")).toBe(false);
    expect(canApproveOrSignContracts("Super Admin", true, "contracts:approve")).toBe(true);
    expect(canApproveOrSignContracts("Super Admin", true, "contracts:sign")).toBe(true);
    expect(canApproveOrSignContracts("Administrator", true, "contracts:approve")).toBe(false);
    expect(canApproveOrSignContracts("Administrator", true, "contracts:sign")).toBe(false);
    expect(canApproveOrSignContracts("Lead Manager", true, "contracts:approve")).toBe(false);
    expect(canApproveOrSignContracts("Viewer", true, "contracts:approve")).toBe(false);
  });

  it("computes deterministic line diffs and validates multi-party constraints", () => {
    const diff = computeVersionLineDiff(
      "Line A\nFee: $10,000\nLine C",
      "Line A\nFee: $12,500\nLine C\nLine D",
    );
    expect(diff).toEqual([
      { kind: "same", line: "Line A" },
      { kind: "removed", line: "Fee: $10,000" },
      { kind: "added", line: "Fee: $12,500" },
      { kind: "same", line: "Line C" },
      { kind: "added", line: "Line D" },
    ]);

    const parties = normalizeAndValidateParties([
      { role: "Client", fullName: "Bob", email: "BOB@example.com", signingOrder: 2 },
      { role: "Company", fullName: "Natie", email: "natie@unity.test", signingOrder: 1 },
    ]);
    expect(parties.map((p) => p.email)).toEqual(["natie@unity.test", "bob@example.com"]);

    expect(() =>
      normalizeAndValidateParties([
        { role: "Client", fullName: "A", email: "dup@example.com" },
        { role: "Witness", fullName: "B", email: "DUP@example.com" },
      ]),
    ).toThrow(/Duplicate party email/i);

    expect(() =>
      normalizeAndValidateParties(
        Array.from({ length: 7 }, (_, i) => ({
          role: "Client",
          fullName: `P${i}`,
          email: `p${i}@example.com`,
        })),
      ),
    ).toThrow(/maximum of 6/i);
  });

  it("generates a valid PDF draft preview even with Unicode punctuation and long tokens", async () => {
    const bytes = await generateContractPreviewPdf({
      contract: {
        id: "ctr-preview-unit",
        title: "MSA — Enterprise PostgreSQL Modernization",
        category: "Client Services Agreement",
        status: "Draft",
        currentVersion: 1,
        contractAmountUsd: 25000,
        currency: "USD",
        paymentTerms: "50% upfront, 50% on delivery",
        startDate: "2026-12-30",
        provider: "none",
        providerEnvelopeId: "",
      },
      version: {
        versionNumber: 1,
        renderedText: `Section 1 → Scope\nHash_${"x".repeat(120)}\n“Quoted” clause…`,
        sha256Hash: computeDocumentSha256("sample"),
        status: "Draft",
        isLocked: false,
      },
      parties: [
        {
          role: "Client",
          fullName: "Dana Chief",
          email: "dana@example.com",
          organization: "Acme Corp",
          signingOrder: 1,
          verificationMethod: "email_otp",
          status: "Pending",
        },
      ],
    });
    expect(Buffer.from(bytes.slice(0, 5)).toString("utf8")).toBe("%PDF-");
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });
});

describe.skipIf(!hasTestDb)("M8 Contracts & Agreements — PostgreSQL Integration", () => {
  let contractsTmpDir = "";
  const origContractsDir = process.env["CONTRACTS_DIR"];
  const uid = `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;

  const sigAdminId = `m8-sig-${uid}`;
  const nonSigSuperId = `m8-nonsig-${uid}`;
  const viewerId = `m8-viewer-${uid}`;
  const leadMgrId = `m8-lm-${uid}`;
  const sigToken = `tok-sig-${uid}`;
  const nonSigToken = `tok-nonsig-${uid}`;
  const viewerToken = `tok-viewer-${uid}`;
  const lmToken = `tok-lm-${uid}`;
  const tplId = `m8-tpl-${uid}`;
  const clientId = `m8-cli-${uid}`;
  const accPropId = `m8-prop-acc-${uid}`;
  const draftPropId = `m8-prop-draft-${uid}`;
  const jobId = `m8-job-${uid}`;
  const appId = `m8-app-${uid}`;
  const createdContractIds: string[] = [];

  beforeAll(async () => {
    process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
    contractsTmpDir = mkdtempSync(path.join(os.tmpdir(), "unity-m8-contracts-"));
    process.env["CONTRACTS_DIR"] = contractsTmpDir;

    const db = getDb();
    const future = new Date(Date.now() + 3_600_000);
    await db.insert(adminUsers).values([
      {
        id: sigAdminId,
        name: "Authorized Signatory",
        email: `sig-${uid}@unity.test`,
        role: "Super Admin",
        status: "Active",
        isAuthorizedSignatory: true,
      },
      {
        id: nonSigSuperId,
        name: "Non-Signatory Super",
        email: `nonsig-${uid}@unity.test`,
        role: "Super Admin",
        status: "Active",
        isAuthorizedSignatory: false,
      },
      {
        id: viewerId,
        name: "Viewer User",
        email: `viewer-${uid}@unity.test`,
        role: "Viewer",
        status: "Active",
        isAuthorizedSignatory: false,
      },
      {
        id: leadMgrId,
        name: "Lead Mgr User",
        email: `lm-${uid}@unity.test`,
        role: "Lead Manager",
        status: "Active",
        isAuthorizedSignatory: false,
      },
    ]);

    const hashToken = (raw: string) => crypto.createHash("sha256").update(raw).digest("hex");
    await db.insert(adminSessions).values([
      {
        userId: sigAdminId,
        tokenHash: hashToken(sigToken),
        expiresAt: future,
      },
      {
        userId: nonSigSuperId,
        tokenHash: hashToken(nonSigToken),
        expiresAt: future,
      },
      {
        userId: viewerId,
        tokenHash: hashToken(viewerToken),
        expiresAt: future,
      },
      { userId: leadMgrId, tokenHash: hashToken(lmToken), expiresAt: future },
    ]);

    await db.insert(contractTemplates).values({
      id: tplId,
      name: "M8 Approved MSA Template",
      category: "Client Services Agreement",
      description: "Test template",
      version: 1,
      bodyText:
        "AGREEMENT\nClient: {{company_name}} ({{client_name}})\nProject: {{project_title}}\nFee: {{contract_amount}}\nTerms: {{payment_terms}}\nStart: {{start_date}}",
      placeholdersJson: [
        "company_name",
        "client_name",
        "project_title",
        "contract_amount",
        "payment_terms",
        "start_date",
      ],
      approvalStatus: "Approved",
      createdBy: sigAdminId,
      updatedBy: sigAdminId,
    });

    await db.insert(clients).values({
      id: clientId,
      companyName: "Northstar Financial",
      contactName: "Elena Vance",
      email: `elena-${uid}@northstar.example.com`,
      phone: "+1-703-555-0199",
      industry: "Banking",
    });

    await db.insert(proposals).values([
      {
        id: accPropId,
        referenceCode: `UDG-PROP-2026-ACC-${uid}`,
        title: "PostgreSQL HA & DR Architecture",
        clientId,
        status: "Accepted",
        currency: "USD",
        subtotalCents: 4_500_000,
        totalCents: 4_500_000,
        paymentSchedule: "40% deposit, 60% milestone completion",
        scopeSummary: "Multi-region HA cluster setup",
        ownerUserId: sigAdminId,
      },
      {
        id: draftPropId,
        referenceCode: `UDG-PROP-2026-DFT-${uid}`,
        title: "Unaccepted Draft Quotation",
        clientId,
        status: "Draft",
        currency: "USD",
        subtotalCents: 1_000_000,
        totalCents: 1_000_000,
        ownerUserId: sigAdminId,
      },
    ]);

    // Hiring fixture for hiring.ts:165-250 invariant test
    await db.insert(jobPostings).values({
      id: jobId,
      title: "Staff Database Engineer",
      status: "Published",
    });
    await db.insert(jobApplications).values({
      id: appId,
      jobId,
      jobTitle: "Staff Database Engineer",
      candidateName: "Jordan Candidate",
      candidateEmail: `cand-${uid}@example.org`,
      resumeUrl: "/api/resumes/cand.pdf",
      status: "New",
    });
    await db
      .update(jobApplications)
      .set({ status: "Accepted" })
      .where(eq(jobApplications.id, appId));
  });

  afterAll(async () => {
    const db = getDb();
    try {
      await db.delete(hiringMail).where(eq(hiringMail.application, appId));
      await db.delete(hiringEvents).where(eq(hiringEvents.application, appId));
      await db.delete(hiringCases).where(eq(hiringCases.application, appId));
      await db.delete(jobApplications).where(eq(jobApplications.id, appId));
      await db.delete(candidates).where(eq(candidates.email, `cand-${uid}@example.org`));
      await db.delete(jobPostings).where(eq(jobPostings.id, jobId));

      for (const cid of createdContractIds) {
        await db.delete(contracts).where(eq(contracts.id, cid));
      }
      await db.delete(proposals).where(eq(proposals.id, accPropId));
      await db.delete(proposals).where(eq(proposals.id, draftPropId));
      await db.delete(clients).where(eq(clients.id, clientId));
      await db.delete(contractTemplates).where(eq(contractTemplates.id, tplId));
      await db.delete(adminSessions).where(eq(adminSessions.userId, sigAdminId));
      await db.delete(adminSessions).where(eq(adminSessions.userId, nonSigSuperId));
      await db.delete(adminSessions).where(eq(adminSessions.userId, viewerId));
      await db.delete(adminSessions).where(eq(adminSessions.userId, leadMgrId));
      await db.delete(adminUsers).where(eq(adminUsers.id, sigAdminId));
      await db.delete(adminUsers).where(eq(adminUsers.id, nonSigSuperId));
      await db.delete(adminUsers).where(eq(adminUsers.id, viewerId));
      await db.delete(adminUsers).where(eq(adminUsers.id, leadMgrId));
    } finally {
      await closeDbPool();
      if (origContractsDir === undefined) delete process.env["CONTRACTS_DIR"];
      else process.env["CONTRACTS_DIR"] = origContractsDir;
      rmSync(contractsTmpDir, { recursive: true, force: true });
    }
  });

  it("supports manual prefill from Accepted proposals only and CRM clients without auto-creating contracts", async () => {
    // Reject unaccepted Draft proposal in repository & server function
    await expect(getProposalPrefillData(draftPropId)).rejects.toThrow(/Only Accepted proposals/i);

    mockCookieHeaderRef.current = `unity_admin_session=${sigToken}`;
    await expect(getProposalPrefillFn({ data: { proposalId: draftPropId } })).rejects.toThrow(
      /Only Accepted proposals/i,
    );

    await expect(
      createContractDraftFn({
        data: {
          templateId: tplId,
          proposalId: draftPropId,
          title: "Should Reject",
          category: "Client Services Agreement",
          recipientName: "Elena Vance",
          recipientEmail: `elena-${uid}@northstar.example.com`,
          recipientOrg: "Northstar Financial",
          placeholders: {},
        },
      }),
    ).rejects.toThrow(/Only Accepted proposals/i);

    // Accepted proposal appears in prefill list and returns prefill data
    const acceptedList = await listAcceptedProposalsForPrefill();
    expect(acceptedList.some((p) => p.id === accPropId)).toBe(true);
    expect(acceptedList.some((p) => p.id === draftPropId)).toBe(false);

    const prefillRes = await getProposalPrefillFn({ data: { proposalId: accPropId } });
    expect(prefillRes.prefill.contractAmountUsd).toBe(45000);
    expect(prefillRes.prefill.recipientOrg).toBe("Northstar Financial");

    // Manual Draft creation from Accepted proposal
    const created = await createContractDraftFn({
      data: {
        templateId: tplId,
        proposalId: accPropId,
        title: prefillRes.prefill.title,
        category: "Client Services Agreement",
        contractAmountUsd: prefillRes.prefill.contractAmountUsd,
        paymentTerms: prefillRes.prefill.paymentTerms,
        startDate: "2026-12-30",
        recipientName: prefillRes.prefill.recipientName,
        recipientEmail: prefillRes.prefill.recipientEmail,
        recipientOrg: prefillRes.prefill.recipientOrg,
        placeholders: {
          company_name: prefillRes.prefill.recipientOrg,
          client_name: prefillRes.prefill.recipientName,
          project_title: prefillRes.prefill.projectTitle,
          contract_amount: "$45000",
          payment_terms: prefillRes.prefill.paymentTerms,
          start_date: "2026-12-30",
        },
      },
    });
    createdContractIds.push(created.id);

    const detail = await getContractDetail(created.id);
    expect(detail?.contract.status).toBe("Draft");
    expect(detail?.contract.clientId).toBe(clientId);
    expect(detail?.contract.approvedBy).toBeNull();
    expect(detail?.audits[0]?.details).toContain(`UDG-PROP-2026-ACC-${uid}`);
  });

  it("supports v2+ amendment drafts preserving locked v1 and hiring.ts Documenso invariants", async () => {
    const db = getDb();
    const pool = getPgPool();

    // Prepare hiring case through Draft agreement -> Approve -> Documenso Prepare/Invite/Verify
    const hiringActor = {
      userId: sigAdminId,
      email: `sig-${uid}@unity.test`,
      role: "Super Admin",
      isAuthorizedSignatory: true,
    };

    const samplePdf = await PDFDocument.create();
    samplePdf.addPage();
    samplePdf.setTitle("Mock Signed Hiring Agreement");
    const signedPdfBytes = new Uint8Array(await samplePdf.save());

    let originalBlob: Blob = new Blob();
    let envelopeExternalId = "";
    let distributed = false;

    const documenso = new Documenso(
      "https://mock-documenso.invalid",
      "mock-token",
      async (url, opt) => {
        const u = String(url);
        if (u.endsWith("/distribute")) distributed = true;
        if (opt?.body instanceof FormData) {
          originalBlob = opt.body.get("files") as Blob;
          envelopeExternalId = JSON.parse(String(opt.body.get("payload"))).externalId;
        }
        if (u.includes("/download")) {
          return u.endsWith("original")
            ? new Response(originalBlob)
            : new Response(signedPdfBytes, { status: 200 });
        }
        return Response.json({
          id: "env-m8-1",
          externalId: envelopeExternalId,
          status: distributed ? "COMPLETED" : "DRAFT",
          envelopeItems: [{ id: "item-1" }],
          recipients: [`cand-${uid}@example.org`, `sig-${uid}@unity.test`].map((email) => ({
            email,
            role: "SIGNER",
            signingStatus: "SIGNED",
            signedAt: new Date().toISOString(),
          })),
        });
      },
      contractsTmpDir,
    );

    // Run Draft agreement via hiring.ts operate()
    const client = await pool.connect();
    let hiringContractId = "";
    try {
      await client.query("BEGIN");
      await operate(
        client as unknown as PoolClient,
        hiringActor,
        {
          id: appId,
          revision: 0,
          action: "Draft agreement",
          fields: {
            "Template ID": tplId,
            "Values JSON": JSON.stringify({
              company_name: "Unity",
              client_name: "Jordan Candidate",
              project_title: "Staff DB Engineer",
              contract_amount: "$150000",
              payment_terms: "Monthly",
              start_date: "2027-01-15",
            }),
            "Company signature": "Yes",
          },
        },
        documenso,
      );
      await client.query("COMMIT");

      const hcRow = (
        await client.query<{ contract: string }>(
          "select contract from hiring_cases where application=$1",
          [appId],
        )
      ).rows[0]!;
      hiringContractId = hcRow.contract;
      createdContractIds.push(hiringContractId);

      // Dual-gate check on transitionContractFn: non-signatory Super Admin MUST fail!
      mockCookieHeaderRef.current = `unity_admin_session=${nonSigToken}`;
      await transitionContractFn({
        data: { contractId: hiringContractId, toStatus: "Pending Approval" },
      });
      await expect(
        transitionContractFn({
          data: { contractId: hiringContractId, toStatus: "Approved" },
        }),
      ).rejects.toThrow(/is_authorized_signatory/i);

      // Authorized signatory approves v1
      mockCookieHeaderRef.current = `unity_admin_session=${sigToken}`;
      await transitionContractFn({
        data: { contractId: hiringContractId, toStatus: "Approved" },
      });

      // Direct manual Signed transition must remain blocked
      await expect(
        transitionContractFn({
          data: { contractId: hiringContractId, toStatus: "Signed" },
        }),
      ).rejects.toThrow(/Direct manual signing is disabled/i);

      // Run Prepare signing -> Invite -> Verify via hiring.ts:165-250
      for (const [rev, action] of [
        [1, "Prepare signing"],
        [2, "Invite"],
        [3, "Verify"],
      ] as const) {
        await client.query("BEGIN");
        await operate(
          client as unknown as PoolClient,
          hiringActor,
          { id: appId, revision: rev, action, fields: {} },
          documenso,
        );
        await client.query("COMMIT");
      }
    } finally {
      client.release();
    }

    const v1Detail = await getContractDetail(hiringContractId);
    expect(v1Detail?.contract.status).toBe("Signed");
    expect(v1Detail?.contract.currentVersion).toBe(1);
    expect(v1Detail?.versions[0]?.isLocked).toBe(true);
    expect(v1Detail?.versions[0]?.status).toBe("Signed");
    expect(v1Detail?.signingRequests?.length).toBeGreaterThanOrEqual(2);
    // Verify signing_requests.expires_at = 'infinity' invariant
    const srRows = (
      await pool.query<{ is_inf: boolean }>(
        "select expires_at = 'infinity'::timestamptz as is_inf from signing_requests where contract_id=$1",
        [hiringContractId],
      )
    ).rows;
    expect(srRows.length).toBeGreaterThanOrEqual(2);
    expect(srRows.every((r) => r.is_inf)).toBe(true);

    // Verify private /api/contracts/:id/preview?artifact=signed streams and verifies SHA-256 of archived signed PDF
    const signedArtifactRes = await serverApp.fetch(
      new Request(
        `https://unity.test/api/contracts/${hiringContractId}/preview?artifact=signed&download=1`,
        {
          headers: { cookie: `unity_admin_session=${sigToken}` },
        },
      ),
      {},
      {},
    );
    expect(signedArtifactRes.status).toBe(200);
    expect(signedArtifactRes.headers.get("content-type")).toBe("application/pdf");
    expect(signedArtifactRes.headers.get("cache-control")).toBe("private, no-store");
    expect(signedArtifactRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(signedArtifactRes.headers.get("content-disposition")).toContain(
      `attachment; filename="${hiringContractId}-signed.pdf"`,
    );
    const signedArtifactBuf = Buffer.from(await signedArtifactRes.arrayBuffer());
    expect(signedArtifactBuf.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    expect(computeDocumentSha256(signedArtifactBuf)).toBe(v1Detail!.contract.signedPdfStorageKey);

    const v1Hash = v1Detail!.versions[0]!.sha256Hash;
    const v1Text = v1Detail!.versions[0]!.renderedText;

    // Attempting to edit locked v1 in-place must fail
    await expect(
      updateContractDraftVersion({
        contractId: hiringContractId,
        renderedTextOverride: "Tampered text",
        actorUserId: sigAdminId,
      }),
    ).rejects.toThrow(/Only Draft contracts/i);

    // Create v2 amendment draft
    mockCookieHeaderRef.current = `unity_admin_session=${sigToken}`;
    const amend = await createContractAmendmentFn({
      data: {
        contractId: hiringContractId,
        contractAmountUsd: 165000,
        amendmentNotes: "Annual compensation adjustment",
        renderedTextOverride: `${v1Text}\n\nAMENDMENT 1: Updated compensation to $165,000.`,
      },
    });
    expect(amend.versionNumber).toBe(2);

    const afterAmend = await getContractDetail(hiringContractId);
    expect(afterAmend?.contract.currentVersion).toBe(2);
    expect(afterAmend?.contract.status).toBe("Draft");
    expect(afterAmend?.contract.approvedBy).toBeNull();
    expect(afterAmend?.versions).toHaveLength(2);

    // Locked v1 MUST be completely untouched!
    const lockedV1 = afterAmend!.versions.find((v) => v.versionNumber === 1)!;
    const draftV2 = afterAmend!.versions.find((v) => v.versionNumber === 2)!;
    expect(lockedV1.isLocked).toBe(true);
    expect(lockedV1.status).toBe("Signed");
    expect(lockedV1.sha256Hash).toBe(v1Hash);
    expect(lockedV1.renderedText).toBe(v1Text);

    expect(draftV2.isLocked).toBe(false);
    expect(draftV2.status).toBe("Draft");
    expect(draftV2.sha256Hash).not.toBe(v1Hash);

    // Edit v2 in-place while Draft
    const updatedV2 = await updateContractDraftVersion({
      contractId: hiringContractId,
      renderedTextOverride: `${v1Text}\n\nAMENDMENT 1 (REV): Updated compensation to $170,000.`,
      actorUserId: sigAdminId,
    });
    expect(updatedV2.versionNumber).toBe(2);

    // Transition v2 through Pending Approval -> Approved -> Sent and verify v1 STILL untouched
    await transitionContractStatus({
      contractId: hiringContractId,
      toStatus: "Pending Approval",
      actorUserId: sigAdminId,
      actorRole: "Super Admin",
    });
    await transitionContractStatus({
      contractId: hiringContractId,
      toStatus: "Approved",
      actorUserId: sigAdminId,
      actorRole: "Super Admin",
    });

    // Verify hiring.ts join invariant: v.version_number = c.current_version & c.status = 'Approved' & c.approved_by
    const joined = (
      await pool.query<{ version_number: number; status: string; approved_by: string }>(
        "select c.status, c.approved_by, v.version_number from contracts c join contract_versions v on v.contract_id=c.id and v.version_number=c.current_version where c.id=$1",
        [hiringContractId],
      )
    ).rows[0]!;
    expect(joined.status).toBe("Approved");
    expect(joined.approved_by).toBe(sigAdminId);
    expect(joined.version_number).toBe(2);

    await transitionContractStatus({
      contractId: hiringContractId,
      toStatus: "Sent",
      actorUserId: sigAdminId,
      actorRole: "Super Admin",
    });

    const finalDetail = await getContractDetail(hiringContractId);
    const finalV1 = finalDetail!.versions.find((v) => v.versionNumber === 1)!;
    const finalV2 = finalDetail!.versions.find((v) => v.versionNumber === 2)!;
    expect(finalV1.status).toBe("Signed");
    expect(finalV1.isLocked).toBe(true);
    expect(finalV2.status).toBe("Sent");
    expect(finalV2.isLocked).toBe(true);

    // Evidence inspection verifies SHA-256 across all versions
    const ev = await inspectContractEvidenceFn({ data: { contractId: hiringContractId } });
    expect(ev.evidence.versionsIntegrity.every((vi) => vi.integrityValid)).toBe(true);
  });

  it("manages multi-party lists on Draft contracts and enforces private /api/contracts/:id/preview auth & headers", async () => {
    mockCookieHeaderRef.current = `unity_admin_session=${sigToken}`;
    const draft = await createContractDraft({
      templateId: tplId,
      clientId,
      title: "Multi-Party Preview Contract",
      category: "Client Services Agreement",
      contractAmountUsd: 18000,
      paymentTerms: "Net 30",
      startDate: "2027-02-01",
      recipientName: "Elena Vance",
      recipientEmail: `elena-${uid}@northstar.example.com`,
      recipientOrg: "Northstar Financial",
      placeholders: {
        company_name: "Northstar Financial",
        client_name: "Elena Vance",
        project_title: "Multi-Party Preview Contract",
        contract_amount: "$18000",
        payment_terms: "Net 30",
        start_date: "2027-02-01",
      },
      actorUserId: sigAdminId,
    });
    createdContractIds.push(draft.id);

    const savedParties = await saveContractPartiesFn({
      data: {
        contractId: draft.id,
        parties: [
          {
            role: "Client",
            fullName: "Elena Vance",
            email: `elena-${uid}@northstar.example.com`,
            organization: "Northstar Financial",
            signingOrder: 1,
            verificationMethod: "email_otp",
          },
          {
            role: "Company",
            fullName: "Natie",
            email: `sig-${uid}@unity.test`,
            organization: "Unity Database Group",
            signingOrder: 2,
            verificationMethod: "email",
          },
        ],
      },
    });
    expect(savedParties.parties).toHaveLength(2);

    // Create v2 so preview can target both ?version=1 and ?version=2
    await createContractAmendmentVersion({
      contractId: draft.id,
      renderedTextOverride: "AMENDED v2 BODY TEXT",
      actorUserId: sigAdminId,
    });

    // 1. Unauthenticated -> 401
    const resUnauth = await serverApp.fetch(
      new Request(`https://unity.test/api/contracts/${draft.id}/preview`),
      {},
      {},
    );
    expect(resUnauth.status).toBe(401);
    expect(resUnauth.headers.get("cache-control")).toBe("private, no-store");
    expect(resUnauth.headers.get("x-content-type-options")).toBe("nosniff");

    // 2. Viewer & Lead Manager -> 403
    for (const tok of [viewerToken, lmToken]) {
      const r = await serverApp.fetch(
        new Request(`https://unity.test/api/contracts/${draft.id}/preview`, {
          headers: { cookie: `unity_admin_session=${tok}` },
        }),
        {},
        {},
      );
      expect(r.status).toBe(403);
      expect(r.headers.get("cache-control")).toBe("private, no-store");
      expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    }

    // 3. Traversal / invalid ID -> 400
    const resBad = await handleContractPreviewRequest(
      new Request("https://unity.test/api/contracts/../preview", {
        headers: { cookie: `unity_admin_session=${sigToken}` },
      }),
      "../secret",
    );
    expect(resBad.status).toBe(400);

    // 4. Authorized PDF preview (v2 default + historical v1)
    const resPdf = await serverApp.fetch(
      new Request(`https://unity.test/api/contracts/${draft.id}/preview?download=1`, {
        headers: { cookie: `unity_admin_session=${sigToken}` },
      }),
      {},
      {},
    );
    expect(resPdf.status).toBe(200);
    expect(resPdf.headers.get("content-type")).toBe("application/pdf");
    expect(resPdf.headers.get("cache-control")).toBe("private, no-store");
    expect(resPdf.headers.get("x-content-type-options")).toBe("nosniff");
    expect(resPdf.headers.get("content-disposition")).toContain(
      `attachment; filename="${draft.id}-v2-preview.pdf"`,
    );
    const pdfBuf = Buffer.from(await resPdf.arrayBuffer());
    expect(pdfBuf.subarray(0, 5).toString("utf8")).toBe("%PDF-");

    // 5. Authorized HTML preview of v1
    const resHtml = await serverApp.fetch(
      new Request(`https://unity.test/api/contracts/${draft.id}/preview?version=1&format=html`, {
        headers: { cookie: `unity_admin_session=${sigToken}` },
      }),
      {},
      {},
    );
    expect(resHtml.status).toBe(200);
    expect(resHtml.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(resHtml.headers.get("cache-control")).toBe("private, no-store");
    expect(resHtml.headers.get("x-content-type-options")).toBe("nosniff");
    const htmlBody = await resHtml.text();
    expect(htmlBody).toContain("DRAFT / PRE-EXECUTION PREVIEW");
    expect(htmlBody).toContain("Northstar Financial");
  });

  it("rejects unsigned/invalid HMAC webhooks and processes verified webhook evidence idempotently", async () => {
    const c = await createContractDraft({
      templateId: tplId,
      title: "Webhook Verification Contract",
      category: "Client Services Agreement",
      recipientName: "Alex Webhook",
      recipientEmail: `alex-${uid}@example.com`,
      recipientOrg: "Webhook Corp",
      placeholders: {
        company_name: "Webhook Corp",
        client_name: "Alex Webhook",
        project_title: "Webhook Verification Contract",
        contract_amount: "$5000",
        payment_terms: "Net 15",
        start_date: "2027-03-01",
      },
      actorUserId: sigAdminId,
    });
    createdContractIds.push(c.id);

    const secret = "test-webhook-hmac-secret-32chars!!";
    const payload = JSON.stringify({
      eventId: `evt-m8-${uid}`,
      contractId: c.id,
      eventType: "completed",
      signerEmail: `alex-${uid}@example.com`,
    });
    const validSig = "sha256=" + crypto.createHmac("sha256", secret).update(payload).digest("hex");

    // Disabled by default -> rejected
    await expect(
      processVerifiedEsignWebhookEvent({ rawBody: payload, signatureHeader: validSig }),
    ).rejects.toThrow(/disabled pending provider approval/i);

    // Invalid HMAC -> rejected
    await expect(
      processVerifiedEsignWebhookEvent({
        rawBody: payload,
        signatureHeader: "sha256=" + "0".repeat(64),
        overrideConfig: { enabled: true, provider: "dropbox_sign", webhookSecret: secret },
      }),
    ).rejects.toThrow(/Invalid e-signature webhook HMAC/i);

    // Cannot mark Draft contract Signed even with valid HMAC
    await expect(
      processVerifiedEsignWebhookEvent({
        rawBody: payload,
        signatureHeader: validSig,
        overrideConfig: { enabled: true, provider: "dropbox_sign", webhookSecret: secret },
      }),
    ).rejects.toThrow(/Cannot mark contract Signed from Draft/i);

    // Advance contract legitimately to Pending Approval -> Approved -> Sent
    await transitionContractStatus({
      contractId: c.id,
      toStatus: "Pending Approval",
      actorUserId: sigAdminId,
      actorRole: "Super Admin",
    });
    await transitionContractStatus({
      contractId: c.id,
      toStatus: "Approved",
      actorUserId: sigAdminId,
      actorRole: "Super Admin",
    });
    await transitionContractStatus({
      contractId: c.id,
      toStatus: "Sent",
      actorUserId: sigAdminId,
      actorRole: "Super Admin",
    });

    const payload2 = JSON.stringify({
      eventId: `evt-m8-sent-${uid}`,
      contractId: c.id,
      eventType: "completed",
      signerEmail: `alex-${uid}@example.com`,
    });
    const validSig2 =
      "sha256=" + crypto.createHmac("sha256", secret).update(payload2).digest("hex");

    const processed = await processVerifiedEsignWebhookEvent({
      rawBody: payload2,
      signatureHeader: validSig2,
      overrideConfig: { enabled: true, provider: "dropbox_sign", webhookSecret: secret },
    });
    expect(processed).toEqual({ ok: true, duplicate: false, transitioned: true, status: "Signed" });

    // Replay of same eventId is deduplicated
    const replay = await processVerifiedEsignWebhookEvent({
      rawBody: payload2,
      signatureHeader: validSig2,
      overrideConfig: { enabled: true, provider: "dropbox_sign", webhookSecret: secret },
    });
    expect(replay).toEqual({ ok: true, duplicate: true, transitioned: false });

    const detail = await getContractDetail(c.id);
    expect(detail?.contract.status).toBe("Signed");
    expect(detail?.parties[0]?.status).toBe("Signed");
    expect(
      detail?.events.some((e) => e.providerEventId === `evt-m8-sent-${uid}` && e.verified),
    ).toBe(true);

    const ev = await inspectContractEvidence(c.id);
    expect(ev?.versionsIntegrity[0]?.integrityValid).toBe(true);
  });
});

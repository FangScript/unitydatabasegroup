import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  clients,
  contractApprovals,
  contractAuditLogs,
  contractParties,
  contracts,
  contractTemplates,
  contractVersions,
  crmContacts,
  crmOrganizations,
  proposals,
  signatureEvents,
  signingRequests,
} from "../schema";
import {
  canTransitionContract,
  extractPlaceholders,
  isAmendmentEligibleStatus,
  isImmutableContractStatus,
  renderContractTemplate,
  sanitizeContractPlainText,
  STARTER_CONTRACT_TEMPLATES,
  type ContractCategory,
  type ContractPartyInput,
  type ContractStatus,
} from "@/lib/contracts";
import { getContractsDir, getEsignConfig } from "@/lib/env.server";
import {
  computeDocumentSha256,
  verifyDocumentSha256,
  verifyEsignWebhookSignature,
} from "@/server/esign/adapter";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeAndValidateParties(parties: ContractPartyInput[]): Array<{
  role: string;
  fullName: string;
  email: string;
  organization: string;
  signingOrder: number;
  verificationMethod: string;
}> {
  if (!Array.isArray(parties) || parties.length === 0) {
    throw new Error("At least one contract party is required.");
  }
  if (parties.length > 6) {
    throw new Error("A maximum of 6 contract signing parties is supported.");
  }
  const seenEmails = new Set<string>();
  return parties
    .map((p, idx) => {
      const fullName = p.fullName?.trim() || "";
      const email = p.email?.trim().toLowerCase() || "";
      if (!fullName) {
        throw new Error(`Party #${idx + 1} full name is required.`);
      }
      if (!EMAIL_REGEX.test(email)) {
        throw new Error(`Party #${idx + 1} must have a valid email address.`);
      }
      if (seenEmails.has(email)) {
        throw new Error(`Duplicate party email address: ${email}`);
      }
      seenEmails.add(email);
      const order =
        typeof p.signingOrder === "number" &&
        Number.isInteger(p.signingOrder) &&
        p.signingOrder >= 1
          ? p.signingOrder
          : idx + 1;
      return {
        role: p.role?.trim() || "Client",
        fullName,
        email,
        organization: p.organization?.trim() || "",
        signingOrder: order,
        verificationMethod: p.verificationMethod?.trim() || "email_otp",
      };
    })
    .sort((a, b) => a.signingOrder - b.signingOrder);
}

/** Seed editable DRAFT starter templates if the table is completely empty (idempotent). */
export async function ensureStarterContractTemplates(db: UnityDb = getDb()): Promise<void> {
  const existing = await db.select({ id: contractTemplates.id }).from(contractTemplates).limit(1);
  if (existing.length > 0) return;

  for (const tpl of STARTER_CONTRACT_TEMPLATES) {
    await db
      .insert(contractTemplates)
      .values({
        id: tpl.id,
        name: tpl.name,
        category: tpl.category,
        description: tpl.description,
        version: 1,
        bodyText: tpl.bodyText,
        placeholdersJson: extractPlaceholders(tpl.bodyText),
        approvalStatus: "Draft",
        createdBy: "system",
        updatedBy: "system",
      })
      .onConflictDoNothing();
  }
}

export async function listContractTemplates(db: UnityDb = getDb()) {
  await ensureStarterContractTemplates(db);
  return db
    .select()
    .from(contractTemplates)
    .orderBy(asc(contractTemplates.category), desc(contractTemplates.updatedAt));
}

export async function upsertContractTemplate(
  input: {
    id?: string;
    name: string;
    category: ContractCategory;
    description: string;
    bodyText: string;
    actorUserId: string;
    approvalStatus?: "Draft" | "Approved" | "Archived";
  },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  const id = input.id?.trim() || `tpl-${Date.now()}-${randomUUID().slice(0, 6)}`;
  const placeholders = extractPlaceholders(input.bodyText);

  const [existing] = await db
    .select()
    .from(contractTemplates)
    .where(eq(contractTemplates.id, id))
    .limit(1);

  const nextVersion = existing ? existing.version + 1 : 1;
  await db
    .insert(contractTemplates)
    .values({
      id,
      name: input.name.trim(),
      category: input.category,
      description: input.description.trim(),
      version: nextVersion,
      bodyText: input.bodyText,
      placeholdersJson: placeholders,
      approvalStatus: input.approvalStatus ?? "Draft",
      createdBy: existing?.createdBy || input.actorUserId,
      updatedBy: input.actorUserId,
      ...(input.approvalStatus === "Approved"
        ? { lastApprovedBy: input.actorUserId, lastApprovedAt: now }
        : {}),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: contractTemplates.id,
      set: {
        name: input.name.trim(),
        category: input.category,
        description: input.description.trim(),
        version: nextVersion,
        bodyText: input.bodyText,
        placeholdersJson: placeholders,
        ...(input.approvalStatus ? { approvalStatus: input.approvalStatus } : {}),
        ...(input.approvalStatus === "Approved"
          ? { lastApprovedBy: input.actorUserId, lastApprovedAt: now }
          : {}),
        updatedBy: input.actorUserId,
        updatedAt: now,
      },
    });

  return { id, version: nextVersion, placeholders };
}

export async function listClients(db: UnityDb = getDb()) {
  return db.select().from(clients).orderBy(desc(clients.updatedAt));
}

export async function upsertClient(
  input: {
    id?: string;
    companyName: string;
    contactName: string;
    email: string;
    country?: string;
    address?: string;
    linkedLeadId?: string | null;
    notes?: string;
  },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  const id = input.id?.trim() || `cli-${Date.now()}-${randomUUID().slice(0, 6)}`;
  await db
    .insert(clients)
    .values({
      id,
      companyName: input.companyName.trim(),
      contactName: input.contactName.trim(),
      email: input.email.trim().toLowerCase(),
      country: input.country?.trim() || "United States",
      address: input.address?.trim() || "",
      linkedLeadId: input.linkedLeadId ?? null,
      notes: input.notes?.trim() || "",
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: clients.id,
      set: {
        companyName: input.companyName.trim(),
        contactName: input.contactName.trim(),
        email: input.email.trim().toLowerCase(),
        country: input.country?.trim() || "United States",
        address: input.address?.trim() || "",
        linkedLeadId: input.linkedLeadId ?? null,
        notes: input.notes?.trim() || "",
        updatedAt: now,
      },
    });
  return { id };
}

/** Read-only list of Accepted proposals available for manual contract draft prefill. */
export async function listAcceptedProposalsForPrefill(db: UnityDb = getDb()) {
  const rows = await db
    .select({
      id: proposals.id,
      referenceCode: proposals.referenceCode,
      title: proposals.title,
      status: proposals.status,
      clientId: proposals.clientId,
      organizationId: proposals.organizationId,
      contactId: proposals.contactId,
      currency: proposals.currency,
      totalCents: proposals.totalCents,
      paymentSchedule: proposals.paymentSchedule,
      scopeSummary: proposals.scopeSummary,
      clientCompanyName: clients.companyName,
      clientContactName: clients.contactName,
      clientEmail: clients.email,
      clientLinkedLeadId: clients.linkedLeadId,
      orgLegalName: crmOrganizations.legalName,
      contactFullName: crmContacts.fullName,
      contactEmail: crmContacts.email,
    })
    .from(proposals)
    .leftJoin(clients, eq(proposals.clientId, clients.id))
    .leftJoin(crmOrganizations, eq(proposals.organizationId, crmOrganizations.id))
    .leftJoin(crmContacts, eq(proposals.contactId, crmContacts.id))
    .where(eq(proposals.status, "Accepted"))
    .orderBy(desc(proposals.updatedAt));

  return rows.map((r) => ({
    id: r.id,
    referenceCode: r.referenceCode,
    title: r.title,
    status: r.status,
    clientId: r.clientId,
    linkedLeadId: r.clientLinkedLeadId ?? null,
    currency: r.currency,
    totalCents: r.totalCents,
    contractAmountUsd: Math.round(r.totalCents / 100),
    paymentTerms: r.paymentSchedule || "",
    scopeSummary: r.scopeSummary || "",
    recipientName: r.contactFullName || r.clientContactName || "",
    recipientEmail: r.contactEmail || r.clientEmail || "",
    recipientOrg: r.orgLegalName || r.clientCompanyName || "",
  }));
}

/**
 * Strictly non-automatic manual prefill lookup for a single Accepted proposal.
 * Rejects any proposal that is not in "Accepted" status.
 */
export async function getProposalPrefillData(proposalId: string, db: UnityDb = getDb()) {
  const [row] = await db
    .select({
      id: proposals.id,
      referenceCode: proposals.referenceCode,
      title: proposals.title,
      status: proposals.status,
      clientId: proposals.clientId,
      organizationId: proposals.organizationId,
      contactId: proposals.contactId,
      currency: proposals.currency,
      totalCents: proposals.totalCents,
      paymentSchedule: proposals.paymentSchedule,
      scopeSummary: proposals.scopeSummary,
      clientCompanyName: clients.companyName,
      clientContactName: clients.contactName,
      clientEmail: clients.email,
      clientLinkedLeadId: clients.linkedLeadId,
      orgLegalName: crmOrganizations.legalName,
      contactFullName: crmContacts.fullName,
      contactEmail: crmContacts.email,
    })
    .from(proposals)
    .leftJoin(clients, eq(proposals.clientId, clients.id))
    .leftJoin(crmOrganizations, eq(proposals.organizationId, crmOrganizations.id))
    .leftJoin(crmContacts, eq(proposals.contactId, crmContacts.id))
    .where(eq(proposals.id, proposalId))
    .limit(1);

  if (!row) {
    throw new Error("Proposal not found.");
  }
  if (row.status !== "Accepted") {
    throw new Error(
      `Only Accepted proposals can be used to prefill a contract draft (current status: ${row.status}).`,
    );
  }

  return {
    proposalId: row.id,
    referenceCode: row.referenceCode,
    title: `${row.title} (${row.referenceCode})`,
    projectTitle: row.title,
    clientId: row.clientId,
    linkedLeadId: row.clientLinkedLeadId ?? null,
    currency: row.currency,
    totalCents: row.totalCents,
    contractAmountUsd: Math.round(row.totalCents / 100),
    paymentTerms: row.paymentSchedule || "50% deposit, 50% on acceptance",
    scopeSummary: row.scopeSummary || "",
    recipientName: row.contactFullName || row.clientContactName || "",
    recipientEmail: row.contactEmail || row.clientEmail || "",
    recipientOrg: row.orgLegalName || row.clientCompanyName || "",
  };
}

export async function listContracts(db: UnityDb = getDb()) {
  return db.select().from(contracts).orderBy(desc(contracts.updatedAt));
}

export async function getContractDetail(contractId: string, db: UnityDb = getDb()) {
  const [contract] = await db.select().from(contracts).where(eq(contracts.id, contractId)).limit(1);
  if (!contract || !contract.id) return null;

  const [versions, parties, approvals, events, audits, requests] = await Promise.all([
    db
      .select()
      .from(contractVersions)
      .where(eq(contractVersions.contractId, contractId))
      .orderBy(desc(contractVersions.versionNumber)),
    db
      .select()
      .from(contractParties)
      .where(eq(contractParties.contractId, contractId))
      .orderBy(asc(contractParties.signingOrder)),
    db
      .select()
      .from(contractApprovals)
      .where(eq(contractApprovals.contractId, contractId))
      .orderBy(desc(contractApprovals.createdAt)),
    db
      .select()
      .from(signatureEvents)
      .where(eq(signatureEvents.contractId, contractId))
      .orderBy(desc(signatureEvents.createdAt)),
    db
      .select()
      .from(contractAuditLogs)
      .where(eq(contractAuditLogs.contractId, contractId))
      .orderBy(desc(contractAuditLogs.createdAt)),
    db
      .select({
        id: signingRequests.id,
        contractId: signingRequests.contractId,
        partyId: signingRequests.partyId,
        provider: signingRequests.provider,
        providerTransactionId: signingRequests.providerTransactionId,
        verificationMethod: signingRequests.verificationMethod,
        status: signingRequests.status,
        expiresAt: signingRequests.expiresAt,
        consumedAt: signingRequests.consumedAt,
        createdAt: signingRequests.createdAt,
      })
      .from(signingRequests)
      .where(eq(signingRequests.contractId, contractId))
      .orderBy(desc(signingRequests.createdAt)),
  ]);

  return {
    contract,
    versions,
    parties,
    approvals,
    events,
    audits,
    signingRequests: requests,
  };
}

export async function createContractDraft(
  input: {
    templateId: string;
    proposalId?: string | null;
    clientId?: string | null;
    linkedLeadId?: string | null;
    title: string;
    category: ContractCategory;
    contractAmountUsd?: number | null;
    paymentTerms?: string;
    startDate?: string;
    placeholders: Record<string, string>;
    recipientName: string;
    recipientEmail: string;
    recipientOrg: string;
    parties?: ContractPartyInput[];
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const [tpl] = await db
    .select()
    .from(contractTemplates)
    .where(eq(contractTemplates.id, input.templateId))
    .limit(1);
  if (!tpl) throw new Error("Selected contract template was not found.");

  let resolvedClientId = input.clientId ?? null;
  let resolvedLeadId = input.linkedLeadId ?? null;
  let sourceProposalRef: string | null = null;
  const sourceProposalId = input.proposalId?.trim() || null;

  if (sourceProposalId) {
    const prefill = await getProposalPrefillData(sourceProposalId, db);
    sourceProposalRef = prefill.referenceCode;
    if (!resolvedClientId && prefill.clientId) resolvedClientId = prefill.clientId;
    if (!resolvedLeadId && prefill.linkedLeadId) resolvedLeadId = prefill.linkedLeadId;
  } else if (resolvedClientId && !resolvedLeadId) {
    const [cli] = await db
      .select({ linkedLeadId: clients.linkedLeadId })
      .from(clients)
      .where(eq(clients.id, resolvedClientId))
      .limit(1);
    if (!cli) throw new Error("Selected CRM client was not found.");
    resolvedLeadId = cli.linkedLeadId ?? null;
  }

  const normalizedParties = normalizeAndValidateParties(
    input.parties && input.parties.length > 0
      ? input.parties
      : [
          {
            role: input.category === "Project-Based Contractor Agreement" ? "Contractor" : "Client",
            fullName: input.recipientName,
            email: input.recipientEmail,
            organization: input.recipientOrg,
            signingOrder: 1,
            verificationMethod: "email_otp",
          },
        ],
  );

  const placeholderValues: Record<string, string> = {
    ...input.placeholders,
    ...(sourceProposalId ? { source_proposal_id: sourceProposalId } : {}),
    ...(sourceProposalRef ? { source_proposal_ref: sourceProposalRef } : {}),
  };

  const { rendered } = renderContractTemplate(tpl.bodyText, placeholderValues);
  const sha256Hash = computeDocumentSha256(rendered);
  const id = `ctr-${Date.now()}-${randomUUID().slice(0, 8)}`;
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.insert(contracts).values({
      id,
      templateId: tpl.id,
      clientId: resolvedClientId,
      linkedLeadId: resolvedLeadId,
      category: input.category,
      title: input.title.trim(),
      status: "Draft",
      currentVersion: 1,
      contractAmountUsd: input.contractAmountUsd ?? null,
      currency: "USD",
      paymentTerms: input.paymentTerms?.trim() || "",
      startDate: input.startDate?.trim() || "",
      provider: "none",
      createdBy: input.actorUserId,
      updatedAt: now,
    });

    await tx.insert(contractVersions).values({
      contractId: id,
      versionNumber: 1,
      renderedText: rendered,
      placeholderValuesJson: placeholderValues,
      sha256Hash,
      status: "Draft",
      isLocked: false,
      createdBy: input.actorUserId,
    });

    await tx.insert(contractParties).values(
      normalizedParties.map((p) => ({
        contractId: id,
        role: p.role,
        fullName: p.fullName,
        email: p.email,
        organization: p.organization,
        signingOrder: p.signingOrder,
        verificationMethod: p.verificationMethod,
        status: "Pending",
      })),
    );

    await tx.insert(contractAuditLogs).values({
      contractId: id,
      actorUserId: input.actorUserId,
      action: "contract.created",
      fromStatus: "",
      toStatus: "Draft",
      details: `Created v1 from template ${tpl.name}${
        sourceProposalRef ? ` (manual prefill from Accepted proposal ${sourceProposalRef})` : ""
      } (sha256: ${sha256Hash.slice(0, 12)}…)`,
    });
  });

  return { id, sha256Hash };
}

/** Edit the active unlocked Draft version in-place. Rejects locked or non-Draft versions. */
export async function updateContractDraftVersion(
  input: {
    contractId: string;
    title?: string;
    contractAmountUsd?: number | null;
    paymentTerms?: string;
    startDate?: string;
    placeholders?: Record<string, string>;
    renderedTextOverride?: string;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(contracts)
      .where(eq(contracts.id, input.contractId))
      .for("update")
      .limit(1);
    if (!existing) throw new Error("Contract not found.");
    if (existing.status !== "Draft") {
      throw new Error(
        `Only Draft contracts can be edited in place (current status: ${existing.status}). Create a new amendment version instead.`,
      );
    }
    if (existing.providerEnvelopeId) {
      throw new Error("Contract has an active provider envelope and cannot be edited in place.");
    }

    const [currentVer] = await tx
      .select()
      .from(contractVersions)
      .where(
        and(
          eq(contractVersions.contractId, input.contractId),
          eq(contractVersions.versionNumber, existing.currentVersion),
        ),
      )
      .for("update")
      .limit(1);

    if (!currentVer || currentVer.isLocked || currentVer.status !== "Draft") {
      throw new Error(
        "Current contract version is locked and immutable. Create a new amendment version (v2+) instead.",
      );
    }

    const mergedPlaceholders: Record<string, string> = {
      ...(currentVer.placeholderValuesJson ?? {}),
      ...(input.placeholders ?? {}),
    };

    let nextRendered = currentVer.renderedText;
    if (input.renderedTextOverride !== undefined && input.renderedTextOverride.trim()) {
      nextRendered = sanitizeContractPlainText(input.renderedTextOverride);
    } else if (existing.templateId) {
      const [tpl] = await tx
        .select()
        .from(contractTemplates)
        .where(eq(contractTemplates.id, existing.templateId))
        .limit(1);
      if (tpl) {
        nextRendered = renderContractTemplate(tpl.bodyText, mergedPlaceholders).rendered;
      }
    }

    const sha256Hash = computeDocumentSha256(nextRendered);

    const updatedVer = await tx
      .update(contractVersions)
      .set({
        renderedText: nextRendered,
        placeholderValuesJson: mergedPlaceholders,
        sha256Hash,
      })
      .where(
        and(
          eq(contractVersions.contractId, input.contractId),
          eq(contractVersions.versionNumber, existing.currentVersion),
          eq(contractVersions.isLocked, false),
        ),
      )
      .returning({ versionNumber: contractVersions.versionNumber });

    if (updatedVer.length === 0) {
      throw new Error("Failed to update locked contract version.");
    }

    await tx
      .update(contracts)
      .set({
        ...(input.title !== undefined && input.title.trim() ? { title: input.title.trim() } : {}),
        ...(input.contractAmountUsd !== undefined
          ? { contractAmountUsd: input.contractAmountUsd }
          : {}),
        ...(input.paymentTerms !== undefined ? { paymentTerms: input.paymentTerms.trim() } : {}),
        ...(input.startDate !== undefined ? { startDate: input.startDate.trim() } : {}),
        updatedAt: now,
      })
      .where(eq(contracts.id, input.contractId));

    await tx.insert(contractAuditLogs).values({
      contractId: input.contractId,
      actorUserId: input.actorUserId,
      action: "contract.draft_updated",
      fromStatus: "Draft",
      toStatus: "Draft",
      details: `Updated editable draft v${existing.currentVersion} (sha256: ${sha256Hash.slice(0, 12)}…)`,
    });

    return {
      contractId: input.contractId,
      versionNumber: existing.currentVersion,
      sha256Hash,
    };
  });
}

/**
 * Create a new editable v2+ amendment Draft version without mutating any prior
 * locked Sent/Signed contract_versions rows, while preserving hiring.ts
 * (v.version_number = c.current_version, c.status === "Approved" && c.approved_by)
 * invariants.
 */
export async function createContractAmendmentVersion(
  input: {
    contractId: string;
    title?: string;
    contractAmountUsd?: number | null;
    paymentTerms?: string;
    startDate?: string;
    placeholders?: Record<string, string>;
    renderedTextOverride?: string;
    amendmentNotes?: string;
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(contracts)
      .where(eq(contracts.id, input.contractId))
      .for("update")
      .limit(1);
    if (!existing) throw new Error("Contract not found.");

    const fromStatus = existing.status as ContractStatus;
    if (!isAmendmentEligibleStatus(fromStatus)) {
      throw new Error(`Cannot create an amendment for a ${fromStatus} contract.`);
    }

    const versions = await tx
      .select()
      .from(contractVersions)
      .where(eq(contractVersions.contractId, input.contractId))
      .orderBy(desc(contractVersions.versionNumber))
      .for("update");

    const latestVersion = versions[0];
    if (!latestVersion) {
      throw new Error("Contract has no existing version history.");
    }

    // Lock the previous version if not already locked, preserving Sent/Signed/immutable status.
    if (!latestVersion.isLocked) {
      const preservedStatus = isImmutableContractStatus(latestVersion.status as ContractStatus)
        ? latestVersion.status
        : fromStatus === "Draft"
          ? "Superseded"
          : fromStatus;
      await tx
        .update(contractVersions)
        .set({ isLocked: true, status: preservedStatus })
        .where(
          and(
            eq(contractVersions.contractId, input.contractId),
            eq(contractVersions.versionNumber, latestVersion.versionNumber),
          ),
        );
    }

    const nextVersionNumber = latestVersion.versionNumber + 1;
    const mergedPlaceholders: Record<string, string> = {
      ...(latestVersion.placeholderValuesJson ?? {}),
      ...(input.placeholders ?? {}),
    };

    let nextRendered = latestVersion.renderedText;
    if (input.renderedTextOverride !== undefined && input.renderedTextOverride.trim()) {
      nextRendered = sanitizeContractPlainText(input.renderedTextOverride);
    } else if (existing.templateId) {
      const [tpl] = await tx
        .select()
        .from(contractTemplates)
        .where(eq(contractTemplates.id, existing.templateId))
        .limit(1);
      if (tpl) {
        nextRendered = renderContractTemplate(tpl.bodyText, mergedPlaceholders).rendered;
      }
    }

    const sha256Hash = computeDocumentSha256(nextRendered);

    await tx.insert(contractVersions).values({
      contractId: input.contractId,
      versionNumber: nextVersionNumber,
      renderedText: nextRendered,
      placeholderValuesJson: mergedPlaceholders,
      sha256Hash,
      status: "Draft",
      isLocked: false,
      createdBy: input.actorUserId,
    });

    // Reset approval/signing state on contracts so v2+ requires fresh signatory approval.
    await tx
      .update(contracts)
      .set({
        status: "Draft",
        currentVersion: nextVersionNumber,
        ...(input.title !== undefined && input.title.trim() ? { title: input.title.trim() } : {}),
        ...(input.contractAmountUsd !== undefined
          ? { contractAmountUsd: input.contractAmountUsd }
          : {}),
        ...(input.paymentTerms !== undefined ? { paymentTerms: input.paymentTerms.trim() } : {}),
        ...(input.startDate !== undefined ? { startDate: input.startDate.trim() } : {}),
        approvedBy: null,
        approvedAt: null,
        sentAt: null,
        signedAt: null,
        provider: "none",
        providerEnvelopeId: "",
        signedPdfStorageKey: "",
        updatedAt: now,
      })
      .where(eq(contracts.id, input.contractId));

    // Reset party signing status to Pending for the new v2+ draft while preserving historical signature_events.
    await tx
      .update(contractParties)
      .set({
        status: "Pending",
        consentedAt: null,
        signedAt: null,
      })
      .where(eq(contractParties.contractId, input.contractId));

    const noteSuffix = input.amendmentNotes?.trim() ? `: ${input.amendmentNotes.trim()}` : "";
    await tx.insert(contractAuditLogs).values({
      contractId: input.contractId,
      actorUserId: input.actorUserId,
      action: "contract.amendment_created",
      fromStatus,
      toStatus: "Draft",
      details: `Created editable amendment v${nextVersionNumber} from locked v${latestVersion.versionNumber}${noteSuffix} (sha256: ${sha256Hash.slice(0, 12)}…)`,
    });

    return {
      contractId: input.contractId,
      versionNumber: nextVersionNumber,
      previousVersion: latestVersion.versionNumber,
      sha256Hash,
    };
  });
}

/** Update signing parties for an editable Draft contract without an active envelope. */
export async function saveContractParties(
  input: {
    contractId: string;
    parties: ContractPartyInput[];
    actorUserId: string;
  },
  db: UnityDb = getDb(),
) {
  const normalized = normalizeAndValidateParties(input.parties);
  const now = new Date();

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(contracts)
      .where(eq(contracts.id, input.contractId))
      .for("update")
      .limit(1);
    if (!existing) throw new Error("Contract not found.");
    if (existing.status !== "Draft") {
      throw new Error(
        `Parties can only be modified while the contract is in Draft status (current: ${existing.status}).`,
      );
    }
    if (existing.providerEnvelopeId) {
      throw new Error("Cannot modify parties after a provider envelope has been created.");
    }

    await tx.delete(contractParties).where(eq(contractParties.contractId, input.contractId));

    await tx.insert(contractParties).values(
      normalized.map((p) => ({
        contractId: input.contractId,
        role: p.role,
        fullName: p.fullName,
        email: p.email,
        organization: p.organization,
        signingOrder: p.signingOrder,
        verificationMethod: p.verificationMethod,
        status: "Pending",
      })),
    );

    await tx.update(contracts).set({ updatedAt: now }).where(eq(contracts.id, input.contractId));

    await tx.insert(contractAuditLogs).values({
      contractId: input.contractId,
      actorUserId: input.actorUserId,
      action: "contract.parties_updated",
      fromStatus: existing.status,
      toStatus: existing.status,
      details: `Updated ${normalized.length} signing part${normalized.length === 1 ? "y" : "ies"} (${normalized.map((p) => `${p.role}: ${p.email}`).join(", ")})`,
    });
  });

  return normalized;
}

export async function transitionContractStatus(
  input: {
    contractId: string;
    toStatus: ContractStatus;
    actorUserId: string;
    actorRole: string;
    notes?: string;
  },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(contracts)
      .where(eq(contracts.id, input.contractId))
      .for("update")
      .limit(1);
    if (!existing) throw new Error("Contract not found.");
    if (existing.providerEnvelopeId)
      throw new Error("Reconcile this envelope with its provider first.");

    const fromStatus = existing.status as ContractStatus;
    if (!canTransitionContract(fromStatus, input.toStatus)) {
      throw new Error(`Invalid contract transition: ${fromStatus} → ${input.toStatus}`);
    }

    const isApprovalStep =
      input.toStatus === "Approved" ||
      (fromStatus === "Pending Approval" && input.toStatus === "Draft");
    if (isApprovalStep) {
      await tx.insert(contractApprovals).values({
        contractId: input.contractId,
        versionNumber: existing.currentVersion,
        decision: input.toStatus === "Approved" ? "Approved" : "Returned",
        actorUserId: input.actorUserId,
        actorRole: input.actorRole,
        notes: input.notes?.trim() || "",
      });
    }

    await tx
      .update(contracts)
      .set({
        status: input.toStatus,
        ...(input.toStatus === "Approved"
          ? { approvedBy: input.actorUserId, approvedAt: now }
          : {}),
        ...(input.toStatus === "Sent" ? { sentAt: now } : {}),
        ...(input.toStatus === "Signed" ? { signedAt: now } : {}),
        updatedAt: now,
      })
      .where(eq(contracts.id, input.contractId));

    // Only lock & update the active currentVersion so prior v1..v(N-1) rows remain untouched.
    if (isImmutableContractStatus(input.toStatus)) {
      await tx
        .update(contractVersions)
        .set({ isLocked: true, status: input.toStatus })
        .where(
          and(
            eq(contractVersions.contractId, input.contractId),
            eq(contractVersions.versionNumber, existing.currentVersion),
          ),
        );
    }

    await tx.insert(contractAuditLogs).values({
      contractId: input.contractId,
      actorUserId: input.actorUserId,
      action: `contract.${input.toStatus.toLowerCase().replace(/\s+/g, "_")}`,
      fromStatus,
      toStatus: input.toStatus,
      details: input.notes?.trim() || "",
    });
  });
}

/** Idempotent ingestion of verified e-sign provider webhook events (prevents replays). */
export async function recordVerifiedSignatureEvent(
  input: {
    contractId: string;
    provider: string;
    providerEventId: string;
    eventType: string;
    payloadHash: string;
    metadata?: Record<string, string | number | boolean | null>;
  },
  db: UnityDb = getDb(),
): Promise<{ duplicate: boolean }> {
  try {
    await db.insert(signatureEvents).values({
      contractId: input.contractId,
      provider: input.provider,
      providerEventId: input.providerEventId,
      eventType: input.eventType,
      payloadHash: input.payloadHash,
      verified: true,
      metadata: input.metadata ?? null,
    });
    return { duplicate: false };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const causeMsg =
      err && typeof err === "object" && "cause" in err && err.cause instanceof Error
        ? err.cause.message
        : "";
    if (
      msg.includes("unique") ||
      msg.includes("duplicate") ||
      causeMsg.includes("unique") ||
      causeMsg.includes("duplicate")
    ) {
      return { duplicate: true };
    }
    throw err;
  }
}

/**
 * Verifies HMAC webhook signature and provider enablement before recording
 * verified signature evidence and transitioning an awaiting contract to Signed/Viewed/Declined.
 * Never auto-signs Draft/Pending Approval/Approved contracts or unverified payloads.
 */
export async function processVerifiedEsignWebhookEvent(
  input: {
    rawBody: string;
    signatureHeader: string | null;
    overrideConfig?: { enabled: boolean; provider: string; webhookSecret: string };
  },
  db: UnityDb = getDb(),
): Promise<{ ok: boolean; duplicate: boolean; transitioned: boolean; status?: string }> {
  const cfg = input.overrideConfig ?? getEsignConfig();
  if (!cfg.enabled || cfg.provider === "none" || !cfg.webhookSecret) {
    throw new Error("E-signature webhook processing is disabled pending provider approval.");
  }
  if (!verifyEsignWebhookSignature(input.rawBody, input.signatureHeader, cfg.webhookSecret)) {
    throw new Error("Invalid e-signature webhook HMAC signature.");
  }

  let payload: {
    eventId?: string;
    contractId?: string;
    eventType?: string;
    envelopeId?: string;
    signedPdfStorageKey?: string;
    signerEmail?: string;
  };
  try {
    payload = JSON.parse(input.rawBody) as typeof payload;
  } catch {
    throw new Error("Malformed webhook JSON payload.");
  }

  if (!payload.eventId || !payload.contractId || !payload.eventType) {
    throw new Error("Missing required webhook fields (eventId, contractId, eventType).");
  }

  const payloadHash = computeDocumentSha256(input.rawBody);
  const { duplicate } = await recordVerifiedSignatureEvent(
    {
      contractId: payload.contractId,
      provider: cfg.provider,
      providerEventId: payload.eventId,
      eventType: payload.eventType,
      payloadHash,
      metadata: {
        envelopeId: payload.envelopeId ?? null,
        signerEmail: payload.signerEmail ?? null,
      },
    },
    db,
  );

  if (duplicate) {
    return { ok: true, duplicate: true, transitioned: false };
  }

  const eventNorm = payload.eventType.trim().toLowerCase();
  const targetStatus: ContractStatus | null =
    eventNorm === "completed" || eventNorm === "signed" || eventNorm === "document.completed"
      ? "Signed"
      : eventNorm === "viewed" || eventNorm === "document.viewed"
        ? "Viewed"
        : eventNorm === "declined" || eventNorm === "document.declined"
          ? "Declined"
          : null;

  if (!targetStatus) {
    return { ok: true, duplicate: false, transitioned: false };
  }

  const now = new Date();
  let transitioned = false;
  let finalStatus = "";

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(contracts)
      .where(eq(contracts.id, payload.contractId!))
      .for("update")
      .limit(1);
    if (!existing) throw new Error("Contract not found.");
    finalStatus = existing.status;

    const fromStatus = existing.status as ContractStatus;
    if (
      targetStatus === "Signed" &&
      fromStatus !== "Sent" &&
      fromStatus !== "Viewed" &&
      fromStatus !== "Awaiting Signature"
    ) {
      throw new Error(
        `Cannot mark contract Signed from ${fromStatus} without active delivery to signatories.`,
      );
    }
    if (!canTransitionContract(fromStatus, targetStatus)) {
      return;
    }

    const validSignedKey =
      payload.signedPdfStorageKey && /^[a-f0-9]{64}$/.test(payload.signedPdfStorageKey)
        ? payload.signedPdfStorageKey
        : undefined;

    await tx
      .update(contracts)
      .set({
        status: targetStatus,
        ...(targetStatus === "Signed" ? { signedAt: now } : {}),
        ...(validSignedKey ? { signedPdfStorageKey: validSignedKey } : {}),
        updatedAt: now,
      })
      .where(eq(contracts.id, existing.id));

    await tx
      .update(contractVersions)
      .set({ isLocked: true, status: targetStatus })
      .where(
        and(
          eq(contractVersions.contractId, existing.id),
          eq(contractVersions.versionNumber, existing.currentVersion),
        ),
      );

    if (targetStatus === "Signed") {
      if (payload.signerEmail) {
        await tx
          .update(contractParties)
          .set({ status: "Signed", signedAt: now })
          .where(
            and(
              eq(contractParties.contractId, existing.id),
              eq(contractParties.email, payload.signerEmail.trim().toLowerCase()),
            ),
          );
      } else {
        await tx
          .update(contractParties)
          .set({ status: "Signed", signedAt: now })
          .where(eq(contractParties.contractId, existing.id));
      }
      await tx
        .update(signingRequests)
        .set({ status: "Completed", consumedAt: now })
        .where(eq(signingRequests.contractId, existing.id));
    }

    await tx.insert(contractAuditLogs).values({
      contractId: existing.id,
      actorUserId: null,
      action: `webhook.${targetStatus.toLowerCase()}`,
      fromStatus,
      toStatus: targetStatus,
      details: `Verified ${cfg.provider} event ${payload.eventId} (payload sha256: ${payloadHash.slice(0, 12)}…)`,
    });

    transitioned = true;
    finalStatus = targetStatus;
  });

  return { ok: true, duplicate: false, transitioned, status: finalStatus };
}

/** Verify SHA-256 document integrity & stored artifact evidence for a contract. */
export async function inspectContractEvidence(contractId: string, db: UnityDb = getDb()) {
  const detail = await getContractDetail(contractId, db);
  if (!detail) return null;

  const versionsIntegrity = detail.versions.map((v) => ({
    versionNumber: v.versionNumber,
    status: v.status,
    isLocked: v.isLocked,
    sha256Hash: v.sha256Hash,
    integrityValid: verifyDocumentSha256(v.renderedText, v.sha256Hash),
    createdAt: v.createdAt,
  }));

  let signedArtifactStatus: "none" | "verified" | "missing" | "mismatch" | "invalid_key" = "none";
  const key = detail.contract.signedPdfStorageKey?.trim() ?? "";
  if (key) {
    if (!/^[a-f0-9]{64}$/.test(key)) {
      signedArtifactStatus = "invalid_key";
    } else {
      const root = path.resolve(getContractsDir());
      const filePath = path.resolve(root, `${key}.pdf`);
      if (!filePath.startsWith(root + path.sep)) {
        signedArtifactStatus = "invalid_key";
      } else {
        try {
          const bytes = await readFile(filePath);
          signedArtifactStatus = verifyDocumentSha256(bytes, key) ? "verified" : "mismatch";
        } catch {
          signedArtifactStatus = "missing";
        }
      }
    }
  }

  return {
    contractId: detail.contract.id,
    provider: detail.contract.provider,
    providerEnvelopeId: detail.contract.providerEnvelopeId,
    status: detail.contract.status,
    signedPdfStorageKey: key,
    signedArtifactStatus,
    versionsIntegrity,
    events: detail.events,
    signingRequests: detail.signingRequests,
    approvals: detail.approvals,
  };
}

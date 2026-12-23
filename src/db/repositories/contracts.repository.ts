import { asc, desc, eq } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  clients,
  contractApprovals,
  contractAuditLogs,
  contractParties,
  contracts,
  contractTemplates,
  contractVersions,
  signatureEvents,
} from "../schema";
import {
  canTransitionContract,
  extractPlaceholders,
  isImmutableContractStatus,
  renderContractTemplate,
  STARTER_CONTRACT_TEMPLATES,
  type ContractCategory,
  type ContractStatus,
} from "@/lib/contracts";
import { computeDocumentSha256 } from "@/server/esign/adapter";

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
  const id = input.id?.trim() || `tpl-${Date.now()}`;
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
  const id = input.id?.trim() || `cli-${Date.now()}`;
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

export async function listContracts(db: UnityDb = getDb()) {
  return db.select().from(contracts).orderBy(desc(contracts.updatedAt));
}

export async function getContractDetail(contractId: string, db: UnityDb = getDb()) {
  const [contract] = await db.select().from(contracts).where(eq(contracts.id, contractId)).limit(1);
  if (!contract) return null;

  const [versions, parties, approvals, events, audits] = await Promise.all([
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
  ]);

  return { contract, versions, parties, approvals, events, audits };
}

export async function createContractDraft(
  input: {
    templateId: string;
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

  const { rendered } = renderContractTemplate(tpl.bodyText, input.placeholders);
  const sha256Hash = computeDocumentSha256(rendered);
  const id = `ctr-${Date.now()}`;
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.insert(contracts).values({
      id,
      templateId: tpl.id,
      clientId: input.clientId ?? null,
      linkedLeadId: input.linkedLeadId ?? null,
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
      placeholderValuesJson: input.placeholders,
      sha256Hash,
      status: "Draft",
      isLocked: false,
      createdBy: input.actorUserId,
    });

    await tx.insert(contractParties).values({
      contractId: id,
      role: input.category === "Project-Based Contractor Agreement" ? "Contractor" : "Client",
      fullName: input.recipientName.trim(),
      email: input.recipientEmail.trim().toLowerCase(),
      organization: input.recipientOrg.trim(),
      signingOrder: 1,
      verificationMethod: "email_otp",
      status: "Pending",
    });

    await tx.insert(contractAuditLogs).values({
      contractId: id,
      actorUserId: input.actorUserId,
      action: "contract.created",
      fromStatus: "",
      toStatus: "Draft",
      details: `Created v1 from template ${tpl.name} (sha256: ${sha256Hash.slice(0, 12)}…)`,
    });
  });

  return { id, sha256Hash };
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

    if (isImmutableContractStatus(input.toStatus)) {
      await tx
        .update(contractVersions)
        .set({ isLocked: true, status: input.toStatus })
        .where(eq(contractVersions.contractId, input.contractId));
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
    if (msg.includes("unique") || msg.includes("duplicate")) {
      return { duplicate: true };
    }
    throw err;
  }
}

import crypto from "node:crypto";
import { and, asc, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  adminUsers,
  clients,
  crmActivities,
  crmContacts,
  crmOpportunities,
  crmOrganizations,
  proposalAuditLogs,
  proposalLineItems,
  proposalRevisions,
  proposals,
  services,
} from "../schema";
import {
  buildProposalRevisionSnapshot,
  canTransitionProposal,
  computeProposalTotals,
  isImmutableProposalStatus,
  NON_BINDING_PROPOSAL_DISCLAIMER,
  sanitizeProposalMilestones,
  type CreateProposalInput,
  type ProposalJsonValue,
  type ProposalMilestoneInput,
  type ProposalRevisionSnapshot,
  type ProposalStatus,
  type UpdateProposalInput,
} from "@/lib/proposals";

function newProposalId(): string {
  return `prop-${crypto.randomBytes(6).toString("hex")}`;
}

export function computeCanonicalSnapshotSha256(snapshot: ProposalRevisionSnapshot): string {
  return crypto.createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
}

async function nextProposalReferenceCode(
  tx: Parameters<Parameters<UnityDb["transaction"]>[0]>[0],
): Promise<string> {
  const seqRes = await tx.execute(sql`SELECT nextval('proposal_ref_seq')::bigint AS val`);
  const rawVal = (seqRes.rows[0] as { val?: string | number } | undefined)?.val;
  const seqNum = Number(rawVal ?? 0);
  if (!Number.isFinite(seqNum) || seqNum <= 0) {
    throw new Error("Failed to allocate atomic proposal reference sequence.");
  }
  const year = new Date().getUTCFullYear();
  return `UDG-PROP-${year}-${String(seqNum).padStart(4, "0")}`;
}

export type ProposalRecord = {
  id: string;
  referenceCode: string;
  title: string;
  clientId: string | null;
  opportunityId: string | null;
  organizationId: string | null;
  contactId: string | null;
  status: string;
  currentVersion: number;
  currency: string;
  subtotalCents: number;
  discountCents: number;
  taxRateBps: number;
  taxCents: number;
  totalCents: number;
  validUntil: string;
  paymentSchedule: string;
  scopeSummary: string;
  deliverablesJson: string[];
  exclusionsJson: string[];
  assumptionsJson: string[];
  milestonesJson: ProposalMilestoneInput[];
  notes: string;
  serviceIds: string[];
  pdfStorageKey: string;
  pdfSha256: string;
  ownerUserId: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  sentAt: string | null;
  decidedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  clientName?: string | null;
  organizationName?: string | null;
  contactName?: string | null;
  opportunityTitle?: string | null;
};

export type ProposalLineItemRecord = {
  id: string;
  proposalId: string;
  sortOrder: number;
  serviceId: string | null;
  title: string;
  description: string;
  isOptional: boolean;
  isSelected: boolean;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
};

export type ProposalRevisionRecord = {
  id: string;
  proposalId: string;
  versionNumber: number;
  snapshotJson: Record<string, ProposalJsonValue>;
  sha256Hash: string;
  isLocked: boolean;
  createdBy: string;
  createdAt: string;
};

export type ProposalAuditLogRecord = {
  id: string;
  proposalId: string;
  actorUserId: string | null;
  actorName: string | null;
  action: string;
  fromStatus: string;
  toStatus: string;
  details: string;
  createdAt: string;
};

function serializeProposal(row: typeof proposals.$inferSelect): ProposalRecord {
  return {
    id: row.id,
    referenceCode: row.referenceCode,
    title: row.title,
    clientId: row.clientId,
    opportunityId: row.opportunityId,
    organizationId: row.organizationId,
    contactId: row.contactId,
    status: row.status,
    currentVersion: row.currentVersion,
    currency: row.currency,
    subtotalCents: Number(row.subtotalCents),
    discountCents: Number(row.discountCents),
    taxRateBps: row.taxRateBps,
    taxCents: Number(row.taxCents),
    totalCents: Number(row.totalCents),
    validUntil: row.validUntil,
    paymentSchedule: row.paymentSchedule,
    scopeSummary: row.scopeSummary,
    deliverablesJson: Array.isArray(row.deliverablesJson) ? row.deliverablesJson : [],
    exclusionsJson: Array.isArray(row.exclusionsJson) ? row.exclusionsJson : [],
    assumptionsJson: Array.isArray(row.assumptionsJson) ? row.assumptionsJson : [],
    milestonesJson: Array.isArray(row.milestonesJson)
      ? (row.milestonesJson as ProposalMilestoneInput[])
      : [],
    notes: row.notes,
    serviceIds: Array.isArray(row.serviceIds) ? row.serviceIds : [],
    pdfStorageKey: row.pdfStorageKey,
    pdfSha256: row.pdfSha256,
    ownerUserId: row.ownerUserId,
    approvedBy: row.approvedBy,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    sentAt: row.sentAt?.toISOString() ?? null,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeLineItem(row: typeof proposalLineItems.$inferSelect): ProposalLineItemRecord {
  return {
    id: row.id,
    proposalId: row.proposalId,
    sortOrder: row.sortOrder,
    serviceId: row.serviceId,
    title: row.title,
    description: row.description,
    isOptional: row.isOptional,
    isSelected: row.isSelected,
    quantity: row.quantity,
    unitPriceCents: Number(row.unitPriceCents),
    lineTotalCents: Number(row.lineTotalCents),
  };
}

export async function listProposals(
  filters: {
    status?: string;
    search?: string;
    clientId?: string;
    opportunityId?: string;
    ownerUserId?: string;
    limit?: number;
    offset?: number;
  } = {},
  db: UnityDb = getDb(),
) {
  const conditions = [];
  if (filters.status && filters.status !== "All") {
    conditions.push(eq(proposals.status, filters.status));
  }
  if (filters.clientId) {
    conditions.push(eq(proposals.clientId, filters.clientId));
  }
  if (filters.opportunityId) {
    conditions.push(eq(proposals.opportunityId, filters.opportunityId));
  }
  if (filters.ownerUserId) {
    conditions.push(eq(proposals.ownerUserId, filters.ownerUserId));
  }
  if (filters.search?.trim()) {
    const q = `%${filters.search.trim()}%`;
    conditions.push(or(ilike(proposals.title, q), ilike(proposals.referenceCode, q)));
  }

  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
  const offset = Math.max(filters.offset ?? 0, 0);

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, countRes, allClients, allOrgs, allContacts, allOpps, allServices] =
    await Promise.all([
      db
        .select()
        .from(proposals)
        .where(whereClause)
        .orderBy(desc(proposals.updatedAt))
        .limit(limit)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(proposals)
        .where(whereClause),
      db
        .select({
          id: clients.id,
          companyName: clients.companyName,
          contactName: clients.contactName,
          email: clients.email,
          organizationId: clients.organizationId,
        })
        .from(clients)
        .orderBy(asc(clients.companyName)),
      db
        .select({ id: crmOrganizations.id, legalName: crmOrganizations.legalName })
        .from(crmOrganizations)
        .where(isNull(crmOrganizations.archivedAt))
        .orderBy(asc(crmOrganizations.legalName)),
      db
        .select({
          id: crmContacts.id,
          fullName: crmContacts.fullName,
          email: crmContacts.email,
          organizationId: crmContacts.organizationId,
        })
        .from(crmContacts)
        .where(isNull(crmContacts.archivedAt))
        .orderBy(asc(crmContacts.fullName)),
      db
        .select({
          id: crmOpportunities.id,
          title: crmOpportunities.title,
          stage: crmOpportunities.stage,
          clientId: crmOpportunities.clientId,
          organizationId: crmOpportunities.organizationId,
          contactId: crmOpportunities.contactId,
          valueCents: crmOpportunities.valueCents,
          currency: crmOpportunities.currency,
        })
        .from(crmOpportunities)
        .where(isNull(crmOpportunities.archivedAt))
        .orderBy(desc(crmOpportunities.updatedAt)),
      db
        .select({
          id: services.id,
          title: services.title,
          category: services.category,
          status: services.status,
        })
        .from(services)
        .orderBy(asc(services.displayOrder), asc(services.title)),
    ]);

  const clientMap = new Map(allClients.map((c) => [c.id, c]));
  const orgMap = new Map(allOrgs.map((o) => [o.id, o]));
  const contactMap = new Map(allContacts.map((c) => [c.id, c]));
  const oppMap = new Map(allOpps.map((o) => [o.id, o]));

  return {
    items: rows.map((row) => ({
      ...serializeProposal(row),
      clientName: row.clientId ? (clientMap.get(row.clientId)?.companyName ?? null) : null,
      organizationName: row.organizationId
        ? (orgMap.get(row.organizationId)?.legalName ?? null)
        : null,
      contactName: row.contactId ? (contactMap.get(row.contactId)?.fullName ?? null) : null,
      opportunityTitle: row.opportunityId ? (oppMap.get(row.opportunityId)?.title ?? null) : null,
    })),
    total: Number(countRes[0]?.count ?? 0),
    lookups: {
      clients: allClients,
      organizations: allOrgs,
      contacts: allContacts,
      opportunities: allOpps,
      services: allServices,
    },
  };
}

export async function getProposalDetail(proposalId: string, db: UnityDb = getDb()) {
  const [row] = await db.select().from(proposals).where(eq(proposals.id, proposalId)).limit(1);
  if (!row) return null;

  const [lineItems, revisions, auditRows, clientRows, orgRows, contactRows, oppRows] =
    await Promise.all([
      db
        .select()
        .from(proposalLineItems)
        .where(eq(proposalLineItems.proposalId, proposalId))
        .orderBy(asc(proposalLineItems.sortOrder)),
      db
        .select()
        .from(proposalRevisions)
        .where(eq(proposalRevisions.proposalId, proposalId))
        .orderBy(desc(proposalRevisions.versionNumber)),
      db
        .select({
          id: proposalAuditLogs.id,
          proposalId: proposalAuditLogs.proposalId,
          actorUserId: proposalAuditLogs.actorUserId,
          actorName: adminUsers.name,
          action: proposalAuditLogs.action,
          fromStatus: proposalAuditLogs.fromStatus,
          toStatus: proposalAuditLogs.toStatus,
          details: proposalAuditLogs.details,
          createdAt: proposalAuditLogs.createdAt,
        })
        .from(proposalAuditLogs)
        .leftJoin(adminUsers, eq(proposalAuditLogs.actorUserId, adminUsers.id))
        .where(eq(proposalAuditLogs.proposalId, proposalId))
        .orderBy(desc(proposalAuditLogs.createdAt)),
      row.clientId
        ? db.select().from(clients).where(eq(clients.id, row.clientId)).limit(1)
        : Promise.resolve([]),
      row.organizationId
        ? db
            .select()
            .from(crmOrganizations)
            .where(eq(crmOrganizations.id, row.organizationId))
            .limit(1)
        : Promise.resolve([]),
      row.contactId
        ? db.select().from(crmContacts).where(eq(crmContacts.id, row.contactId)).limit(1)
        : Promise.resolve([]),
      row.opportunityId
        ? db
            .select()
            .from(crmOpportunities)
            .where(eq(crmOpportunities.id, row.opportunityId))
            .limit(1)
        : Promise.resolve([]),
    ]);

  return {
    proposal: serializeProposal(row),
    lineItems: lineItems.map(serializeLineItem),
    revisions: revisions.map((r): ProposalRevisionRecord => ({
      id: r.id,
      proposalId: r.proposalId,
      versionNumber: r.versionNumber,
      snapshotJson: r.snapshotJson as Record<string, ProposalJsonValue>,
      sha256Hash: r.sha256Hash,
      isLocked: r.isLocked,
      createdBy: r.createdBy,
      createdAt: r.createdAt.toISOString(),
    })),
    auditLogs: auditRows.map((a): ProposalAuditLogRecord => ({
      id: a.id,
      proposalId: a.proposalId,
      actorUserId: a.actorUserId,
      actorName: a.actorName ?? null,
      action: a.action,
      fromStatus: a.fromStatus,
      toStatus: a.toStatus,
      details: a.details,
      createdAt: a.createdAt.toISOString(),
    })),
    client: clientRows[0]
      ? {
          id: clientRows[0].id,
          companyName: clientRows[0].companyName,
          contactName: clientRows[0].contactName,
          email: clientRows[0].email,
          phone: clientRows[0].phone,
          country: clientRows[0].country,
          address: clientRows[0].address,
          linkedLeadId: clientRows[0].linkedLeadId,
        }
      : null,
    organization: orgRows[0]
      ? {
          id: orgRows[0].id,
          legalName: orgRows[0].legalName,
          website: orgRows[0].website,
          industry: orgRows[0].industry,
          country: orgRows[0].country,
          address: orgRows[0].address,
        }
      : null,
    contact: contactRows[0]
      ? {
          id: contactRows[0].id,
          fullName: contactRows[0].fullName,
          jobTitle: contactRows[0].jobTitle,
          email: contactRows[0].email,
          phone: contactRows[0].phone,
        }
      : null,
    opportunity: oppRows[0]
      ? {
          id: oppRows[0].id,
          title: oppRows[0].title,
          stage: oppRows[0].stage,
          leadId: oppRows[0].leadId,
          valueCents: oppRows[0].valueCents !== null ? Number(oppRows[0].valueCents) : null,
          currency: oppRows[0].currency,
        }
      : null,
  };
}

export async function createProposal(
  input: CreateProposalInput & { actorUserId: string },
  db: UnityDb = getDb(),
) {
  const computed = computeProposalTotals({
    lineItems: input.lineItems,
    discountCents: input.discountCents ?? 0,
    taxRateBps: input.taxRateBps ?? 0,
  });

  const id = newProposalId();
  const now = new Date();

  return db.transaction(async (tx) => {
    let clientId = input.clientId?.trim() || null;
    const opportunityId = input.opportunityId?.trim() || null;
    let organizationId = input.organizationId?.trim() || null;
    let contactId = input.contactId?.trim() || null;

    if (opportunityId) {
      const [opp] = await tx
        .select()
        .from(crmOpportunities)
        .where(eq(crmOpportunities.id, opportunityId))
        .limit(1);
      if (!opp) {
        throw new Error("Referenced CRM opportunity was not found.");
      }
      clientId = clientId ?? opp.clientId ?? null;
      organizationId = organizationId ?? opp.organizationId ?? null;
      contactId = contactId ?? opp.contactId ?? null;
    }

    if (clientId) {
      const [cli] = await tx.select().from(clients).where(eq(clients.id, clientId)).limit(1);
      if (!cli) throw new Error("Referenced client was not found.");
      organizationId = organizationId ?? cli.organizationId ?? null;
    }
    if (organizationId) {
      const [org] = await tx
        .select({ id: crmOrganizations.id })
        .from(crmOrganizations)
        .where(eq(crmOrganizations.id, organizationId))
        .limit(1);
      if (!org) throw new Error("Referenced organization was not found.");
    }
    if (contactId) {
      const [con] = await tx
        .select({ id: crmContacts.id })
        .from(crmContacts)
        .where(eq(crmContacts.id, contactId))
        .limit(1);
      if (!con) throw new Error("Referenced contact was not found.");
    }

    const referenceCode = await nextProposalReferenceCode(tx);

    const uniqueServiceIds = Array.from(
      new Set([
        ...(input.serviceIds ?? []),
        ...computed.items.map((i) => i.serviceId).filter((s): s is string => Boolean(s)),
      ]),
    );

    const [created] = await tx
      .insert(proposals)
      .values({
        id,
        referenceCode,
        title: input.title.trim(),
        clientId,
        opportunityId,
        organizationId,
        contactId,
        status: "Draft",
        currentVersion: 1,
        currency: input.currency ?? "USD",
        subtotalCents: computed.subtotalCents,
        discountCents: computed.discountCents,
        taxRateBps: computed.taxRateBps,
        taxCents: computed.taxCents,
        totalCents: computed.totalCents,
        validUntil: input.validUntil?.trim() ?? "",
        paymentSchedule: input.paymentSchedule?.trim() ?? "",
        scopeSummary: input.scopeSummary?.trim() ?? "",
        deliverablesJson: input.deliverables ?? [],
        exclusionsJson: input.exclusions ?? [],
        assumptionsJson: input.assumptions ?? [],
        milestonesJson: sanitizeProposalMilestones(input.milestones),
        notes: input.notes?.trim() ?? "",
        serviceIds: uniqueServiceIds,
        ownerUserId: input.actorUserId,
        version: 1,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const lineValues = computed.items.map((item, idx) => ({
      proposalId: id,
      sortOrder: item.sortOrder ?? idx,
      serviceId: item.serviceId?.trim() || null,
      title: item.title.trim(),
      description: item.description?.trim() ?? "",
      isOptional: item.isOptional === true,
      isSelected: item.isSelected !== false,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      lineTotalCents: item.lineTotalCents,
    }));

    const insertedItems = await tx.insert(proposalLineItems).values(lineValues).returning();

    const snapshot = buildProposalRevisionSnapshot({
      referenceCode,
      versionNumber: 1,
      title: created!.title,
      status: "Draft",
      clientId,
      opportunityId,
      organizationId,
      contactId,
      currency: created!.currency,
      subtotalCents: computed.subtotalCents,
      discountCents: computed.discountCents,
      taxRateBps: computed.taxRateBps,
      taxCents: computed.taxCents,
      totalCents: computed.totalCents,
      validUntil: created!.validUntil,
      paymentSchedule: created!.paymentSchedule,
      scopeSummary: created!.scopeSummary,
      deliverables: input.deliverables ?? [],
      exclusions: input.exclusions ?? [],
      assumptions: input.assumptions ?? [],
      milestones: input.milestones ?? [],
      notes: created!.notes,
      serviceIds: uniqueServiceIds,
      lineItems: insertedItems.map((li) => ({
        sortOrder: li.sortOrder,
        serviceId: li.serviceId,
        title: li.title,
        description: li.description,
        isOptional: li.isOptional,
        isSelected: li.isSelected,
        quantity: li.quantity,
        unitPriceCents: Number(li.unitPriceCents),
        lineTotalCents: Number(li.lineTotalCents),
      })),
    });

    const sha256Hash = computeCanonicalSnapshotSha256(snapshot);

    await tx.insert(proposalRevisions).values({
      proposalId: id,
      versionNumber: 1,
      snapshotJson: snapshot as unknown as Record<string, unknown>,
      sha256Hash,
      isLocked: false,
      createdBy: input.actorUserId,
    });

    await tx.insert(proposalAuditLogs).values({
      proposalId: id,
      actorUserId: input.actorUserId,
      action: "proposal.created",
      fromStatus: "",
      toStatus: "Draft",
      details: `Created ${referenceCode} v1 (${created!.currency} ${(computed.totalCents / 100).toFixed(2)})`,
    });

    await tx.insert(crmActivities).values({
      entityType: "proposal",
      entityId: id,
      activityType: "proposal",
      summary: `Created proposal ${referenceCode}: ${created!.title}`,
      metadata: {
        referenceCode,
        version: 1,
        totalCents: computed.totalCents,
        currency: created!.currency,
      },
      actorUserId: input.actorUserId,
    });

    if (opportunityId) {
      await tx.insert(crmActivities).values({
        entityType: "opportunity",
        entityId: opportunityId,
        activityType: "proposal",
        summary: `Created proposal ${referenceCode} (${created!.title})`,
        metadata: { proposalId: id, referenceCode },
        actorUserId: input.actorUserId,
      });
    }

    if (clientId) {
      await tx.insert(crmActivities).values({
        entityType: "client",
        entityId: clientId,
        activityType: "proposal",
        summary: `Created proposal ${referenceCode} (${created!.title})`,
        metadata: { proposalId: id, referenceCode },
        actorUserId: input.actorUserId,
      });
    }

    return {
      proposal: serializeProposal(created!),
      lineItems: insertedItems.map(serializeLineItem),
      sha256Hash,
    };
  });
}

export async function updateProposal(
  input: UpdateProposalInput & { actorUserId: string },
  db: UnityDb = getDb(),
) {
  const computed = computeProposalTotals({
    lineItems: input.lineItems,
    discountCents: input.discountCents,
    taxRateBps: input.taxRateBps,
  });
  const now = new Date();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(proposals)
      .where(eq(proposals.id, input.proposalId))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new Error("Proposal not found.");
    }

    if (isImmutableProposalStatus(existing.status)) {
      throw new Error(
        `Proposal ${existing.referenceCode} is ${existing.status} and cannot be edited directly. Clone a new Draft revision instead.`,
      );
    }

    if (existing.version !== input.expectedVersion) {
      throw new Error(
        "Proposal version conflict: this proposal was modified elsewhere. Reload and try again.",
      );
    }

    const clientId =
      input.clientId !== undefined ? input.clientId?.trim() || null : existing.clientId;
    const opportunityId =
      input.opportunityId !== undefined
        ? input.opportunityId?.trim() || null
        : existing.opportunityId;
    const organizationId =
      input.organizationId !== undefined
        ? input.organizationId?.trim() || null
        : existing.organizationId;
    const contactId =
      input.contactId !== undefined ? input.contactId?.trim() || null : existing.contactId;

    const uniqueServiceIds = Array.from(
      new Set([
        ...(input.serviceIds ?? []),
        ...computed.items.map((i) => i.serviceId).filter((s): s is string => Boolean(s)),
      ]),
    );

    const updatedRows = await tx
      .update(proposals)
      .set({
        title: input.title.trim(),
        clientId,
        opportunityId,
        organizationId,
        contactId,
        currency: input.currency,
        subtotalCents: computed.subtotalCents,
        discountCents: computed.discountCents,
        taxRateBps: computed.taxRateBps,
        taxCents: computed.taxCents,
        totalCents: computed.totalCents,
        validUntil: input.validUntil?.trim() ?? "",
        paymentSchedule: input.paymentSchedule?.trim() ?? "",
        scopeSummary: input.scopeSummary?.trim() ?? "",
        deliverablesJson: input.deliverables ?? [],
        exclusionsJson: input.exclusions ?? [],
        assumptionsJson: input.assumptions ?? [],
        milestonesJson: sanitizeProposalMilestones(input.milestones),
        notes: input.notes?.trim() ?? "",
        serviceIds: uniqueServiceIds,
        pdfStorageKey: "",
        pdfSha256: "",
        version: sql`${proposals.version} + 1`,
        updatedAt: now,
      })
      .where(and(eq(proposals.id, input.proposalId), eq(proposals.version, input.expectedVersion)))
      .returning();

    const updated = updatedRows[0];
    if (!updated) {
      throw new Error(
        "Proposal version conflict: this proposal was modified elsewhere. Reload and try again.",
      );
    }

    await tx.delete(proposalLineItems).where(eq(proposalLineItems.proposalId, input.proposalId));

    const lineValues = computed.items.map((item, idx) => ({
      proposalId: input.proposalId,
      sortOrder: item.sortOrder ?? idx,
      serviceId: item.serviceId?.trim() || null,
      title: item.title.trim(),
      description: item.description?.trim() ?? "",
      isOptional: item.isOptional === true,
      isSelected: item.isSelected !== false,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      lineTotalCents: item.lineTotalCents,
    }));

    const insertedItems = await tx.insert(proposalLineItems).values(lineValues).returning();

    const snapshot = buildProposalRevisionSnapshot({
      referenceCode: updated.referenceCode,
      versionNumber: updated.currentVersion,
      title: updated.title,
      status: updated.status,
      clientId,
      opportunityId,
      organizationId,
      contactId,
      currency: updated.currency,
      subtotalCents: computed.subtotalCents,
      discountCents: computed.discountCents,
      taxRateBps: computed.taxRateBps,
      taxCents: computed.taxCents,
      totalCents: computed.totalCents,
      validUntil: updated.validUntil,
      paymentSchedule: updated.paymentSchedule,
      scopeSummary: updated.scopeSummary,
      deliverables: input.deliverables ?? [],
      exclusions: input.exclusions ?? [],
      assumptions: input.assumptions ?? [],
      milestones: input.milestones ?? [],
      notes: updated.notes,
      serviceIds: uniqueServiceIds,
      lineItems: insertedItems.map((li) => ({
        sortOrder: li.sortOrder,
        serviceId: li.serviceId,
        title: li.title,
        description: li.description,
        isOptional: li.isOptional,
        isSelected: li.isSelected,
        quantity: li.quantity,
        unitPriceCents: Number(li.unitPriceCents),
        lineTotalCents: Number(li.lineTotalCents),
      })),
    });

    const sha256Hash = computeCanonicalSnapshotSha256(snapshot);

    const [existingRev] = await tx
      .select()
      .from(proposalRevisions)
      .where(
        and(
          eq(proposalRevisions.proposalId, input.proposalId),
          eq(proposalRevisions.versionNumber, updated.currentVersion),
        ),
      )
      .limit(1);

    if (existingRev) {
      if (existingRev.isLocked) {
        throw new Error("Current proposal revision is locked and cannot be overwritten.");
      }
      await tx
        .update(proposalRevisions)
        .set({
          snapshotJson: snapshot as unknown as Record<string, unknown>,
          sha256Hash,
        })
        .where(eq(proposalRevisions.id, existingRev.id));
    } else {
      await tx.insert(proposalRevisions).values({
        proposalId: input.proposalId,
        versionNumber: updated.currentVersion,
        snapshotJson: snapshot as unknown as Record<string, unknown>,
        sha256Hash,
        isLocked: false,
        createdBy: input.actorUserId,
      });
    }

    await tx.insert(proposalAuditLogs).values({
      proposalId: input.proposalId,
      actorUserId: input.actorUserId,
      action: "proposal.updated",
      fromStatus: existing.status,
      toStatus: updated.status,
      details: `Updated v${updated.currentVersion} (${updated.currency} ${(computed.totalCents / 100).toFixed(2)})`,
    });

    await tx.insert(crmActivities).values({
      entityType: "proposal",
      entityId: input.proposalId,
      activityType: "proposal",
      summary: `Updated proposal ${updated.referenceCode} v${updated.currentVersion}`,
      metadata: {
        referenceCode: updated.referenceCode,
        versionNumber: updated.currentVersion,
        totalCents: computed.totalCents,
      },
      actorUserId: input.actorUserId,
    });

    return {
      proposal: serializeProposal(updated),
      lineItems: insertedItems.map(serializeLineItem),
      sha256Hash,
    };
  });
}

export async function transitionProposalStatus(
  input: {
    proposalId: string;
    toStatus: ProposalStatus;
    expectedVersion: number;
    actorUserId: string;
    notes?: string;
  },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(proposals)
      .where(eq(proposals.id, input.proposalId))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new Error("Proposal not found.");
    }

    if (existing.version !== input.expectedVersion) {
      throw new Error(
        "Proposal version conflict: this proposal was modified elsewhere. Reload and try again.",
      );
    }

    const fromStatus = existing.status as ProposalStatus;
    if (!canTransitionProposal(fromStatus, input.toStatus)) {
      throw new Error(`Invalid proposal transition: ${fromStatus} -> ${input.toStatus}`);
    }

    const items = await tx
      .select()
      .from(proposalLineItems)
      .where(eq(proposalLineItems.proposalId, input.proposalId))
      .orderBy(asc(proposalLineItems.sortOrder));

    const snapshot = buildProposalRevisionSnapshot({
      referenceCode: existing.referenceCode,
      versionNumber: existing.currentVersion,
      title: existing.title,
      status: input.toStatus,
      clientId: existing.clientId,
      opportunityId: existing.opportunityId,
      organizationId: existing.organizationId,
      contactId: existing.contactId,
      currency: existing.currency,
      subtotalCents: Number(existing.subtotalCents),
      discountCents: Number(existing.discountCents),
      taxRateBps: existing.taxRateBps,
      taxCents: Number(existing.taxCents),
      totalCents: Number(existing.totalCents),
      validUntil: existing.validUntil,
      paymentSchedule: existing.paymentSchedule,
      scopeSummary: existing.scopeSummary,
      deliverables: Array.isArray(existing.deliverablesJson) ? existing.deliverablesJson : [],
      exclusions: Array.isArray(existing.exclusionsJson) ? existing.exclusionsJson : [],
      assumptions: Array.isArray(existing.assumptionsJson) ? existing.assumptionsJson : [],
      milestones: Array.isArray(existing.milestonesJson)
        ? (existing.milestonesJson as ProposalMilestoneInput[])
        : [],
      notes: existing.notes,
      serviceIds: Array.isArray(existing.serviceIds) ? existing.serviceIds : [],
      lineItems: items.map((li) => ({
        sortOrder: li.sortOrder,
        serviceId: li.serviceId,
        title: li.title,
        description: li.description,
        isOptional: li.isOptional,
        isSelected: li.isSelected,
        quantity: li.quantity,
        unitPriceCents: Number(li.unitPriceCents),
        lineTotalCents: Number(li.lineTotalCents),
      })),
    });

    const sha256Hash = computeCanonicalSnapshotSha256(snapshot);
    const shouldLockRevision = isImmutableProposalStatus(input.toStatus);

    const updatedRows = await tx
      .update(proposals)
      .set({
        status: input.toStatus,
        ...(input.toStatus === "Approved"
          ? { approvedBy: input.actorUserId, approvedAt: now }
          : {}),
        ...(input.toStatus === "Sent" ? { sentAt: now } : {}),
        ...(input.toStatus === "Accepted" ||
        input.toStatus === "Declined" ||
        input.toStatus === "Expired"
          ? { decidedAt: now }
          : {}),
        pdfStorageKey: "",
        pdfSha256: "",
        version: sql`${proposals.version} + 1`,
        updatedAt: now,
      })
      .where(and(eq(proposals.id, input.proposalId), eq(proposals.version, input.expectedVersion)))
      .returning();

    const updated = updatedRows[0];
    if (!updated) {
      throw new Error(
        "Proposal version conflict: this proposal was modified elsewhere. Reload and try again.",
      );
    }

    const [existingRev] = await tx
      .select()
      .from(proposalRevisions)
      .where(
        and(
          eq(proposalRevisions.proposalId, input.proposalId),
          eq(proposalRevisions.versionNumber, existing.currentVersion),
        ),
      )
      .limit(1);

    if (existingRev) {
      if (!existingRev.isLocked) {
        await tx
          .update(proposalRevisions)
          .set({
            snapshotJson: snapshot as unknown as Record<string, unknown>,
            sha256Hash,
            isLocked: shouldLockRevision,
          })
          .where(eq(proposalRevisions.id, existingRev.id));
      } else if (shouldLockRevision) {
        // Already locked at approval/send; preserve original locked hash unless explicitly unlocking isn't permitted
      }
    } else {
      await tx.insert(proposalRevisions).values({
        proposalId: input.proposalId,
        versionNumber: existing.currentVersion,
        snapshotJson: snapshot as unknown as Record<string, unknown>,
        sha256Hash,
        isLocked: shouldLockRevision,
        createdBy: input.actorUserId,
      });
    }

    const actionName = `proposal.${input.toStatus.toLowerCase().replace(/\s+/g, "_")}`;
    const detailsText =
      input.notes?.trim() ||
      `Transitioned ${existing.referenceCode} v${existing.currentVersion} from ${fromStatus} to ${input.toStatus} (sha256: ${sha256Hash.slice(0, 12)}…)`;

    await tx.insert(proposalAuditLogs).values({
      proposalId: input.proposalId,
      actorUserId: input.actorUserId,
      action: actionName,
      fromStatus,
      toStatus: input.toStatus,
      details: detailsText,
    });

    await tx.insert(crmActivities).values({
      entityType: "proposal",
      entityId: input.proposalId,
      activityType: "status_change",
      summary: `Proposal ${existing.referenceCode} moved ${fromStatus} -> ${input.toStatus}`,
      metadata: {
        referenceCode: existing.referenceCode,
        fromStatus,
        toStatus: input.toStatus,
        versionNumber: existing.currentVersion,
        sha256Hash,
      },
      actorUserId: input.actorUserId,
    });

    if (existing.opportunityId) {
      await tx.insert(crmActivities).values({
        entityType: "opportunity",
        entityId: existing.opportunityId,
        activityType: "proposal",
        summary: `Proposal ${existing.referenceCode} status changed to ${input.toStatus}`,
        metadata: {
          proposalId: input.proposalId,
          referenceCode: existing.referenceCode,
          toStatus: input.toStatus,
        },
        actorUserId: input.actorUserId,
      });
    }

    if (existing.clientId) {
      await tx.insert(crmActivities).values({
        entityType: "client",
        entityId: existing.clientId,
        activityType: "proposal",
        summary: `Proposal ${existing.referenceCode} status changed to ${input.toStatus}`,
        metadata: {
          proposalId: input.proposalId,
          referenceCode: existing.referenceCode,
          toStatus: input.toStatus,
        },
        actorUserId: input.actorUserId,
      });
    }

    return {
      proposal: serializeProposal(updated),
      sha256Hash,
      revisionLocked: shouldLockRevision,
    };
  });
}

export async function createProposalRevision(
  input: { proposalId: string; expectedVersion: number; actorUserId: string; notes?: string },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(proposals)
      .where(eq(proposals.id, input.proposalId))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new Error("Proposal not found.");
    }

    if (existing.version !== input.expectedVersion) {
      throw new Error(
        "Proposal version conflict: this proposal was modified elsewhere. Reload and try again.",
      );
    }

    const items = await tx
      .select()
      .from(proposalLineItems)
      .where(eq(proposalLineItems.proposalId, input.proposalId))
      .orderBy(asc(proposalLineItems.sortOrder));

    // Lock prior revision before cloning next draft version
    const priorSnapshot = buildProposalRevisionSnapshot({
      referenceCode: existing.referenceCode,
      versionNumber: existing.currentVersion,
      title: existing.title,
      status: existing.status,
      clientId: existing.clientId,
      opportunityId: existing.opportunityId,
      organizationId: existing.organizationId,
      contactId: existing.contactId,
      currency: existing.currency,
      subtotalCents: Number(existing.subtotalCents),
      discountCents: Number(existing.discountCents),
      taxRateBps: existing.taxRateBps,
      taxCents: Number(existing.taxCents),
      totalCents: Number(existing.totalCents),
      validUntil: existing.validUntil,
      paymentSchedule: existing.paymentSchedule,
      scopeSummary: existing.scopeSummary,
      deliverables: Array.isArray(existing.deliverablesJson) ? existing.deliverablesJson : [],
      exclusions: Array.isArray(existing.exclusionsJson) ? existing.exclusionsJson : [],
      assumptions: Array.isArray(existing.assumptionsJson) ? existing.assumptionsJson : [],
      milestones: Array.isArray(existing.milestonesJson)
        ? (existing.milestonesJson as ProposalMilestoneInput[])
        : [],
      notes: existing.notes,
      serviceIds: Array.isArray(existing.serviceIds) ? existing.serviceIds : [],
      lineItems: items.map((li) => ({
        sortOrder: li.sortOrder,
        serviceId: li.serviceId,
        title: li.title,
        description: li.description,
        isOptional: li.isOptional,
        isSelected: li.isSelected,
        quantity: li.quantity,
        unitPriceCents: Number(li.unitPriceCents),
        lineTotalCents: Number(li.lineTotalCents),
      })),
    });

    const [priorRev] = await tx
      .select()
      .from(proposalRevisions)
      .where(
        and(
          eq(proposalRevisions.proposalId, input.proposalId),
          eq(proposalRevisions.versionNumber, existing.currentVersion),
        ),
      )
      .limit(1);

    if (priorRev) {
      if (!priorRev.isLocked) {
        await tx
          .update(proposalRevisions)
          .set({ isLocked: true })
          .where(eq(proposalRevisions.id, priorRev.id));
      }
    } else {
      await tx.insert(proposalRevisions).values({
        proposalId: input.proposalId,
        versionNumber: existing.currentVersion,
        snapshotJson: priorSnapshot as unknown as Record<string, unknown>,
        sha256Hash: computeCanonicalSnapshotSha256(priorSnapshot),
        isLocked: true,
        createdBy: existing.ownerUserId || input.actorUserId,
      });
    }

    const nextVersion = existing.currentVersion + 1;
    const nextSnapshot: ProposalRevisionSnapshot = {
      ...priorSnapshot,
      versionNumber: nextVersion,
      status: "Draft",
    };
    const nextSha256 = computeCanonicalSnapshotSha256(nextSnapshot);

    const updatedRows = await tx
      .update(proposals)
      .set({
        status: "Draft",
        currentVersion: nextVersion,
        approvedBy: null,
        approvedAt: null,
        sentAt: null,
        decidedAt: null,
        pdfStorageKey: "",
        pdfSha256: "",
        version: sql`${proposals.version} + 1`,
        updatedAt: now,
      })
      .where(and(eq(proposals.id, input.proposalId), eq(proposals.version, input.expectedVersion)))
      .returning();

    const updated = updatedRows[0];
    if (!updated) {
      throw new Error(
        "Proposal version conflict: this proposal was modified elsewhere. Reload and try again.",
      );
    }

    await tx.insert(proposalRevisions).values({
      proposalId: input.proposalId,
      versionNumber: nextVersion,
      snapshotJson: nextSnapshot as unknown as Record<string, unknown>,
      sha256Hash: nextSha256,
      isLocked: false,
      createdBy: input.actorUserId,
    });

    await tx.insert(proposalAuditLogs).values({
      proposalId: input.proposalId,
      actorUserId: input.actorUserId,
      action: "proposal.revision_cloned",
      fromStatus: existing.status,
      toStatus: "Draft",
      details:
        input.notes?.trim() ||
        `Cloned revision v${nextVersion} (Draft) from locked v${existing.currentVersion}`,
    });

    await tx.insert(crmActivities).values({
      entityType: "proposal",
      entityId: input.proposalId,
      activityType: "proposal",
      summary: `Cloned ${existing.referenceCode} revision v${nextVersion} as Draft`,
      metadata: {
        referenceCode: existing.referenceCode,
        fromVersion: existing.currentVersion,
        toVersion: nextVersion,
      },
      actorUserId: input.actorUserId,
    });

    return {
      proposal: serializeProposal(updated),
      sha256Hash: nextSha256,
    };
  });
}

export async function duplicateProposal(
  input: { proposalId: string; actorUserId: string },
  db: UnityDb = getDb(),
) {
  const now = new Date();
  return db.transaction(async (tx) => {
    const [source] = await tx
      .select()
      .from(proposals)
      .where(eq(proposals.id, input.proposalId))
      .limit(1);
    if (!source) throw new Error("Source proposal not found.");

    const sourceItems = await tx
      .select()
      .from(proposalLineItems)
      .where(eq(proposalLineItems.proposalId, input.proposalId))
      .orderBy(asc(proposalLineItems.sortOrder));

    const newId = newProposalId();
    const referenceCode = await nextProposalReferenceCode(tx);

    const [created] = await tx
      .insert(proposals)
      .values({
        id: newId,
        referenceCode,
        title: `${source.title} (Copy)`,
        clientId: source.clientId,
        opportunityId: source.opportunityId,
        organizationId: source.organizationId,
        contactId: source.contactId,
        status: "Draft",
        currentVersion: 1,
        currency: source.currency,
        subtotalCents: Number(source.subtotalCents),
        discountCents: Number(source.discountCents),
        taxRateBps: source.taxRateBps,
        taxCents: Number(source.taxCents),
        totalCents: Number(source.totalCents),
        validUntil: source.validUntil,
        paymentSchedule: source.paymentSchedule,
        scopeSummary: source.scopeSummary,
        deliverablesJson: source.deliverablesJson,
        exclusionsJson: source.exclusionsJson,
        assumptionsJson: source.assumptionsJson,
        milestonesJson: source.milestonesJson,
        notes: source.notes,
        serviceIds: source.serviceIds,
        ownerUserId: input.actorUserId,
        version: 1,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const lineValues = sourceItems.map((li) => ({
      proposalId: newId,
      sortOrder: li.sortOrder,
      serviceId: li.serviceId,
      title: li.title,
      description: li.description,
      isOptional: li.isOptional,
      isSelected: li.isSelected,
      quantity: li.quantity,
      unitPriceCents: Number(li.unitPriceCents),
      lineTotalCents: Number(li.lineTotalCents),
    }));

    const insertedItems =
      lineValues.length > 0
        ? await tx.insert(proposalLineItems).values(lineValues).returning()
        : [];

    const snapshot = buildProposalRevisionSnapshot({
      referenceCode,
      versionNumber: 1,
      title: created!.title,
      status: "Draft",
      clientId: created!.clientId,
      opportunityId: created!.opportunityId,
      organizationId: created!.organizationId,
      contactId: created!.contactId,
      currency: created!.currency,
      subtotalCents: Number(created!.subtotalCents),
      discountCents: Number(created!.discountCents),
      taxRateBps: created!.taxRateBps,
      taxCents: Number(created!.taxCents),
      totalCents: Number(created!.totalCents),
      validUntil: created!.validUntil,
      paymentSchedule: created!.paymentSchedule,
      scopeSummary: created!.scopeSummary,
      deliverables: Array.isArray(created!.deliverablesJson) ? created!.deliverablesJson : [],
      exclusions: Array.isArray(created!.exclusionsJson) ? created!.exclusionsJson : [],
      assumptions: Array.isArray(created!.assumptionsJson) ? created!.assumptionsJson : [],
      milestones: Array.isArray(created!.milestonesJson)
        ? (created!.milestonesJson as ProposalMilestoneInput[])
        : [],
      notes: created!.notes,
      serviceIds: Array.isArray(created!.serviceIds) ? created!.serviceIds : [],
      lineItems: insertedItems.map((li) => ({
        sortOrder: li.sortOrder,
        serviceId: li.serviceId,
        title: li.title,
        description: li.description,
        isOptional: li.isOptional,
        isSelected: li.isSelected,
        quantity: li.quantity,
        unitPriceCents: Number(li.unitPriceCents),
        lineTotalCents: Number(li.lineTotalCents),
      })),
    });

    const sha256Hash = computeCanonicalSnapshotSha256(snapshot);

    await tx.insert(proposalRevisions).values({
      proposalId: newId,
      versionNumber: 1,
      snapshotJson: snapshot as unknown as Record<string, unknown>,
      sha256Hash,
      isLocked: false,
      createdBy: input.actorUserId,
    });

    await tx.insert(proposalAuditLogs).values({
      proposalId: newId,
      actorUserId: input.actorUserId,
      action: "proposal.duplicated",
      fromStatus: "",
      toStatus: "Draft",
      details: `Duplicated from ${source.referenceCode}`,
    });

    await tx.insert(crmActivities).values({
      entityType: "proposal",
      entityId: newId,
      activityType: "proposal",
      summary: `Duplicated ${referenceCode} from ${source.referenceCode}`,
      metadata: {
        sourceProposalId: source.id,
        sourceReferenceCode: source.referenceCode,
        referenceCode,
      },
      actorUserId: input.actorUserId,
    });

    return {
      proposal: serializeProposal(created!),
      lineItems: insertedItems.map(serializeLineItem),
      sha256Hash,
    };
  });
}

export type ContractDraftPrefill = {
  proposalId: string;
  proposalRef: string;
  clientId: string | null;
  organizationId: string | null;
  contactId: string | null;
  linkedLeadId: string | null;
  title: string;
  scopeSummary: string;
  totalCents: number;
  contractAmountUsd: number;
  currency: string;
  paymentSchedule: string;
  recipientName: string;
  recipientEmail: string;
  recipientOrg: string;
  nonBindingSourceNotice: string;
};

/**
 * Manual handoff helper ONLY: reads an Accepted proposal and returns a prefill payload
 * for creating a separate Draft contract. Never auto-creates or auto-signs any contract.
 */
export async function prepareContractDraftFromProposal(
  proposalId: string,
  db: UnityDb = getDb(),
): Promise<ContractDraftPrefill> {
  const detail = await getProposalDetail(proposalId, db);
  if (!detail) {
    throw new Error("Proposal not found.");
  }
  if (detail.proposal.status !== "Accepted") {
    throw new Error("Only Accepted proposals can prepare a Contract Draft.");
  }

  return {
    proposalId: detail.proposal.id,
    proposalRef: detail.proposal.referenceCode,
    clientId: detail.proposal.clientId,
    organizationId: detail.proposal.organizationId,
    contactId: detail.proposal.contactId,
    linkedLeadId: detail.opportunity?.leadId ?? detail.client?.linkedLeadId ?? null,
    title: detail.proposal.title,
    scopeSummary: detail.proposal.scopeSummary,
    totalCents: detail.proposal.totalCents,
    contractAmountUsd: Math.round(detail.proposal.totalCents / 100),
    currency: detail.proposal.currency,
    paymentSchedule: detail.proposal.paymentSchedule,
    recipientName: detail.contact?.fullName || detail.client?.contactName || "",
    recipientEmail: detail.contact?.email || detail.client?.email || "",
    recipientOrg: detail.organization?.legalName || detail.client?.companyName || "",
    nonBindingSourceNotice: NON_BINDING_PROPOSAL_DISCLAIMER,
  };
}

export async function updateProposalPdfStorageMetadata(
  input: { proposalId: string; storageKey: string; pdfSha256: string },
  db: UnityDb = getDb(),
): Promise<void> {
  await db
    .update(proposals)
    .set({
      pdfStorageKey: input.storageKey,
      pdfSha256: input.pdfSha256,
    })
    .where(eq(proposals.id, input.proposalId));
}

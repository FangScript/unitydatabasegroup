import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { hasPermission, type Permission } from "./rbac";
import {
  computeProposalRevisionDiff,
  CreateProposalInputSchema,
  TransitionProposalInputSchema,
  UpdateProposalInputSchema,
  type ProposalJsonValue,
  type ProposalRevisionDiff,
  type ProposalRevisionSnapshot,
} from "./proposals";
import type {
  ProposalAuditLogRecord,
  ProposalLineItemRecord,
  ProposalRecord,
  ProposalRevisionRecord,
} from "@/db/repositories/proposals.repository";

const SESSION_COOKIE = "unity_admin_session";

function readCookieFromHeader(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function getSessionCookieToken(): string | undefined {
  const direct = typeof getCookie === "function" ? getCookie(SESSION_COOKIE) : undefined;
  if (direct) return direct;
  if (typeof getRequestHeader === "function") {
    return readCookieFromHeader(getRequestHeader("cookie"), SESSION_COOKIE);
  }
  return undefined;
}

async function requireProposalSession(permission: Permission) {
  const token = getSessionCookieToken();
  if (!token) throw new Error("Unauthorized");
  if (process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim()) {
    const { verifyDevSession } = await import("./dev-local-store.server");
    const email = verifyDevSession(token);
    if (!email) throw new Error("Unauthorized");
    if (!hasPermission("Super Admin", permission)) {
      throw new Error(`Forbidden: requires ${permission}`);
    }
    return {
      userId: "dev-admin",
      email,
      role: "Super Admin",
      isAuthorizedSignatory: false,
    };
  }
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(token);
  if (!session) throw new Error("Unauthorized");
  if (!hasPermission(session.role, permission)) {
    throw new Error(`Forbidden: requires ${permission}`);
  }
  return session;
}

export type MaskedProposalRecord = Omit<
  ProposalRecord,
  "subtotalCents" | "discountCents" | "taxCents" | "totalCents" | "milestonesJson"
> & {
  subtotalCents: number | null;
  discountCents: number | null;
  taxCents: number | null;
  totalCents: number | null;
  milestonesJson: Array<{
    title: string;
    targetDate?: string | undefined;
    percentage?: number | undefined;
    amountCents?: number | null | undefined;
    description?: string | undefined;
  }>;
};

export type MaskedProposalLineItemRecord = Omit<
  ProposalLineItemRecord,
  "unitPriceCents" | "lineTotalCents"
> & {
  unitPriceCents: number | null;
  lineTotalCents: number | null;
};

function maskProposalRecord(record: ProposalRecord, canViewValues: boolean): MaskedProposalRecord {
  if (canViewValues) {
    return {
      ...record,
      milestonesJson: record.milestonesJson.map((m) => ({
        title: m.title,
        targetDate: m.targetDate,
        percentage: m.percentage,
        amountCents: m.amountCents,
        description: m.description,
      })),
    };
  }
  return {
    ...record,
    subtotalCents: null,
    discountCents: null,
    taxCents: null,
    totalCents: null,
    milestonesJson: record.milestonesJson.map((m) => ({
      title: m.title,
      targetDate: m.targetDate,
      percentage: m.percentage,
      description: m.description,
      amountCents: m.amountCents !== undefined ? null : undefined,
    })),
  };
}

function maskLineItemRecord(
  item: ProposalLineItemRecord,
  canViewValues: boolean,
): MaskedProposalLineItemRecord {
  if (canViewValues) return item;
  return {
    ...item,
    unitPriceCents: null,
    lineTotalCents: null,
  };
}

function maskSnapshotMonetaryFields(
  snapshot: Record<string, ProposalJsonValue>,
  canViewValues: boolean,
): Record<string, ProposalJsonValue> {
  if (canViewValues) return snapshot;
  const rawLineItems = snapshot["lineItems"];
  const lineItems: ProposalJsonValue = Array.isArray(rawLineItems)
    ? rawLineItems.map((li) =>
        li && typeof li === "object" && !Array.isArray(li)
          ? {
              ...li,
              unitPriceCents: null,
              lineTotalCents: null,
            }
          : (li ?? null),
      )
    : (rawLineItems ?? []);
  const rawMilestones = snapshot["milestones"];
  const milestones: ProposalJsonValue = Array.isArray(rawMilestones)
    ? rawMilestones.map((m) =>
        m && typeof m === "object" && !Array.isArray(m) && "amountCents" in m
          ? { ...m, amountCents: null }
          : (m ?? null),
      )
    : (rawMilestones ?? []);
  return {
    ...snapshot,
    subtotalCents: null,
    discountCents: null,
    taxCents: null,
    totalCents: null,
    lineItems,
    milestones,
  };
}

function maskRevisionRecord(
  rev: ProposalRevisionRecord,
  canViewValues: boolean,
): ProposalRevisionRecord {
  if (canViewValues) return rev;
  return {
    ...rev,
    snapshotJson: maskSnapshotMonetaryFields(rev.snapshotJson, false),
  };
}

const ListProposalsSchema = z
  .object({
    status: z.string().trim().max(32).optional(),
    search: z.string().trim().max(200).optional(),
    clientId: z.string().trim().max(128).optional(),
    opportunityId: z.string().trim().max(128).optional(),
    limit: z.number().int().min(1).max(200).optional(),
    offset: z.number().int().min(0).max(100_000).optional(),
  })
  .optional();

export const getProposalsWorkspaceFn = createServerFn({ method: "GET" })
  .validator((data?: z.infer<typeof ListProposalsSchema>) => ListProposalsSchema.parse(data))
  .handler(async ({ data }) => {
    const session = await requireProposalSession("proposals:read");
    const canViewValues = hasPermission(session.role, "crm:view_values");
    const canWrite = hasPermission(session.role, "proposals:write");
    const canApprove = hasPermission(session.role, "proposals:approve");
    const canSend = hasPermission(session.role, "proposals:send");
    const canPrepareContract = hasPermission(session.role, "contracts:prepare");

    if (process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim()) {
      return {
        ok: true,
        permissions: {
          canViewValues,
          canWrite,
          canApprove,
          canSend,
          canPrepareContract,
        },
        items: [] as MaskedProposalRecord[],
        total: 0,
        lookups: {
          clients: [],
          organizations: [],
          contacts: [],
          opportunities: [],
          services: [],
        },
      };
    }

    const { listProposals } = await import("../db/repositories/proposals.repository");
    const listFilters: {
      status?: string;
      search?: string;
      clientId?: string;
      opportunityId?: string;
      limit?: number;
      offset?: number;
    } = {};
    if (data?.status !== undefined) listFilters.status = data.status;
    if (data?.search !== undefined) listFilters.search = data.search;
    if (data?.clientId !== undefined) listFilters.clientId = data.clientId;
    if (data?.opportunityId !== undefined) listFilters.opportunityId = data.opportunityId;
    if (data?.limit !== undefined) listFilters.limit = data.limit;
    if (data?.offset !== undefined) listFilters.offset = data.offset;
    const res = await listProposals(listFilters);

    return {
      ok: true,
      permissions: {
        canViewValues,
        canWrite,
        canApprove,
        canSend,
        canPrepareContract,
      },
      items: res.items.map((item) => ({
        ...maskProposalRecord(item, canViewValues),
        clientName: item.clientName,
        organizationName: item.organizationName,
        contactName: item.contactName,
        opportunityTitle: item.opportunityTitle,
      })),
      total: res.total,
      lookups: {
        ...res.lookups,
        opportunities: res.lookups.opportunities.map((o) => ({
          ...o,
          valueCents: canViewValues && o.valueCents !== null ? Number(o.valueCents) : null,
        })),
      },
    };
  });

export const getProposalDetailFn = createServerFn({ method: "GET" })
  .validator((data: { proposalId: string }) =>
    z.object({ proposalId: z.string().trim().min(1).max(128) }).parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireProposalSession("proposals:read");
    const canViewValues = hasPermission(session.role, "crm:view_values");

    const { getProposalDetail } = await import("../db/repositories/proposals.repository");
    const detail = await getProposalDetail(data.proposalId);
    if (!detail) throw new Error("Proposal not found.");

    return {
      ok: true,
      canViewValues,
      detail: {
        proposal: maskProposalRecord(detail.proposal, canViewValues),
        lineItems: detail.lineItems.map((li) => maskLineItemRecord(li, canViewValues)),
        revisions: detail.revisions.map((r) => maskRevisionRecord(r, canViewValues)),
        auditLogs: detail.auditLogs as ProposalAuditLogRecord[],
        client: detail.client,
        organization: detail.organization,
        contact: detail.contact,
        opportunity: detail.opportunity
          ? {
              ...detail.opportunity,
              valueCents: canViewValues ? detail.opportunity.valueCents : null,
            }
          : null,
      },
    };
  });

export const createProposalFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof CreateProposalInputSchema>) =>
    CreateProposalInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireProposalSession("proposals:write");
    const { createProposal } = await import("../db/repositories/proposals.repository");
    const res = await createProposal({ ...data, actorUserId: session.userId });
    return { ok: true, ...res };
  });

export const updateProposalFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof UpdateProposalInputSchema>) =>
    UpdateProposalInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireProposalSession("proposals:write");
    const { updateProposal } = await import("../db/repositories/proposals.repository");
    const res = await updateProposal({ ...data, actorUserId: session.userId });
    return { ok: true, ...res };
  });

export const transitionProposalFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof TransitionProposalInputSchema>) =>
    TransitionProposalInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const requiredPermission: Permission =
      data.toStatus === "Approved"
        ? "proposals:approve"
        : data.toStatus === "Sent"
          ? "proposals:send"
          : "proposals:write";
    const session = await requireProposalSession(requiredPermission);
    const { transitionProposalStatus } = await import("../db/repositories/proposals.repository");
    const res = await transitionProposalStatus({
      proposalId: data.proposalId,
      toStatus: data.toStatus,
      expectedVersion: data.expectedVersion,
      actorUserId: session.userId,
      notes: data.notes,
    });
    return { ok: true, ...res };
  });

export const cloneProposalRevisionFn = createServerFn({ method: "POST" })
  .validator((data: { proposalId: string; expectedVersion: number; notes?: string }) =>
    z
      .object({
        proposalId: z.string().trim().min(1).max(128),
        expectedVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
        notes: z.string().trim().max(1000).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireProposalSession("proposals:write");
    const { createProposalRevision } = await import("../db/repositories/proposals.repository");
    const res = await createProposalRevision({
      proposalId: data.proposalId,
      expectedVersion: data.expectedVersion,
      actorUserId: session.userId,
      ...(data.notes !== undefined ? { notes: data.notes } : {}),
    });
    return { ok: true, ...res };
  });

export const duplicateProposalFn = createServerFn({ method: "POST" })
  .validator((data: { proposalId: string }) =>
    z.object({ proposalId: z.string().trim().min(1).max(128) }).parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireProposalSession("proposals:write");
    const { duplicateProposal } = await import("../db/repositories/proposals.repository");
    const res = await duplicateProposal({
      proposalId: data.proposalId,
      actorUserId: session.userId,
    });
    return { ok: true, ...res };
  });

export const prepareContractFromProposalFn = createServerFn({ method: "POST" })
  .validator((data: { proposalId: string }) =>
    z.object({ proposalId: z.string().trim().min(1).max(128) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireProposalSession("proposals:read");
    await requireProposalSession("contracts:prepare");
    const { prepareContractDraftFromProposal } =
      await import("../db/repositories/proposals.repository");
    const prefill = await prepareContractDraftFromProposal(data.proposalId);
    return { ok: true, prefill };
  });

export const compareProposalRevisionsFn = createServerFn({ method: "GET" })
  .validator((data: { proposalId: string; fromVersion: number; toVersion: number }) =>
    z
      .object({
        proposalId: z.string().trim().min(1).max(128),
        fromVersion: z.number().int().min(1),
        toVersion: z.number().int().min(1),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireProposalSession("proposals:read");
    const canViewValues = hasPermission(session.role, "crm:view_values");
    const { getProposalDetail } = await import("../db/repositories/proposals.repository");
    const detail = await getProposalDetail(data.proposalId);
    if (!detail) throw new Error("Proposal not found.");

    const fromRev = detail.revisions.find((r) => r.versionNumber === data.fromVersion);
    const toRev = detail.revisions.find((r) => r.versionNumber === data.toVersion);
    if (!fromRev || !toRev) {
      throw new Error("Requested proposal revisions were not found.");
    }

    const fromSnap = maskSnapshotMonetaryFields(
      fromRev.snapshotJson,
      canViewValues,
    ) as unknown as Partial<ProposalRevisionSnapshot>;
    const toSnap = maskSnapshotMonetaryFields(
      toRev.snapshotJson,
      canViewValues,
    ) as unknown as Partial<ProposalRevisionSnapshot>;

    const diff: ProposalRevisionDiff = computeProposalRevisionDiff(fromSnap, toSnap);
    return { ok: true, diff };
  });

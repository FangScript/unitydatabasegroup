import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { canApproveOrSignContracts, hasPermission, type Permission } from "./rbac";
import type { ContractCategory, ContractPartyInput, ContractStatus } from "./contracts";

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

async function requireContractSession(permission: Permission) {
  const token = readCookie(getRequestHeader("cookie"), "unity_admin_session");
  if (!token) throw new Error("Unauthorized");
  const isDevLocal =
    process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
  if (isDevLocal) {
    const { verifyDevSession } = await import("./dev-local-store.server");
    const email = verifyDevSession(token);
    if (!email) throw new Error("Unauthorized");
    // Never auto-grant signatory authority even in local dev mode.
    const session = {
      userId: "dev-admin",
      email,
      role: "Super Admin",
      isAuthorizedSignatory: false,
    };
    if (
      (permission === "contracts:approve" || permission === "contracts:sign") &&
      !canApproveOrSignContracts(session.role, session.isAuthorizedSignatory, permission)
    ) {
      throw new Error(`Forbidden: requires ${permission} and is_authorized_signatory = true`);
    }
    return session;
  }
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(token);
  if (!session) throw new Error("Unauthorized");
  if (permission === "contracts:approve" || permission === "contracts:sign") {
    if (!canApproveOrSignContracts(session.role, session.isAuthorizedSignatory, permission)) {
      throw new Error(
        `Forbidden: requires ${permission} and explicit authorized signatory status (is_authorized_signatory = true)`,
      );
    }
    return session;
  }
  if (!hasPermission(session.role, permission)) {
    throw new Error(`Forbidden: requires ${permission}`);
  }
  return session;
}

export const getContractsWorkspaceFn = createServerFn({ method: "GET" }).handler(async () => {
  const session = await requireContractSession("contracts:read");
  const { getEsignAdapter, getEsignProviderComparison } = await import("../server/esign/adapter");
  const { provider, enabled } = getEsignAdapter();
  const isDevLocal =
    process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
  const canApprove = canApproveOrSignContracts(
    session.role,
    session.isAuthorizedSignatory,
    "contracts:approve",
  );
  const canSign = canApproveOrSignContracts(
    session.role,
    session.isAuthorizedSignatory,
    "contracts:sign",
  );

  if (isDevLocal) {
    const { STARTER_CONTRACT_TEMPLATES } = await import("./contracts");
    return {
      ok: true,
      role: session.role,
      isAuthorizedSignatory: session.isAuthorizedSignatory,
      canApprove,
      canSign,
      esign: { provider, enabled },
      providers: getEsignProviderComparison(),
      templates: STARTER_CONTRACT_TEMPLATES.map((t) => ({
        ...t,
        version: 1,
        approvalStatus: "Draft",
      })),
      clients: [],
      contracts: [],
      acceptedProposals: [],
    };
  }

  const { listAcceptedProposalsForPrefill, listClients, listContracts, listContractTemplates } =
    await import("../db/repositories/contracts.repository");
  const [templates, clients, contracts, acceptedProposals] = await Promise.all([
    listContractTemplates(),
    listClients(),
    listContracts(),
    listAcceptedProposalsForPrefill(),
  ]);

  return {
    ok: true,
    role: session.role,
    isAuthorizedSignatory: session.isAuthorizedSignatory,
    canApprove,
    canSign,
    esign: { provider, enabled },
    providers: getEsignProviderComparison(),
    templates,
    clients,
    contracts,
    acceptedProposals,
  };
});

export const getContractDetailFn = createServerFn({ method: "GET" })
  .validator((data: { contractId: string }) => data)
  .handler(async ({ data }) => {
    await requireContractSession("contracts:read");
    const { getContractDetail } = await import("../db/repositories/contracts.repository");
    const detail = await getContractDetail(data.contractId);
    if (!detail) throw new Error("Contract not found.");
    return { ok: true, detail };
  });

export const getProposalPrefillFn = createServerFn({ method: "GET" })
  .validator((data: { proposalId: string }) => data)
  .handler(async ({ data }) => {
    await requireContractSession("contracts:prepare");
    const proposalId = data.proposalId?.trim();
    if (!proposalId) throw new Error("Proposal ID is required.");
    const { getProposalPrefillData } = await import("../db/repositories/contracts.repository");
    const prefill = await getProposalPrefillData(proposalId);
    return { ok: true, prefill };
  });

export const createContractDraftFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      templateId: string;
      proposalId?: string | null;
      clientId?: string | null;
      linkedLeadId?: string | null;
      title: string;
      category: ContractCategory;
      contractAmountUsd?: number | null;
      paymentTerms?: string;
      startDate?: string;
      recipientName: string;
      recipientEmail: string;
      recipientOrg: string;
      parties?: ContractPartyInput[];
      placeholders: Record<string, string>;
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireContractSession("contracts:prepare");
    if (!data.title.trim()) throw new Error("Contract title is required.");
    if (
      (!data.parties || data.parties.length === 0) &&
      (!data.recipientName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.recipientEmail))
    ) {
      throw new Error("Valid recipient name and email are required.");
    }
    const { createContractDraft } = await import("../db/repositories/contracts.repository");
    const res = await createContractDraft({
      ...data,
      actorUserId: session.userId,
    });
    return { ok: true, ...res };
  });

export const updateContractDraftFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      contractId: string;
      title?: string;
      contractAmountUsd?: number | null;
      paymentTerms?: string;
      startDate?: string;
      placeholders?: Record<string, string>;
      renderedTextOverride?: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireContractSession("contracts:prepare");
    const { updateContractDraftVersion } = await import("../db/repositories/contracts.repository");
    const res = await updateContractDraftVersion({
      ...data,
      actorUserId: session.userId,
    });
    return { ok: true, ...res };
  });

export const createContractAmendmentFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      contractId: string;
      title?: string;
      contractAmountUsd?: number | null;
      paymentTerms?: string;
      startDate?: string;
      placeholders?: Record<string, string>;
      renderedTextOverride?: string;
      amendmentNotes?: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireContractSession("contracts:prepare");
    const { createContractAmendmentVersion } =
      await import("../db/repositories/contracts.repository");
    const res = await createContractAmendmentVersion({
      ...data,
      actorUserId: session.userId,
    });
    return { ok: true, ...res };
  });

export const saveContractPartiesFn = createServerFn({ method: "POST" })
  .validator((data: { contractId: string; parties: ContractPartyInput[] }) => data)
  .handler(async ({ data }) => {
    const session = await requireContractSession("contracts:prepare");
    const { saveContractParties } = await import("../db/repositories/contracts.repository");
    const parties = await saveContractParties({
      contractId: data.contractId,
      parties: data.parties,
      actorUserId: session.userId,
    });
    return { ok: true, parties };
  });

export const inspectContractEvidenceFn = createServerFn({ method: "GET" })
  .validator((data: { contractId: string }) => data)
  .handler(async ({ data }) => {
    await requireContractSession("contracts:read");
    const { inspectContractEvidence } = await import("../db/repositories/contracts.repository");
    const evidence = await inspectContractEvidence(data.contractId);
    if (!evidence) throw new Error("Contract not found.");
    return { ok: true, evidence };
  });

export const saveContractTemplateFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      id?: string;
      name: string;
      category: ContractCategory;
      description: string;
      bodyText: string;
      approvalStatus?: "Draft" | "Approved" | "Archived";
    }) => data,
  )
  .handler(async ({ data }) => {
    const perm: Permission =
      data.approvalStatus === "Approved" ? "contracts:approve" : "contracts:prepare";
    const session = await requireContractSession(perm);
    if (!data.name.trim() || !data.bodyText.trim()) {
      throw new Error("Template name and body are required.");
    }
    const { upsertContractTemplate } = await import("../db/repositories/contracts.repository");
    const res = await upsertContractTemplate({
      ...data,
      actorUserId: session.userId,
    });
    return { ok: true, ...res };
  });

export const transitionContractFn = createServerFn({ method: "POST" })
  .validator((data: { contractId: string; toStatus: ContractStatus; notes?: string }) => data)
  .handler(async ({ data }) => {
    const requiresApprover = data.toStatus === "Approved" || data.toStatus === "Sent";
    const session = await requireContractSession(
      requiresApprover ? "contracts:approve" : "contracts:prepare",
    );
    if (data.toStatus === "Signed") {
      throw new Error(
        "Direct manual signing is disabled. Contracts may only transition to Signed via verified e-signature provider events.",
      );
    }
    if (data.toStatus === "Sent") {
      throw Error("Send approved hiring agreements through Recruitment.");
    }
    const { transitionContractStatus } = await import("../db/repositories/contracts.repository");
    await transitionContractStatus({
      contractId: data.contractId,
      toStatus: data.toStatus,
      actorUserId: session.userId,
      actorRole: session.role,
      notes: data.notes ?? "",
    });
    return { ok: true };
  });

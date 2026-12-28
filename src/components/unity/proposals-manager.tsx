import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  Archive,
  ArrowRightLeft,
  Briefcase,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  FilePlus2,
  FileSignature,
  GitBranch,
  History,
  Lock,
  Plus,
  Receipt,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { createInvoiceFromSourceFn } from "@/lib/finance-admin";
import { assistProposalDraftFn } from "@/lib/internal-ai";
import { createProjectFromSourceFn } from "@/lib/projects-admin";
import { hasPermission } from "@/lib/rbac";
import {
  canTransitionProposal,
  computeProposalTotals,
  formatProposalMoneyCents,
  isImmutableProposalStatus,
  NON_BINDING_PROPOSAL_DISCLAIMER,
  PROPOSAL_CURRENCIES,
  PROPOSAL_STATUSES,
  type ProposalCurrency,
  type ProposalMilestoneInput,
  type ProposalRevisionDiff,
  type ProposalStatus,
} from "@/lib/proposals";
import {
  cloneProposalRevisionFn,
  compareProposalRevisionsFn,
  createProposalFn,
  duplicateProposalFn,
  getProposalDetailFn,
  getProposalsWorkspaceFn,
  prepareContractFromProposalFn,
  transitionProposalFn,
  updateProposalFn,
} from "@/lib/proposals-admin";
import {
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminPageHeader,
  AdminStatusBadge,
} from "./admin-ui";
import { useDemo } from "./demo-context";

type WorkspaceData = Awaited<ReturnType<typeof getProposalsWorkspaceFn>>;
type DetailData = Awaited<ReturnType<typeof getProposalDetailFn>>["detail"];

type EditableLineItem = {
  id?: string;
  serviceId: string | null;
  title: string;
  description: string;
  isOptional: boolean;
  isSelected: boolean;
  quantity: number;
  unitPriceInput: string; // major currency string e.g. "1250.00"
};

type EditableMilestone = {
  title: string;
  targetDate: string;
  percentage: string;
  amountInput: string;
  description: string;
};

type ProposalFormState = {
  title: string;
  clientId: string;
  opportunityId: string;
  organizationId: string;
  contactId: string;
  currency: ProposalCurrency;
  discountInput: string;
  taxRatePercentInput: string;
  validUntil: string;
  paymentSchedule: string;
  scopeSummary: string;
  deliverablesText: string;
  assumptionsText: string;
  exclusionsText: string;
  notes: string;
  milestones: EditableMilestone[];
  lineItems: EditableLineItem[];
};

function centsToMajorInput(cents: number | null | undefined): string {
  if (typeof cents !== "number" || !Number.isFinite(cents)) return "0.00";
  return (cents / 100).toFixed(2);
}

function majorInputToCents(input: string): number {
  const num = Number(input.trim() || "0");
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

function percentInputToBps(input: string): number {
  const num = Number(input.trim() || "0");
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

function linesToArray(text: string): string[] {
  return text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

function statusBadgeTone(status: string): "default" | "success" | "warning" | "danger" {
  if (status === "Accepted" || status === "Approved") return "success";
  if (status === "In Review" || status === "Sent") return "warning";
  if (status === "Declined" || status === "Expired") return "danger";
  return "default";
}

function createEmptyForm(initialClientId = "", initialOpportunityId = ""): ProposalFormState {
  return {
    title: "",
    clientId: initialClientId,
    opportunityId: initialOpportunityId,
    organizationId: "",
    contactId: "",
    currency: "USD",
    discountInput: "0.00",
    taxRatePercentInput: "0",
    validUntil: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
    paymentSchedule: "50% upon engagement kickoff, 50% upon final milestone delivery",
    scopeSummary: "",
    deliverablesText: "",
    assumptionsText: "",
    exclusionsText: "",
    notes: "",
    milestones: [],
    lineItems: [
      {
        serviceId: null,
        title: "Database Architecture & Engineering",
        description: "",
        isOptional: false,
        isSelected: true,
        quantity: 1,
        unitPriceInput: "2500.00",
      },
    ],
  };
}

export type ProposalsManagerProps = {
  initialOpportunityId?: string;
  initialClientId?: string;
  initialCreateOpen?: boolean;
  prefillTrigger?: number;
};

export function ProposalsManager({
  initialOpportunityId = "",
  initialClientId = "",
  initialCreateOpen = false,
  prefillTrigger = 0,
}: ProposalsManagerProps) {
  const navigate = useNavigate();
  const { adminRole } = useDemo();
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailData | null>(null);
  const [detailTab, setDetailTab] = useState<"editor" | "compare" | "audit">("editor");
  const [isCreating, setIsCreating] = useState(
    initialCreateOpen || Boolean(initialOpportunityId) || Boolean(initialClientId),
  );
  const [submitting, setSubmitting] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [handoffBusy, setHandoffBusy] = useState<"project" | "invoice" | null>(null);
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);
  const [selectedServiceToAdd, setSelectedServiceToAdd] = useState("");
  const [createdProjectBanner, setCreatedProjectBanner] = useState<{
    id: string;
    referenceCode: string;
    name: string;
    createdMilestonesCount: number;
  } | null>(null);
  const [createdInvoiceBanner, setCreatedInvoiceBanner] = useState<{
    id: string;
    referenceCode: string;
    title: string;
  } | null>(null);

  // Revision comparison state
  const [compareFromVer, setCompareFromVer] = useState<number>(1);
  const [compareToVer, setCompareToVer] = useState<number>(1);
  const [revisionDiff, setRevisionDiff] = useState<ProposalRevisionDiff | null>(null);

  // Contract prefill preview modal/panel
  const [contractPrefill, setContractPrefill] = useState<
    Awaited<ReturnType<typeof prepareContractFromProposalFn>>["prefill"] | null
  >(null);

  const [form, setForm] = useState<ProposalFormState>(() =>
    createEmptyForm(initialClientId, initialOpportunityId),
  );
  const lastPrefillSigRef = useRef<string>("");

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getProposalsWorkspaceFn({
        data: {
          ...(statusFilter !== "All" ? { status: statusFilter } : {}),
          ...(searchQuery.trim() ? { search: searchQuery.trim() } : {}),
        },
      });
      setWorkspace(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load proposals.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery]);

  const loadDetail = useCallback(async (proposalId: string) => {
    setSelectedId(proposalId);
    setIsCreating(false);
    setConflictBanner(null);
    setContractPrefill(null);
    setCreatedProjectBanner(null);
    setCreatedInvoiceBanner(null);
    try {
      const res = await getProposalDetailFn({ data: { proposalId } });
      const d = res.detail;
      setDetail(d);
      setForm({
        title: d.proposal.title,
        clientId: d.proposal.clientId ?? "",
        opportunityId: d.proposal.opportunityId ?? "",
        organizationId: d.proposal.organizationId ?? "",
        contactId: d.proposal.contactId ?? "",
        currency: (PROPOSAL_CURRENCIES.includes(d.proposal.currency as ProposalCurrency)
          ? d.proposal.currency
          : "USD") as ProposalCurrency,
        discountInput: centsToMajorInput(d.proposal.discountCents),
        taxRatePercentInput: (d.proposal.taxRateBps / 100).toString(),
        validUntil: d.proposal.validUntil,
        paymentSchedule: d.proposal.paymentSchedule,
        scopeSummary: d.proposal.scopeSummary,
        deliverablesText: d.proposal.deliverablesJson.join("\n"),
        assumptionsText: d.proposal.assumptionsJson.join("\n"),
        exclusionsText: d.proposal.exclusionsJson.join("\n"),
        notes: d.proposal.notes,
        milestones: d.proposal.milestonesJson.map((m) => ({
          title: m.title,
          targetDate: m.targetDate ?? "",
          percentage: typeof m.percentage === "number" ? String(m.percentage) : "",
          amountInput: typeof m.amountCents === "number" ? centsToMajorInput(m.amountCents) : "",
          description: m.description ?? "",
        })),
        lineItems: d.lineItems.map((li) => ({
          id: li.id,
          serviceId: li.serviceId,
          title: li.title,
          description: li.description,
          isOptional: li.isOptional,
          isSelected: li.isSelected,
          quantity: li.quantity,
          unitPriceInput: centsToMajorInput(li.unitPriceCents),
        })),
      });
      if (d.revisions.length >= 2) {
        const sorted = [...d.revisions].sort((a, b) => a.versionNumber - b.versionNumber);
        setCompareFromVer(sorted[sorted.length - 2]!.versionNumber);
        setCompareToVer(sorted[sorted.length - 1]!.versionNumber);
      } else if (d.revisions.length === 1) {
        setCompareFromVer(d.revisions[0]!.versionNumber);
        setCompareToVer(d.revisions[0]!.versionNumber);
      }
      setRevisionDiff(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load proposal detail.");
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // Sync reactive prefill when launched from an Opportunity or Client
  useEffect(() => {
    const hasPrefill = Boolean(initialOpportunityId || initialClientId || initialCreateOpen);
    if (!hasPrefill) return;
    const sig = `${prefillTrigger}:${initialOpportunityId}:${initialClientId}:${initialCreateOpen ? 1 : 0}`;
    const isNewTrigger = lastPrefillSigRef.current !== sig;

    if (isNewTrigger) {
      lastPrefillSigRef.current = sig;
      setDetail(null);
      setSelectedId(null);
      setIsCreating(true);
      setConflictBanner(null);
      setContractPrefill(null);
      setDetailTab("editor");
    } else if (!isCreating || detail) {
      return;
    }

    const opp = initialOpportunityId
      ? workspace?.lookups.opportunities.find((o) => o.id === initialOpportunityId)
      : undefined;
    const resolvedClientId = initialClientId || opp?.clientId || "";
    const cli = resolvedClientId
      ? workspace?.lookups.clients.find((c) => c.id === resolvedClientId)
      : undefined;

    if (isNewTrigger) {
      const base = createEmptyForm(resolvedClientId, initialOpportunityId);
      setForm({
        ...base,
        organizationId: opp?.organizationId || cli?.organizationId || "",
        contactId: opp?.contactId || "",
        title: opp
          ? `${opp.title} — Commercial Proposal`
          : cli
            ? `${cli.companyName} — Commercial Proposal`
            : "",
      });
    } else if (workspace) {
      setForm((prev) => ({
        ...prev,
        opportunityId: prev.opportunityId || initialOpportunityId,
        clientId: prev.clientId || resolvedClientId,
        organizationId: prev.organizationId || opp?.organizationId || cli?.organizationId || "",
        contactId: prev.contactId || opp?.contactId || "",
        title:
          prev.title ||
          (opp
            ? `${opp.title} — Commercial Proposal`
            : cli
              ? `${cli.companyName} — Commercial Proposal`
              : ""),
      }));
    }
  }, [
    initialOpportunityId,
    initialClientId,
    initialCreateOpen,
    prefillTrigger,
    workspace,
    isCreating,
    detail,
  ]);

  const canViewValues = workspace?.permissions.canViewValues ?? false;
  const canWrite = workspace?.permissions.canWrite ?? false;
  const canApprove = workspace?.permissions.canApprove ?? false;
  const canSend = workspace?.permissions.canSend ?? false;
  const canPrepareContract = workspace?.permissions.canPrepareContract ?? false;
  const canCreateProject = hasPermission(adminRole, "projects:write");
  const canCreateInvoice =
    hasPermission(adminRole, "finance:read") && hasPermission(adminRole, "crm:view_values");

  const isLocked = detail ? isImmutableProposalStatus(detail.proposal.status) : false;
  const isReadOnly = !canWrite || (Boolean(detail) && isLocked && !isCreating);

  const liveTotals = useMemo(() => {
    if (!canViewValues && detail && !isCreating) {
      return null;
    }
    try {
      const items = form.lineItems.map((li) => ({
        quantity: Math.max(1, Math.floor(Number(li.quantity) || 1)),
        unitPriceCents: majorInputToCents(li.unitPriceInput),
        isOptional: li.isOptional,
        isSelected: li.isSelected,
      }));
      return computeProposalTotals({
        lineItems: items,
        discountCents: majorInputToCents(form.discountInput),
        taxRateBps: percentInputToBps(form.taxRatePercentInput),
      });
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : "Invalid totals",
      };
    }
  }, [
    canViewValues,
    detail,
    isCreating,
    form.lineItems,
    form.discountInput,
    form.taxRatePercentInput,
  ]);

  function handleOpportunityChange(oppId: string) {
    const opp = workspace?.lookups.opportunities.find((o) => o.id === oppId);
    setForm((prev) => ({
      ...prev,
      opportunityId: oppId,
      clientId: opp?.clientId || prev.clientId,
      organizationId: opp?.organizationId || prev.organizationId,
      contactId: opp?.contactId || prev.contactId,
      title: prev.title || (opp ? `${opp.title} — Commercial Proposal` : ""),
    }));
  }

  function handleClientChange(clientId: string) {
    const cli = workspace?.lookups.clients.find((c) => c.id === clientId);
    setForm((prev) => ({
      ...prev,
      clientId,
      organizationId: cli?.organizationId || prev.organizationId,
    }));
  }

  function addServiceLineItem() {
    if (!selectedServiceToAdd) return;
    const svc = workspace?.lookups.services.find((s) => s.id === selectedServiceToAdd);
    if (!svc) return;
    setForm((prev) => ({
      ...prev,
      lineItems: [
        ...prev.lineItems,
        {
          serviceId: svc.id,
          title: svc.title,
          description: svc.category ? `${svc.category} service engagement` : "",
          isOptional: false,
          isSelected: true,
          quantity: 1,
          unitPriceInput: "2500.00",
        },
      ],
    }));
    setSelectedServiceToAdd("");
  }

  function buildPayloadFromForm() {
    const milestones: ProposalMilestoneInput[] = form.milestones
      .filter((m) => m.title.trim())
      .map((m) => ({
        title: m.title.trim(),
        targetDate: m.targetDate.trim(),
        ...(m.percentage.trim() ? { percentage: Number(m.percentage) } : {}),
        ...(m.amountInput.trim() ? { amountCents: majorInputToCents(m.amountInput) } : {}),
        description: m.description.trim(),
      }));

    return {
      title: form.title.trim(),
      clientId: form.clientId || null,
      opportunityId: form.opportunityId || null,
      organizationId: form.organizationId || null,
      contactId: form.contactId || null,
      currency: form.currency,
      discountCents: majorInputToCents(form.discountInput),
      taxRateBps: percentInputToBps(form.taxRatePercentInput),
      validUntil: form.validUntil.trim(),
      paymentSchedule: form.paymentSchedule.trim(),
      scopeSummary: form.scopeSummary.trim(),
      deliverables: linesToArray(form.deliverablesText),
      assumptions: linesToArray(form.assumptionsText),
      exclusions: linesToArray(form.exclusionsText),
      milestones,
      notes: form.notes.trim(),
      lineItems: form.lineItems.map((li, idx) => ({
        sortOrder: idx,
        serviceId: li.serviceId || null,
        title: li.title.trim(),
        description: li.description.trim(),
        isOptional: li.isOptional,
        isSelected: li.isSelected,
        quantity: Math.max(1, Math.floor(Number(li.quantity) || 1)),
        unitPriceCents: majorInputToCents(li.unitPriceInput),
      })),
    };
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canWrite) return;
    setSubmitting(true);
    setConflictBanner(null);
    try {
      const payload = buildPayloadFromForm();
      if (isCreating || !detail) {
        const res = await createProposalFn({ data: payload });
        toast.success(`Created proposal ${res.proposal.referenceCode}.`);
        await loadWorkspace();
        await loadDetail(res.proposal.id);
      } else {
        const res = await updateProposalFn({
          data: {
            ...payload,
            proposalId: detail.proposal.id,
            expectedVersion: detail.proposal.version,
          },
        });
        toast.success(`Saved ${res.proposal.referenceCode} v${res.proposal.currentVersion}.`);
        await loadWorkspace();
        await loadDetail(detail.proposal.id);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save proposal.";
      if (/version conflict/i.test(msg)) {
        setConflictBanner(msg);
      }
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTransition(toStatus: ProposalStatus) {
    if (!detail) return;
    setSubmitting(true);
    setConflictBanner(null);
    try {
      await transitionProposalFn({
        data: {
          proposalId: detail.proposal.id,
          toStatus,
          expectedVersion: detail.proposal.version,
        },
      });
      toast.success(`Proposal moved to ${toStatus}.`);
      await loadWorkspace();
      await loadDetail(detail.proposal.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update proposal status.";
      if (/version conflict/i.test(msg)) {
        setConflictBanner(msg);
      }
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCloneRevision() {
    if (!detail) return;
    setSubmitting(true);
    setConflictBanner(null);
    try {
      const res = await cloneProposalRevisionFn({
        data: {
          proposalId: detail.proposal.id,
          expectedVersion: detail.proposal.version,
        },
      });
      toast.success(
        `Cloned ${res.proposal.referenceCode} revision v${res.proposal.currentVersion} as Draft.`,
      );
      await loadWorkspace();
      await loadDetail(detail.proposal.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to clone revision.";
      if (/version conflict/i.test(msg)) {
        setConflictBanner(msg);
      }
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDuplicate() {
    if (!detail) return;
    setSubmitting(true);
    try {
      const res = await duplicateProposalFn({ data: { proposalId: detail.proposal.id } });
      toast.success(`Duplicated as ${res.proposal.referenceCode}.`);
      await loadWorkspace();
      await loadDetail(res.proposal.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to duplicate proposal.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCompareRevisions() {
    if (!detail) return;
    try {
      const res = await compareProposalRevisionsFn({
        data: {
          proposalId: detail.proposal.id,
          fromVersion: compareFromVer,
          toVersion: compareToVer,
        },
      });
      setRevisionDiff(res.diff);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to compare revisions.");
    }
  }

  async function handlePrepareContract() {
    if (!detail) return;
    try {
      const res = await prepareContractFromProposalFn({
        data: { proposalId: detail.proposal.id },
      });
      setContractPrefill(res.prefill);
      toast.success(`Prepared contract draft prefill from ${res.prefill.proposalRef}.`);
      await navigate({
        to: "/admin/contracts",
        search: { proposalId: detail.proposal.id },
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to prepare contract draft.");
    }
  }

  async function handleAiDraftAssist() {
    setAiBusy(true);
    try {
      const res = await assistProposalDraftFn({
        data: {
          ...(form.opportunityId ? { opportunityId: form.opportunityId } : {}),
          ...(form.title.trim() ? { title: form.title.trim() } : {}),
        },
      });
      const bullets = res.draft.scopeBullets.map((b) => `- ${b}`).join("\n");
      const nextSummary = bullets
        ? `${res.draft.executiveSummary}\n\nScope Highlights:\n${bullets}`
        : res.draft.executiveSummary;
      setForm((prev) => ({
        ...prev,
        scopeSummary: nextSummary,
        deliverablesText: res.draft.deliverables.join("\n"),
      }));
      toast.success(
        `Drafted summary & deliverables (${res.draft.mode} mode). Review before saving.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to draft proposal summary.");
    } finally {
      setAiBusy(false);
    }
  }

  async function handleCreateProjectFromProposal() {
    if (!detail) return;
    setHandoffBusy("project");
    try {
      const res = await createProjectFromSourceFn({
        data: {
          sourceType: "proposal",
          sourceId: detail.proposal.id,
        },
      });
      setCreatedProjectBanner({
        id: res.project.id,
        referenceCode: res.project.referenceCode,
        name: res.project.name,
        createdMilestonesCount: res.createdMilestonesCount,
      });
      toast.success(
        `Created project ${res.project.referenceCode} (${res.createdMilestonesCount} milestone(s)).`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create project from proposal.");
    } finally {
      setHandoffBusy(null);
    }
  }

  async function handleCreateInvoiceFromProposal() {
    if (!detail) return;
    setHandoffBusy("invoice");
    try {
      const res = await createInvoiceFromSourceFn({
        data: {
          sourceType: "proposal",
          sourceId: detail.proposal.id,
        },
      });
      setCreatedInvoiceBanner({
        id: res.invoice.id,
        referenceCode: res.invoice.referenceCode,
        title: res.invoice.title,
      });
      toast.success(`Created draft invoice ${res.invoice.referenceCode}.`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to create draft invoice from proposal.",
      );
    } finally {
      setHandoffBusy(null);
    }
  }

  function startNewProposal() {
    setDetail(null);
    setSelectedId(null);
    setIsCreating(true);
    setConflictBanner(null);
    setContractPrefill(null);
    setCreatedProjectBanner(null);
    setCreatedInvoiceBanner(null);
    setDetailTab("editor");
    setForm(createEmptyForm(initialClientId, initialOpportunityId));
  }

  return (
    <div className="space-y-4">
      <AdminPageHeader
        eyebrow="Commercial Quotations"
        title="Proposals & Quotations"
        description="Versioned commercial proposals linked to CRM opportunities, clients, and Unity service lines."
        actions={
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <AdminButton variant="secondary" type="button" onClick={() => void loadWorkspace()}>
              <RefreshCw size={15} /> Refresh
            </AdminButton>
            {canWrite && (
              <AdminButton variant="primary" type="button" onClick={startNewProposal}>
                <Plus size={15} /> New Proposal
              </AdminButton>
            )}
          </div>
        }
      />

      {/* Explicit Non-Binding Commercial Disclaimer */}
      <div
        role="note"
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.65rem",
          padding: "0.75rem 1rem",
          borderRadius: "10px",
          background: "#fef3c7",
          border: "1px solid #f59e0b",
          color: "#78350f",
          fontSize: "0.86rem",
          fontWeight: 600,
        }}
      >
        <AlertTriangle size={16} />
        <span>
          {NON_BINDING_PROPOSAL_DISCLAIMER}. Accepted proposals require separate manual Contract
          Draft preparation and authorized legal signatory approval.
        </span>
      </div>

      {/* Filters */}
      <AdminCard>
        <div
          style={{
            display: "flex",
            gap: "0.75rem",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
            {["All", ...PROPOSAL_STATUSES].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={statusFilter === st ? "btn-primary" : "btn-secondary"}
                style={{ padding: "0.35rem 0.7rem", fontSize: "0.8rem" }}
              >
                {st}
              </button>
            ))}
          </div>
          <input
            type="search"
            className="proposals-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search reference or title..."
            aria-label="Search proposals"
          />
        </div>
      </AdminCard>

      <div className="proposals-split-grid">
        {/* Left column: Proposals list */}
        <AdminCard>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "0.75rem",
            }}
          >
            <h2 className="admin-ui-section-title" style={{ margin: 0 }}>
              Proposals ({workspace?.total ?? 0})
            </h2>
          </div>

          {loading ? (
            <p style={{ color: "var(--admin-muted)", fontSize: "0.88rem" }}>Loading proposals…</p>
          ) : !workspace || workspace.items.length === 0 ? (
            <AdminEmptyState
              title="No proposals yet"
              description="Create a commercial proposal linked to a client or CRM opportunity."
              action={
                canWrite ? (
                  <AdminButton variant="primary" type="button" onClick={startNewProposal}>
                    <Plus size={15} /> Create First Proposal
                  </AdminButton>
                ) : undefined
              }
            />
          ) : (
            <div style={{ display: "grid", gap: "0.6rem" }}>
              {workspace.items.map((item) => {
                const active = item.id === selectedId && !isCreating;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void loadDetail(item.id)}
                    style={{
                      textAlign: "left",
                      padding: "0.75rem",
                      borderRadius: "10px",
                      border: active
                        ? "2px solid var(--deep-purple, #5a287f)"
                        : "1px solid var(--admin-border, #e5e7eb)",
                      background: active ? "rgba(90, 40, 127, 0.05)" : "#fff",
                      cursor: "pointer",
                      display: "grid",
                      gap: "0.3rem",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "0.5rem",
                      }}
                    >
                      <span
                        style={{
                          fontFamily: "monospace",
                          fontSize: "0.78rem",
                          fontWeight: 700,
                          color: "var(--deep-purple, #5a287f)",
                        }}
                      >
                        {item.referenceCode} · v{item.currentVersion}
                      </span>
                      <AdminStatusBadge tone={statusBadgeTone(item.status)}>
                        {item.status}
                      </AdminStatusBadge>
                    </div>
                    <strong style={{ fontSize: "0.92rem", color: "var(--admin-ink)" }}>
                      {item.title}
                    </strong>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "0.8rem",
                        color: "var(--admin-muted)",
                      }}
                    >
                      <span>
                        {item.organizationName ||
                          item.clientName ||
                          item.opportunityTitle ||
                          "Unlinked client"}
                      </span>
                      <span style={{ fontWeight: 600 }}>
                        {canViewValues
                          ? formatProposalMoneyCents(item.totalCents, item.currency)
                          : "Restricted"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </AdminCard>

        {/* Right column: Detail / Create Editor */}
        <AdminCard>
          {!isCreating && !detail ? (
            <AdminEmptyState
              title="Select or create a proposal"
              description="Choose a proposal from the list to inspect revisions, audit logs, and branded PDF output, or click New Proposal."
            />
          ) : (
            <div style={{ display: "grid", gap: "1rem" }}>
              {/* Header & Workflow Toolbar */}
              {detail && !isCreating && (
                <>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      flexWrap: "wrap",
                      gap: "0.75rem",
                      borderBottom: "1px solid var(--admin-border, #e5e7eb)",
                      paddingBottom: "0.75rem",
                    }}
                  >
                    <div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.5rem",
                          flexWrap: "wrap",
                        }}
                      >
                        <span
                          style={{
                            fontFamily: "monospace",
                            fontWeight: 700,
                            color: "var(--deep-purple, #5a287f)",
                          }}
                        >
                          {detail.proposal.referenceCode}
                        </span>
                        <AdminStatusBadge tone={statusBadgeTone(detail.proposal.status)}>
                          {detail.proposal.status}
                        </AdminStatusBadge>
                        <span style={{ fontSize: "0.8rem", color: "var(--admin-muted)" }}>
                          Revision v{detail.proposal.currentVersion} · Row v
                          {detail.proposal.version}
                        </span>
                      </div>
                      <h2 style={{ margin: "0.25rem 0 0", fontSize: "1.15rem" }}>
                        {detail.proposal.title}
                      </h2>
                    </div>

                    <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
                      {canViewValues ? (
                        <a
                          href={`/api/proposals/${encodeURIComponent(detail.proposal.id)}/pdf`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-secondary"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.35rem",
                            fontSize: "0.82rem",
                          }}
                        >
                          <Download size={14} /> Branded PDF
                        </a>
                      ) : (
                        <span
                          style={{
                            fontSize: "0.78rem",
                            color: "var(--admin-muted)",
                            padding: "0.4rem 0.6rem",
                            borderRadius: "8px",
                            background: "#f3f4f6",
                          }}
                        >
                          <Lock size={13} style={{ display: "inline", marginRight: "0.25rem" }} />
                          PDF Restricted (Viewer)
                        </span>
                      )}

                      {canWrite && (
                        <>
                          <AdminButton
                            variant="secondary"
                            type="button"
                            disabled={submitting}
                            onClick={() => void handleCloneRevision()}
                          >
                            <GitBranch size={14} /> Clone Revision (v
                            {detail.proposal.currentVersion + 1})
                          </AdminButton>
                          <AdminButton
                            variant="secondary"
                            type="button"
                            disabled={submitting}
                            onClick={() => void handleDuplicate()}
                          >
                            <Copy size={14} /> Duplicate
                          </AdminButton>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Lifecycle Action Buttons */}
                  <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                    {canWrite &&
                      canTransitionProposal(
                        detail.proposal.status as ProposalStatus,
                        "In Review",
                      ) && (
                        <AdminButton
                          variant="secondary"
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleTransition("In Review")}
                        >
                          Submit for Review
                        </AdminButton>
                      )}
                    {canWrite &&
                      canTransitionProposal(detail.proposal.status as ProposalStatus, "Draft") && (
                        <AdminButton
                          variant="secondary"
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleTransition("Draft")}
                        >
                          Return to Draft
                        </AdminButton>
                      )}
                    {canApprove &&
                      canTransitionProposal(
                        detail.proposal.status as ProposalStatus,
                        "Approved",
                      ) && (
                        <AdminButton
                          variant="primary"
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleTransition("Approved")}
                        >
                          <CheckCircle2 size={14} /> Approve
                        </AdminButton>
                      )}
                    {canSend &&
                      canTransitionProposal(detail.proposal.status as ProposalStatus, "Sent") && (
                        <AdminButton
                          variant="primary"
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleTransition("Sent")}
                        >
                          <Send size={14} /> Mark Sent
                        </AdminButton>
                      )}
                    {canWrite &&
                      canTransitionProposal(
                        detail.proposal.status as ProposalStatus,
                        "Accepted",
                      ) && (
                        <AdminButton
                          variant="primary"
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleTransition("Accepted")}
                        >
                          <FileCheck2 size={14} /> Mark Accepted
                        </AdminButton>
                      )}
                    {canWrite &&
                      canTransitionProposal(
                        detail.proposal.status as ProposalStatus,
                        "Declined",
                      ) && (
                        <AdminButton
                          variant="danger"
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleTransition("Declined")}
                        >
                          Mark Declined
                        </AdminButton>
                      )}
                    {canWrite &&
                      canTransitionProposal(
                        detail.proposal.status as ProposalStatus,
                        "Expired",
                      ) && (
                        <AdminButton
                          variant="secondary"
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleTransition("Expired")}
                        >
                          Mark Expired
                        </AdminButton>
                      )}
                    {canWrite &&
                      canTransitionProposal(
                        detail.proposal.status as ProposalStatus,
                        "Archived",
                      ) && (
                        <AdminButton
                          variant="ghost"
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleTransition("Archived")}
                        >
                          <Archive size={14} /> Archive
                        </AdminButton>
                      )}

                    {/* Cross-module handoffs for Accepted Proposals ONLY */}
                    {detail.proposal.status === "Accepted" &&
                      (canPrepareContract || canCreateProject || canCreateInvoice) && (
                        <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                          {canCreateProject && (
                            <AdminButton
                              variant="secondary"
                              type="button"
                              disabled={submitting || handoffBusy !== null}
                              onClick={() => void handleCreateProjectFromProposal()}
                            >
                              <Briefcase size={14} />{" "}
                              {handoffBusy === "project" ? "Creating Project…" : "Create Project"}
                            </AdminButton>
                          )}
                          {canCreateInvoice && (
                            <AdminButton
                              variant="secondary"
                              type="button"
                              disabled={submitting || handoffBusy !== null}
                              onClick={() => void handleCreateInvoiceFromProposal()}
                            >
                              <Receipt size={14} />{" "}
                              {handoffBusy === "invoice"
                                ? "Creating Invoice…"
                                : "Create Draft Invoice"}
                            </AdminButton>
                          )}
                          {canPrepareContract && (
                            <>
                              <AdminButton
                                variant="secondary"
                                type="button"
                                onClick={() => void handlePrepareContract()}
                              >
                                <FileSignature size={14} /> Prepare Contract Draft
                              </AdminButton>
                              <Link
                                to="/admin/contracts"
                                search={{ proposalId: detail.proposal.id } as never}
                                className="btn-primary"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "0.35rem",
                                  fontSize: "0.84rem",
                                }}
                              >
                                <FilePlus2 size={14} /> Open in Contracts
                              </Link>
                            </>
                          )}
                        </div>
                      )}
                  </div>

                  {createdProjectBanner && (
                    <div
                      style={{
                        padding: "0.75rem 0.9rem",
                        borderRadius: "10px",
                        background: "#ecfdf5",
                        border: "1px solid #6ee7b7",
                        fontSize: "0.85rem",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "0.75rem",
                        flexWrap: "wrap",
                      }}
                    >
                      <span>
                        Project <strong>{createdProjectBanner.referenceCode}</strong> (
                        {createdProjectBanner.name}) created with{" "}
                        {createdProjectBanner.createdMilestonesCount} milestone(s).
                      </span>
                      <Link
                        to="/admin/projects"
                        className="btn-secondary"
                        style={{ fontSize: "0.82rem" }}
                      >
                        Open Projects
                      </Link>
                    </div>
                  )}

                  {createdInvoiceBanner && (
                    <div
                      style={{
                        padding: "0.75rem 0.9rem",
                        borderRadius: "10px",
                        background: "#eff6ff",
                        border: "1px solid #93c5fd",
                        fontSize: "0.85rem",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "0.75rem",
                        flexWrap: "wrap",
                      }}
                    >
                      <span>
                        Draft Invoice <strong>{createdInvoiceBanner.referenceCode}</strong> (
                        {createdInvoiceBanner.title}) created.
                      </span>
                      <Link
                        to="/admin/finance"
                        className="btn-secondary"
                        style={{ fontSize: "0.82rem" }}
                      >
                        Open Finance
                      </Link>
                    </div>
                  )}

                  {contractPrefill && (
                    <div
                      style={{
                        padding: "0.85rem",
                        borderRadius: "10px",
                        background: "#f5f3ff",
                        border: "1px solid #c4b5fd",
                        fontSize: "0.85rem",
                        display: "grid",
                        gap: "0.35rem",
                      }}
                    >
                      <strong>
                        Manual Contract Draft Prefill Ready ({contractPrefill.proposalRef})
                      </strong>
                      <span>
                        Client ID: {contractPrefill.clientId || "Unlinked"} · Recipient:{" "}
                        {contractPrefill.recipientOrg || contractPrefill.recipientName || "N/A"} (
                        {contractPrefill.recipientEmail || "no email"})
                      </span>
                      <span>
                        Proposed Amount:{" "}
                        {formatProposalMoneyCents(
                          contractPrefill.totalCents,
                          contractPrefill.currency,
                        )}{" "}
                        · No contract was auto-created or auto-signed.
                      </span>
                    </div>
                  )}

                  {isLocked && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.5rem",
                        padding: "0.65rem 0.85rem",
                        borderRadius: "8px",
                        background: "#f3f4f6",
                        fontSize: "0.84rem",
                        color: "#374151",
                      }}
                    >
                      <Lock size={14} />
                      <span>
                        This proposal is <strong>{detail.proposal.status}</strong> and locked on the
                        server. Use <strong>Clone Revision</strong> to create an editable Draft v
                        {detail.proposal.currentVersion + 1}.
                      </span>
                    </div>
                  )}

                  {/* Detail Sub-tabs */}
                  <div className="proposals-subtabs">
                    <button
                      type="button"
                      className={detailTab === "editor" ? "btn-primary" : "btn-secondary"}
                      onClick={() => setDetailTab("editor")}
                    >
                      Commercial Details
                    </button>
                    <button
                      type="button"
                      className={detailTab === "compare" ? "btn-primary" : "btn-secondary"}
                      onClick={() => setDetailTab("compare")}
                    >
                      <ArrowRightLeft size={14} /> Revision Comparison ({detail.revisions.length})
                    </button>
                    <button
                      type="button"
                      className={detailTab === "audit" ? "btn-primary" : "btn-secondary"}
                      onClick={() => setDetailTab("audit")}
                    >
                      <History size={14} /> Audit History ({detail.auditLogs.length})
                    </button>
                  </div>
                </>
              )}

              {conflictBanner && (
                <div
                  role="alert"
                  style={{
                    padding: "0.75rem 1rem",
                    borderRadius: "8px",
                    background: "#fee2e2",
                    border: "1px solid #ef4444",
                    color: "#991b1b",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "0.75rem",
                  }}
                >
                  <span style={{ fontSize: "0.86rem" }}>{conflictBanner}</span>
                  {detail && (
                    <AdminButton
                      variant="secondary"
                      type="button"
                      onClick={() => void loadDetail(detail.proposal.id)}
                    >
                      Reload Latest
                    </AdminButton>
                  )}
                </div>
              )}

              {/* Tab 1: Editor / Commercial Details */}
              {(isCreating || detailTab === "editor") && (
                <form onSubmit={handleSave} style={{ display: "grid", gap: "1rem" }}>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                      gap: "0.75rem",
                    }}
                  >
                    <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                      <span>Proposal Title *</span>
                      <input
                        type="text"
                        required
                        disabled={isReadOnly}
                        value={form.title}
                        onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                        placeholder="Enterprise PostgreSQL Migration Quotation"
                      />
                    </label>

                    <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                      <span>CRM Opportunity</span>
                      <select
                        disabled={isReadOnly}
                        value={form.opportunityId}
                        onChange={(e) => handleOpportunityChange(e.target.value)}
                      >
                        <option value="">— None —</option>
                        {workspace?.lookups.opportunities.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.title} ({o.stage})
                          </option>
                        ))}
                      </select>
                    </label>

                    <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                      <span>Client</span>
                      <select
                        disabled={isReadOnly}
                        value={form.clientId}
                        onChange={(e) => handleClientChange(e.target.value)}
                      >
                        <option value="">— None —</option>
                        {workspace?.lookups.clients.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.companyName}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                      <span>Organization</span>
                      <select
                        disabled={isReadOnly}
                        value={form.organizationId}
                        onChange={(e) => setForm((p) => ({ ...p, organizationId: e.target.value }))}
                      >
                        <option value="">— None —</option>
                        {workspace?.lookups.organizations.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.legalName}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                      <span>Contact</span>
                      <select
                        disabled={isReadOnly}
                        value={form.contactId}
                        onChange={(e) => setForm((p) => ({ ...p, contactId: e.target.value }))}
                      >
                        <option value="">— None —</option>
                        {workspace?.lookups.contacts.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.fullName} ({c.email})
                          </option>
                        ))}
                      </select>
                    </label>

                    <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                      <span>Currency</span>
                      <select
                        disabled={isReadOnly}
                        value={form.currency}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            currency: e.target.value as ProposalCurrency,
                          }))
                        }
                      >
                        {PROPOSAL_CURRENCIES.map((cur) => (
                          <option key={cur} value={cur}>
                            {cur}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                      <span>Valid Until</span>
                      <input
                        type="date"
                        disabled={isReadOnly}
                        value={form.validUntil}
                        onChange={(e) => setForm((p) => ({ ...p, validUntil: e.target.value }))}
                      />
                    </label>
                  </div>

                  <div style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "0.5rem",
                        flexWrap: "wrap",
                      }}
                    >
                      <label htmlFor="proposal-scope-summary">Executive Scope Summary</label>
                      {!isReadOnly && (
                        <AdminButton
                          variant="secondary"
                          type="button"
                          disabled={aiBusy || submitting}
                          onClick={() => void handleAiDraftAssist()}
                        >
                          <Sparkles size={14} />
                          {aiBusy ? "Drafting…" : "AI Draft Summary & Scope"}
                        </AdminButton>
                      )}
                    </div>
                    <textarea
                      id="proposal-scope-summary"
                      rows={3}
                      disabled={isReadOnly}
                      value={form.scopeSummary}
                      onChange={(e) => setForm((p) => ({ ...p, scopeSummary: e.target.value }))}
                      placeholder="Summarize engagement objectives, architecture scope, and SLA expectations..."
                    />
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                      gap: "0.75rem",
                    }}
                  >
                    <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                      <span>Deliverables (one per line)</span>
                      <textarea
                        rows={4}
                        disabled={isReadOnly}
                        value={form.deliverablesText}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, deliverablesText: e.target.value }))
                        }
                      />
                    </label>
                    <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                      <span>Assumptions (one per line)</span>
                      <textarea
                        rows={4}
                        disabled={isReadOnly}
                        value={form.assumptionsText}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, assumptionsText: e.target.value }))
                        }
                      />
                    </label>
                    <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                      <span>Exclusions (one per line)</span>
                      <textarea
                        rows={4}
                        disabled={isReadOnly}
                        value={form.exclusionsText}
                        onChange={(e) => setForm((p) => ({ ...p, exclusionsText: e.target.value }))}
                      />
                    </label>
                  </div>

                  {/* Line Items & Optional Items */}
                  <div
                    style={{
                      border: "1px solid var(--admin-border, #e5e7eb)",
                      borderRadius: "10px",
                      padding: "0.85rem",
                      display: "grid",
                      gap: "0.75rem",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: "0.5rem",
                      }}
                    >
                      <strong style={{ fontSize: "0.94rem" }}>Line Items & Optional Add-ons</strong>
                      {!isReadOnly && (
                        <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                          <select
                            value={selectedServiceToAdd}
                            onChange={(e) => setSelectedServiceToAdd(e.target.value)}
                            aria-label="Add service line item"
                          >
                            <option value="">Select Unity service…</option>
                            {workspace?.lookups.services.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.title}
                              </option>
                            ))}
                          </select>
                          <AdminButton
                            variant="secondary"
                            type="button"
                            onClick={addServiceLineItem}
                            disabled={!selectedServiceToAdd}
                          >
                            Add Service
                          </AdminButton>
                          <AdminButton
                            variant="secondary"
                            type="button"
                            onClick={() =>
                              setForm((p) => ({
                                ...p,
                                lineItems: [
                                  ...p.lineItems,
                                  {
                                    serviceId: null,
                                    title: "",
                                    description: "",
                                    isOptional: false,
                                    isSelected: true,
                                    quantity: 1,
                                    unitPriceInput: "0.00",
                                  },
                                ],
                              }))
                            }
                          >
                            <Plus size={14} /> Add Line Item
                          </AdminButton>
                        </div>
                      )}
                    </div>

                    {form.lineItems.map((li, idx) => {
                      const lineCents =
                        Math.max(1, Math.floor(Number(li.quantity) || 1)) *
                        majorInputToCents(li.unitPriceInput);
                      return (
                        <div
                          key={idx}
                          style={{
                            border: "1px solid var(--admin-border, #e5e7eb)",
                            borderRadius: "8px",
                            padding: "0.65rem",
                            display: "grid",
                            gap: "0.5rem",
                            background: li.isOptional && !li.isSelected ? "#f9fafb" : "#ffffff",
                          }}
                        >
                          <div className="proposals-line-item-row">
                            <input
                              type="text"
                              required
                              disabled={isReadOnly}
                              placeholder="Item title"
                              value={li.title}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  lineItems: p.lineItems.map((x, i) =>
                                    i === idx ? { ...x, title: e.target.value } : x,
                                  ),
                                }))
                              }
                            />
                            <input
                              type="number"
                              min={1}
                              step={1}
                              disabled={isReadOnly}
                              aria-label="Quantity"
                              value={li.quantity}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  lineItems: p.lineItems.map((x, i) =>
                                    i === idx
                                      ? {
                                          ...x,
                                          quantity: Math.max(
                                            1,
                                            Math.floor(Number(e.target.value) || 1),
                                          ),
                                        }
                                      : x,
                                  ),
                                }))
                              }
                            />
                            {canViewValues || isCreating ? (
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                disabled={isReadOnly}
                                aria-label="Unit price"
                                value={li.unitPriceInput}
                                onChange={(e) =>
                                  setForm((p) => ({
                                    ...p,
                                    lineItems: p.lineItems.map((x, i) =>
                                      i === idx ? { ...x, unitPriceInput: e.target.value } : x,
                                    ),
                                  }))
                                }
                              />
                            ) : (
                              <span style={{ fontSize: "0.82rem", color: "var(--admin-muted)" }}>
                                Restricted
                              </span>
                            )}
                            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                              <strong
                                style={{
                                  fontSize: "0.85rem",
                                  minWidth: "84px",
                                  textAlign: "right",
                                }}
                              >
                                {canViewValues || isCreating
                                  ? formatProposalMoneyCents(lineCents, form.currency)
                                  : "—"}
                              </strong>
                              {!isReadOnly && form.lineItems.length > 1 && (
                                <button
                                  type="button"
                                  aria-label="Remove line item"
                                  className="btn-ghost"
                                  onClick={() =>
                                    setForm((p) => ({
                                      ...p,
                                      lineItems: p.lineItems.filter((_, i) => i !== idx),
                                    }))
                                  }
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                          </div>

                          <div
                            style={{
                              display: "flex",
                              gap: "1rem",
                              flexWrap: "wrap",
                              alignItems: "center",
                              justifyContent: "space-between",
                            }}
                          >
                            <input
                              type="text"
                              disabled={isReadOnly}
                              placeholder="Line item description / deliverables..."
                              value={li.description}
                              style={{ flex: "1 1 220px" }}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  lineItems: p.lineItems.map((x, i) =>
                                    i === idx ? { ...x, description: e.target.value } : x,
                                  ),
                                }))
                              }
                            />
                            <div style={{ display: "flex", gap: "0.8rem", fontSize: "0.82rem" }}>
                              <label
                                style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}
                              >
                                <input
                                  type="checkbox"
                                  disabled={isReadOnly}
                                  checked={li.isOptional}
                                  onChange={(e) =>
                                    setForm((p) => ({
                                      ...p,
                                      lineItems: p.lineItems.map((x, i) =>
                                        i === idx
                                          ? {
                                              ...x,
                                              isOptional: e.target.checked,
                                              isSelected: e.target.checked ? x.isSelected : true,
                                            }
                                          : x,
                                      ),
                                    }))
                                  }
                                />
                                Optional Item
                              </label>
                              {li.isOptional && (
                                <label
                                  style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={isReadOnly}
                                    checked={li.isSelected}
                                    onChange={(e) =>
                                      setForm((p) => ({
                                        ...p,
                                        lineItems: p.lineItems.map((x, i) =>
                                          i === idx ? { ...x, isSelected: e.target.checked } : x,
                                        ),
                                      }))
                                    }
                                  />
                                  Include in Subtotal
                                </label>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Milestones */}
                  <div
                    style={{
                      border: "1px solid var(--admin-border, #e5e7eb)",
                      borderRadius: "10px",
                      padding: "0.85rem",
                      display: "grid",
                      gap: "0.65rem",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <strong style={{ fontSize: "0.94rem" }}>Milestones</strong>
                      {!isReadOnly && (
                        <AdminButton
                          variant="secondary"
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              milestones: [
                                ...p.milestones,
                                {
                                  title: "",
                                  targetDate: "",
                                  percentage: "",
                                  amountInput: "",
                                  description: "",
                                },
                              ],
                            }))
                          }
                        >
                          <Plus size={14} /> Add Milestone
                        </AdminButton>
                      )}
                    </div>
                    {form.milestones.map((m, idx) => (
                      <div key={idx} className="proposals-milestone-row">
                        <input
                          type="text"
                          disabled={isReadOnly}
                          placeholder="Milestone title"
                          value={m.title}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              milestones: p.milestones.map((x, i) =>
                                i === idx ? { ...x, title: e.target.value } : x,
                              ),
                            }))
                          }
                        />
                        <input
                          type="date"
                          disabled={isReadOnly}
                          value={m.targetDate}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              milestones: p.milestones.map((x, i) =>
                                i === idx ? { ...x, targetDate: e.target.value } : x,
                              ),
                            }))
                          }
                        />
                        <input
                          type="number"
                          min={0}
                          max={100}
                          disabled={isReadOnly}
                          placeholder="%"
                          value={m.percentage}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              milestones: p.milestones.map((x, i) =>
                                i === idx ? { ...x, percentage: e.target.value } : x,
                              ),
                            }))
                          }
                        />
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          disabled={isReadOnly}
                          placeholder="Amount"
                          value={canViewValues || isCreating ? m.amountInput : ""}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              milestones: p.milestones.map((x, i) =>
                                i === idx ? { ...x, amountInput: e.target.value } : x,
                              ),
                            }))
                          }
                        />
                        {!isReadOnly && (
                          <button
                            type="button"
                            className="btn-ghost"
                            aria-label="Remove milestone"
                            onClick={() =>
                              setForm((p) => ({
                                ...p,
                                milestones: p.milestones.filter((_, i) => i !== idx),
                              }))
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Discount, Tax, Payment Schedule, Notes & Live Summary */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: "0.75rem",
                    }}
                  >
                    <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                      <span>Discount ({form.currency})</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        disabled={isReadOnly || (!canViewValues && !isCreating)}
                        value={canViewValues || isCreating ? form.discountInput : "0.00"}
                        onChange={(e) => setForm((p) => ({ ...p, discountInput: e.target.value }))}
                      />
                    </label>
                    <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                      <span>Tax Rate (%)</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        disabled={isReadOnly}
                        value={form.taxRatePercentInput}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, taxRatePercentInput: e.target.value }))
                        }
                      />
                    </label>
                    <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                      <span>Payment Schedule</span>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={form.paymentSchedule}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, paymentSchedule: e.target.value }))
                        }
                      />
                    </label>
                  </div>

                  <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.84rem" }}>
                    <span>Internal / Commercial Notes</span>
                    <textarea
                      rows={2}
                      disabled={isReadOnly}
                      value={form.notes}
                      onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                    />
                  </label>

                  {/* Live Commercial Totals Box */}
                  <div
                    style={{
                      padding: "0.9rem 1rem",
                      borderRadius: "10px",
                      background: "rgba(90, 40, 127, 0.04)",
                      border: "1px solid var(--admin-border, #e5e7eb)",
                      display: "grid",
                      gap: "0.35rem",
                      fontSize: "0.9rem",
                    }}
                  >
                    {!canViewValues && !isCreating ? (
                      <span style={{ color: "var(--admin-muted)" }}>
                        Monetary totals are masked for your role (Viewer).
                      </span>
                    ) : liveTotals && "error" in liveTotals ? (
                      <span style={{ color: "#b91c1c" }}>{liveTotals.error}</span>
                    ) : liveTotals ? (
                      <>
                        <div style={{ display: "flex", justifyContent: "space-between" }}>
                          <span>Subtotal (selected items)</span>
                          <strong>
                            {formatProposalMoneyCents(liveTotals.subtotalCents, form.currency)}
                          </strong>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between" }}>
                          <span>Discount</span>
                          <span>
                            -{formatProposalMoneyCents(liveTotals.discountCents, form.currency)}
                          </span>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between" }}>
                          <span>Tax ({(liveTotals.taxRateBps / 100).toFixed(2)}%)</span>
                          <span>
                            {formatProposalMoneyCents(liveTotals.taxCents, form.currency)}
                          </span>
                        </div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            borderTop: "1px solid var(--admin-border, #d1d5db)",
                            paddingTop: "0.4rem",
                            fontSize: "1.02rem",
                            color: "var(--deep-purple, #5a287f)",
                          }}
                        >
                          <strong>Total Quotation</strong>
                          <strong>
                            {formatProposalMoneyCents(liveTotals.totalCents, form.currency)}
                          </strong>
                        </div>
                      </>
                    ) : null}
                  </div>

                  {!isReadOnly && (
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.6rem" }}>
                      <AdminButton variant="primary" type="submit" disabled={submitting}>
                        {isCreating ? "Create Proposal Draft" : "Save Proposal Draft"}
                      </AdminButton>
                    </div>
                  )}
                </form>
              )}

              {/* Tab 2: Revision Comparison */}
              {detail && !isCreating && detailTab === "compare" && (
                <div style={{ display: "grid", gap: "0.9rem" }}>
                  <div
                    style={{
                      display: "flex",
                      gap: "0.75rem",
                      flexWrap: "wrap",
                      alignItems: "center",
                    }}
                  >
                    <label
                      style={{
                        display: "flex",
                        gap: "0.4rem",
                        alignItems: "center",
                        fontSize: "0.85rem",
                      }}
                    >
                      <span>From:</span>
                      <select
                        value={compareFromVer}
                        onChange={(e) => setCompareFromVer(Number(e.target.value))}
                      >
                        {detail.revisions.map((r) => (
                          <option key={r.id} value={r.versionNumber}>
                            v{r.versionNumber} {r.isLocked ? "(Locked)" : "(Draft)"}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label
                      style={{
                        display: "flex",
                        gap: "0.4rem",
                        alignItems: "center",
                        fontSize: "0.85rem",
                      }}
                    >
                      <span>To:</span>
                      <select
                        value={compareToVer}
                        onChange={(e) => setCompareToVer(Number(e.target.value))}
                      >
                        {detail.revisions.map((r) => (
                          <option key={r.id} value={r.versionNumber}>
                            v{r.versionNumber} {r.isLocked ? "(Locked)" : "(Draft)"}
                          </option>
                        ))}
                      </select>
                    </label>
                    <AdminButton
                      variant="primary"
                      type="button"
                      onClick={() => void handleCompareRevisions()}
                    >
                      Compare Revisions
                    </AdminButton>
                  </div>

                  {revisionDiff && (
                    <div style={{ display: "grid", gap: "0.75rem" }}>
                      <div style={{ fontSize: "0.88rem", fontWeight: 600 }}>
                        Comparing v{revisionDiff.fromVersion} → v{revisionDiff.toVersion}
                        {revisionDiff.totalDeltaCents !== null && (
                          <span>
                            {" "}
                            (Total delta:{" "}
                            {formatProposalMoneyCents(
                              revisionDiff.totalDeltaCents,
                              detail.proposal.currency,
                            )}
                            )
                          </span>
                        )}
                      </div>
                      {!revisionDiff.hasChanges ? (
                        <p style={{ color: "var(--admin-muted)", fontSize: "0.86rem" }}>
                          No differences between these two revisions.
                        </p>
                      ) : (
                        <>
                          {revisionDiff.fieldChanges.map((fc) => (
                            <div
                              key={fc.field}
                              style={{
                                padding: "0.65rem",
                                borderRadius: "8px",
                                border: "1px solid var(--admin-border, #e5e7eb)",
                                fontSize: "0.84rem",
                              }}
                            >
                              <strong>{fc.label}</strong>
                              <div style={{ color: "#991b1b" }}>- {JSON.stringify(fc.before)}</div>
                              <div style={{ color: "#166534" }}>+ {JSON.stringify(fc.after)}</div>
                            </div>
                          ))}
                          {revisionDiff.lineItemChanges.map((lic, idx) => (
                            <div
                              key={idx}
                              style={{
                                padding: "0.65rem",
                                borderRadius: "8px",
                                border: "1px solid var(--admin-border, #e5e7eb)",
                                fontSize: "0.84rem",
                              }}
                            >
                              <strong>
                                [{lic.change.toUpperCase()}] {lic.title}
                              </strong>
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  )}

                  <div style={{ display: "grid", gap: "0.45rem" }}>
                    <strong style={{ fontSize: "0.88rem" }}>Stored Revision Snapshots</strong>
                    {detail.revisions.map((r) => (
                      <div
                        key={r.id}
                        style={{
                          padding: "0.6rem 0.75rem",
                          borderRadius: "8px",
                          border: "1px solid var(--admin-border, #e5e7eb)",
                          display: "flex",
                          justifyContent: "space-between",
                          flexWrap: "wrap",
                          gap: "0.5rem",
                          fontSize: "0.82rem",
                        }}
                      >
                        <span>
                          <strong>v{r.versionNumber}</strong> ·{" "}
                          {r.isLocked ? "Locked (Immutable)" : "Editable Draft"}
                        </span>
                        <span style={{ fontFamily: "monospace", color: "var(--admin-muted)" }}>
                          sha256:{r.sha256Hash.slice(0, 16)}…
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tab 3: Audit History */}
              {detail && !isCreating && detailTab === "audit" && (
                <div style={{ display: "grid", gap: "0.55rem" }}>
                  {detail.auditLogs.map((log) => (
                    <div
                      key={log.id}
                      style={{
                        padding: "0.65rem 0.8rem",
                        borderRadius: "8px",
                        border: "1px solid var(--admin-border, #e5e7eb)",
                        fontSize: "0.84rem",
                        display: "grid",
                        gap: "0.2rem",
                      }}
                    >
                      <div
                        style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}
                      >
                        <strong>{log.action}</strong>
                        <span style={{ color: "var(--admin-muted)", fontSize: "0.78rem" }}>
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <span style={{ color: "var(--admin-muted)" }}>
                        {log.fromStatus ? `${log.fromStatus} -> ${log.toStatus}` : log.toStatus}
                        {log.actorName ? ` · by ${log.actorName}` : ""}
                      </span>
                      {log.details && <span>{log.details}</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </AdminCard>
      </div>
    </div>
  );
}

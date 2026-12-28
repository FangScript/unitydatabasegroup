import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileDiff,
  FileSignature,
  FileText,
  FolderKanban,
  GitBranch,
  Lock,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  createContractAmendmentFn,
  createContractDraftFn,
  getContractDetailFn,
  getContractsWorkspaceFn,
  getProposalPrefillFn,
  inspectContractEvidenceFn,
  saveContractPartiesFn,
  saveContractTemplateFn,
  transitionContractFn,
  updateContractDraftFn,
} from "@/lib/contracts-admin";
import { createInvoiceFromSourceFn } from "@/lib/finance-admin";
import { createProjectFromSourceFn } from "@/lib/projects-admin";
import { hasPermission } from "@/lib/rbac";
import {
  computeVersionLineDiff,
  CONTRACT_CATEGORIES,
  CONTRACT_PARTY_ROLES,
  isAmendmentEligibleStatus,
  renderContractTemplate,
  VERIFICATION_METHODS,
  type ContractCategory,
  type ContractPartyInput,
  type ContractStatus,
} from "@/lib/contracts";

type WorkspaceData = Awaited<ReturnType<typeof getContractsWorkspaceFn>>;
type DetailData = Awaited<ReturnType<typeof getContractDetailFn>>["detail"];
type EvidenceData = Awaited<ReturnType<typeof inspectContractEvidenceFn>>["evidence"];

const STATUS_STYLES: Record<string, { bg: string; fg: string }> = {
  Draft: { bg: "#f3f4f6", fg: "#374151" },
  "Pending Approval": { bg: "#fef3c7", fg: "#92400e" },
  Approved: { bg: "#ede9fe", fg: "#5b21b6" },
  Sent: { bg: "#dbeafe", fg: "#1e40af" },
  Viewed: { bg: "#e0f2fe", fg: "#0369a1" },
  "Awaiting Signature": { bg: "#ffedd5", fg: "#9a3412" },
  Signed: { bg: "#dcfce7", fg: "#166534" },
  Declined: { bg: "#fee2e2", fg: "#991b1b" },
  Expired: { bg: "#fee2e2", fg: "#991b1b" },
  Canceled: { bg: "#f3f4f6", fg: "#6b7280" },
  Superseded: { bg: "#f3f4f6", fg: "#6b7280" },
  "Pending Approval (Legal)": { bg: "#fef3c7", fg: "#92400e" },
  "Pending Approval (Provider)": { bg: "#fef3c7", fg: "#92400e" },
};

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLES[status] ?? { bg: "#f3f4f6", fg: "#374151" };
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "0.2rem 0.65rem",
        borderRadius: "999px",
        fontSize: "0.75rem",
        fontWeight: 600,
        backgroundColor: s.bg,
        color: s.fg,
        whiteSpace: "nowrap",
      }}
    >
      {status}
    </span>
  );
}

const EMPTY_PARTY = (order = 1): ContractPartyInput => ({
  role: "Client",
  fullName: "",
  email: "",
  organization: "",
  signingOrder: order,
  verificationMethod: "email_otp",
});

export function ContractsManager({
  initialProposalId,
  initialClientId,
  initialContractId,
}: {
  initialProposalId?: string | undefined;
  initialClientId?: string | undefined;
  initialContractId?: string | undefined;
} = {}) {
  const [tab, setTab] = useState<"contracts" | "templates" | "providers">("contracts");
  const [detailTab, setDetailTab] = useState<"versions" | "parties" | "evidence" | "audits">(
    "versions",
  );
  const [loading, setLoading] = useState(true);
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(initialContractId ?? null);
  const [detail, setDetail] = useState<DetailData | null>(null);
  const [evidence, setEvidence] = useState<EvidenceData | null>(null);
  const [creating, setCreating] = useState(Boolean(initialProposalId || initialClientId));
  const [creatingProjectFromContract, setCreatingProjectFromContract] = useState(false);
  const [creatingInvoiceFromContract, setCreatingInvoiceFromContract] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("All");

  // Version viewer & diff state
  const [activeVersionNum, setActiveVersionNum] = useState<number | null>(null);
  const [compareFromVer, setCompareFromVer] = useState<number | null>(null);
  const [compareToVer, setCompareToVer] = useState<number | null>(null);
  const [showDiff, setShowDiff] = useState(false);

  // Draft editing & Amendment creation state
  const [editingDraft, setEditingDraft] = useState(false);
  const [draftEditForm, setDraftEditForm] = useState({
    title: "",
    contractAmountUsd: "",
    paymentTerms: "",
    startDate: "",
    renderedTextOverride: "",
  });

  const [amending, setAmending] = useState(false);
  const [amendForm, setAmendForm] = useState({
    title: "",
    contractAmountUsd: "",
    paymentTerms: "",
    startDate: "",
    amendmentNotes: "",
    renderedTextOverride: "",
  });

  // Party management state for existing Draft contract
  const [editingParties, setEditingParties] = useState(false);
  const [partyDrafts, setPartyDrafts] = useState<ContractPartyInput[]>([]);

  // New Draft v1 form state
  const [form, setForm] = useState({
    proposalId: initialProposalId ?? "",
    clientId: initialClientId ?? "",
    linkedLeadId: "",
    templateId: "",
    category: "Client Services Agreement" as ContractCategory,
    title: "",
    contractAmountUsd: "",
    paymentTerms: "50% deposit, 50% on acceptance",
    startDate: new Date().toISOString().slice(0, 10),
    recipientName: "",
    recipientEmail: "",
    recipientOrg: "",
    projectTitle: "",
    signatoryName: "Natie",
  });
  const [createParties, setCreateParties] = useState<ContractPartyInput[]>([EMPTY_PARTY(1)]);
  const [prefillBanner, setPrefillBanner] = useState<string | null>(null);

  async function loadWorkspace() {
    setLoading(true);
    try {
      const data = await getContractsWorkspaceFn();
      setWorkspace(data);
      if (data.templates.length > 0 && !form.templateId) {
        setForm((prev) => ({
          ...prev,
          templateId: data.templates[0]!.id,
          category: data.templates[0]!.category as ContractCategory,
        }));
      }
      return data;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load contracts workspace.");
      return null;
    } finally {
      setLoading(false);
    }
  }

  async function loadDetail(id: string) {
    setSelectedId(id);
    setEditingDraft(false);
    setAmending(false);
    setEditingParties(false);
    setEvidence(null);
    try {
      const res = await getContractDetailFn({ data: { contractId: id } });
      setDetail(res.detail);
      const versions = res.detail.versions;
      setActiveVersionNum(res.detail.contract.currentVersion);
      if (versions.length >= 2) {
        setCompareFromVer(versions[1]!.versionNumber);
        setCompareToVer(versions[0]!.versionNumber);
      } else if (versions.length === 1) {
        setCompareFromVer(versions[0]!.versionNumber);
        setCompareToVer(versions[0]!.versionNumber);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load contract details.");
    }
  }

  async function applyProposalPrefill(proposalId: string) {
    if (!proposalId.trim()) {
      setPrefillBanner(null);
      setForm((f) => ({ ...f, proposalId: "" }));
      return;
    }
    try {
      const res = await getProposalPrefillFn({ data: { proposalId } });
      const p = res.prefill;
      setCreating(true);
      setForm((f) => ({
        ...f,
        proposalId: p.proposalId,
        clientId: p.clientId ?? f.clientId,
        linkedLeadId: p.linkedLeadId ?? "",
        title: p.title,
        projectTitle: p.projectTitle,
        contractAmountUsd: String(p.contractAmountUsd),
        paymentTerms: p.paymentTerms,
        recipientName: p.recipientName,
        recipientEmail: p.recipientEmail,
        recipientOrg: p.recipientOrg,
      }));
      setCreateParties([
        {
          role: "Client",
          fullName: p.recipientName,
          email: p.recipientEmail,
          organization: p.recipientOrg,
          signingOrder: 1,
          verificationMethod: "email_otp",
        },
      ]);
      setPrefillBanner(
        `Prefilled manually from Accepted proposal ${p.referenceCode}. Review and save Draft v1 — non-binding proposals never auto-create or auto-sign contracts.`,
      );
      toast.success(`Prefilled draft from proposal ${p.referenceCode}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load Accepted proposal prefill.");
    }
  }

  function applyClientPrefill(clientId: string, ws: WorkspaceData | null) {
    if (!clientId.trim()) {
      setForm((f) => ({ ...f, clientId: "" }));
      return;
    }
    const client = ws?.clients.find((c) => c.id === clientId);
    if (!client) return;
    setCreating(true);
    setForm((f) => ({
      ...f,
      clientId: client.id,
      linkedLeadId: client.linkedLeadId ?? "",
      recipientName: client.contactName || client.companyName,
      recipientEmail: client.email,
      recipientOrg: client.companyName,
      title: f.title || `${client.companyName} — Services Agreement`,
    }));
    setCreateParties([
      {
        role: "Client",
        fullName: client.contactName || client.companyName,
        email: client.email,
        organization: client.companyName,
        signingOrder: 1,
        verificationMethod: "email_otp",
      },
    ]);
    setPrefillBanner(`Prefilled recipient details from CRM Client "${client.companyName}".`);
  }

  useEffect(() => {
    let active = true;
    void (async () => {
      const ws = workspace ?? (await loadWorkspace());
      if (!active) return;
      const searchParams =
        typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      const pId = initialProposalId || searchParams?.get("proposalId") || "";
      const cId = initialClientId || searchParams?.get("clientId") || "";
      const ctrId = initialContractId || searchParams?.get("contractId") || "";

      if (pId) {
        await applyProposalPrefill(pId);
      } else if (cId && ws) {
        applyClientPrefill(cId, ws);
      }
      if (ctrId) {
        await loadDetail(ctrId);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProposalId, initialClientId, initialContractId]);

  const selectedTemplate = workspace?.templates.find((t) => t.id === form.templateId);
  const preview = selectedTemplate
    ? renderContractTemplate(selectedTemplate.bodyText, {
        start_date: form.startDate,
        company_name: form.recipientOrg,
        client_name: form.recipientName,
        project_title: form.projectTitle || form.title,
        contract_amount: form.contractAmountUsd ? `$${form.contractAmountUsd}` : "",
        payment_terms: form.paymentTerms,
        signatory_name: form.signatoryName,
      })
    : null;

  const filteredContracts = useMemo(() => {
    const list = workspace?.contracts ?? [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((c) => {
      if (statusFilter !== "All" && c.status !== statusFilter) return false;
      if (q && !`${c.title} ${c.category} ${c.id}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [workspace?.contracts, searchQuery, statusFilter]);

  const activeVersion = useMemo(() => {
    if (!detail) return null;
    return (
      detail.versions.find((v) => v.versionNumber === activeVersionNum) ??
      detail.versions.find((v) => v.versionNumber === detail.contract.currentVersion) ??
      detail.versions[0] ??
      null
    );
  }, [detail, activeVersionNum]);

  const diffLines = useMemo(() => {
    if (!detail || !showDiff || compareFromVer === null || compareToVer === null) return [];
    const fromV = detail.versions.find((v) => v.versionNumber === compareFromVer);
    const toV = detail.versions.find((v) => v.versionNumber === compareToVer);
    if (!fromV || !toV) return [];
    return computeVersionLineDiff(fromV.renderedText, toV.renderedText);
  }, [detail, showDiff, compareFromVer, compareToVer]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      const partiesToSave = createParties.map((p, idx) => ({
        ...p,
        signingOrder: p.signingOrder || idx + 1,
      }));
      const primary = partiesToSave[0] ?? {
        fullName: form.recipientName,
        email: form.recipientEmail,
        organization: form.recipientOrg,
      };
      const res = await createContractDraftFn({
        data: {
          templateId: form.templateId,
          proposalId: form.proposalId || null,
          clientId: form.clientId || null,
          linkedLeadId: form.linkedLeadId || null,
          title: form.title,
          category: form.category,
          contractAmountUsd: form.contractAmountUsd ? Number(form.contractAmountUsd) : null,
          paymentTerms: form.paymentTerms,
          startDate: form.startDate,
          recipientName: form.recipientName || primary.fullName,
          recipientEmail: form.recipientEmail || primary.email,
          recipientOrg: form.recipientOrg || primary.organization || "",
          ...(partiesToSave.some((p) => p.fullName.trim() && p.email.trim())
            ? { parties: partiesToSave }
            : {}),
          placeholders: {
            start_date: form.startDate,
            company_name: form.recipientOrg,
            client_name: form.recipientName,
            project_title: form.projectTitle || form.title,
            contract_amount: form.contractAmountUsd ? `$${form.contractAmountUsd}` : "",
            payment_terms: form.paymentTerms,
            signatory_name: form.signatoryName,
          },
        },
      });
      toast.success(`Draft v1 created (SHA-256: ${res.sha256Hash.slice(0, 10)}…)`);
      setCreating(false);
      setPrefillBanner(null);
      await loadWorkspace();
      await loadDetail(res.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create draft.");
    }
  }

  async function handleSaveDraftEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    try {
      const res = await updateContractDraftFn({
        data: {
          contractId: detail.contract.id,
          title: draftEditForm.title,
          contractAmountUsd: draftEditForm.contractAmountUsd
            ? Number(draftEditForm.contractAmountUsd)
            : null,
          paymentTerms: draftEditForm.paymentTerms,
          startDate: draftEditForm.startDate,
          renderedTextOverride: draftEditForm.renderedTextOverride,
        },
      });
      toast.success(
        `Draft v${res.versionNumber} updated (SHA-256: ${res.sha256Hash.slice(0, 10)}…)`,
      );
      setEditingDraft(false);
      await loadWorkspace();
      await loadDetail(detail.contract.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update draft.");
    }
  }

  async function handleCreateAmendment(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    try {
      const res = await createContractAmendmentFn({
        data: {
          contractId: detail.contract.id,
          ...(amendForm.title ? { title: amendForm.title } : {}),
          contractAmountUsd: amendForm.contractAmountUsd
            ? Number(amendForm.contractAmountUsd)
            : detail.contract.contractAmountUsd,
          paymentTerms: amendForm.paymentTerms,
          startDate: amendForm.startDate,
          amendmentNotes: amendForm.amendmentNotes,
          ...(amendForm.renderedTextOverride
            ? { renderedTextOverride: amendForm.renderedTextOverride }
            : {}),
        },
      });
      toast.success(
        `Amendment Draft v${res.versionNumber} created (v${res.previousVersion} remains locked).`,
      );
      setAmending(false);
      await loadWorkspace();
      await loadDetail(detail.contract.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create amendment version.");
    }
  }

  async function handleSaveParties(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    try {
      await saveContractPartiesFn({
        data: {
          contractId: detail.contract.id,
          parties: partyDrafts,
        },
      });
      toast.success("Signing parties updated.");
      setEditingParties(false);
      await loadDetail(detail.contract.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save parties.");
    }
  }

  async function handleInspectEvidence(contractId: string) {
    try {
      const res = await inspectContractEvidenceFn({ data: { contractId } });
      setEvidence(res.evidence);
      toast.success("SHA-256 integrity & signature evidence inspected.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Evidence inspection failed.");
    }
  }

  async function handleTransition(contractId: string, toStatus: ContractStatus) {
    try {
      await transitionContractFn({ data: { contractId, toStatus } });
      toast.success(`Contract moved to ${toStatus}`);
      await loadWorkspace();
      await loadDetail(contractId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Transition rejected.");
    }
  }

  async function handleCreateProjectFromContract(contractId: string) {
    setCreatingProjectFromContract(true);
    try {
      const res = await createProjectFromSourceFn({
        data: { sourceType: "contract", sourceId: contractId },
      });
      toast.success(`Created project ${res.project.referenceCode}: ${res.project.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create project from contract.");
    } finally {
      setCreatingProjectFromContract(false);
    }
  }

  async function handleCreateInvoiceFromContract(contractId: string) {
    setCreatingInvoiceFromContract(true);
    try {
      const res = await createInvoiceFromSourceFn({
        data: { sourceType: "contract", sourceId: contractId },
      });
      toast.success(`Created draft invoice ${res.invoice.referenceCode}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to create draft invoice from contract.",
      );
    } finally {
      setCreatingInvoiceFromContract(false);
    }
  }

  if (loading && !workspace) {
    return (
      <div className="admin-ui-page">
        <div className="admin-ui-card" style={{ padding: "2rem" }}>
          Loading Contract Lifecycle Management workspace...
        </div>
      </div>
    );
  }

  const currentVersionRow = detail?.versions.find(
    (v) => v.versionNumber === detail.contract.currentVersion,
  );
  const canEditCurrentDraft =
    detail?.contract.status === "Draft" &&
    !detail.contract.providerEnvelopeId &&
    currentVersionRow &&
    !currentVersionRow.isLocked;

  return (
    <div className="admin-ui-page">
      <div className="admin-ui-header">
        <div>
          <p className="admin-ui-eyebrow">CONTRACT LIFECYCLE MANAGEMENT</p>
          <h1>Contracts &amp; Verified E-Signatures</h1>
          <p className="admin-ui-desc">
            Versioned agreements, dual-gated signatory approvals, multi-party signing, and private
            PDF draft previews.
          </p>
        </div>
        <div className="admin-ui-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void loadWorkspace()}
            style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}
          >
            <RefreshCw size={15} /> Refresh
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setCreating((v) => !v)}
            style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}
          >
            <Plus size={16} /> New Draft
          </button>
        </div>
      </div>

      {/* Provider approval gate banner */}
      <div
        style={{
          padding: "0.95rem 1.2rem",
          borderRadius: "12px",
          background: workspace?.esign.enabled ? "#dcfce7" : "#fef3c7",
          border: `1px solid ${workspace?.esign.enabled ? "#86efac" : "#fcd34d"}`,
          color: workspace?.esign.enabled ? "#166534" : "#92400e",
          display: "flex",
          gap: "0.75rem",
          alignItems: "center",
          fontSize: "0.9rem",
        }}
      >
        <ShieldAlert size={20} style={{ flexShrink: 0 }} />
        <span>
          {workspace?.esign.enabled
            ? `Active E-Signature Provider: ${workspace.esign.provider}`
            : "E-Signature Provider Disabled (ESIGN_ENABLED=false, ESIGN_PROVIDER=none) — Pending Approval. Prepare, preview, version (v2+), and internally approve drafts now; live signing requires legal review and verified provider webhook evidence."}
        </span>
      </div>

      {/* Tabs */}
      <div
        style={{
          display: "flex",
          gap: "0.5rem",
          borderBottom: "1px solid var(--border)",
          overflowX: "auto",
        }}
      >
        {(
          [
            ["contracts", "Contracts", FileSignature],
            ["templates", "Template Library", FileText],
            ["providers", "E-Sign Providers", ShieldAlert],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem",
              padding: "0.65rem 1rem",
              border: "none",
              background: "transparent",
              cursor: "pointer",
              fontWeight: tab === key ? 700 : 500,
              color: tab === key ? "#5b21b6" : "inherit",
              borderBottom: tab === key ? "2px solid #6d28d9" : "2px solid transparent",
              whiteSpace: "nowrap",
            }}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>

      {/* Create Draft Form */}
      {creating && (
        <form
          onSubmit={handleCreate}
          className="surface-card"
          style={{ padding: "1.25rem", display: "grid", gap: "1rem" }}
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
            <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Create Contract Draft (v1)</h2>
            <span style={{ fontSize: "0.78rem", color: "#6b7280" }}>
              Optional manual prefill from Accepted Proposals or CRM Clients
            </span>
          </div>

          {prefillBanner && (
            <div
              style={{
                padding: "0.7rem 0.9rem",
                borderRadius: "8px",
                background: "#ede9fe",
                color: "#4c1d95",
                fontSize: "0.84rem",
              }}
            >
              {prefillBanner}
            </div>
          )}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "0.85rem",
            }}
          >
            <label>
              Prefill from Accepted Proposal (Optional)
              <select
                value={form.proposalId}
                onChange={(e) => void applyProposalPrefill(e.target.value)}
              >
                <option value="">— None (Manual Entry) —</option>
                {(workspace?.acceptedProposals ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.referenceCode} · {p.title} (${p.contractAmountUsd.toLocaleString("en-US")})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Link CRM Client (Optional)
              <select
                value={form.clientId}
                onChange={(e) => applyClientPrefill(e.target.value, workspace)}
              >
                <option value="">— None —</option>
                {(workspace?.clients ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName} ({c.email})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Template
              <select
                value={form.templateId}
                onChange={(e) => {
                  const tpl = workspace?.templates.find((t) => t.id === e.target.value);
                  setForm((f) => ({
                    ...f,
                    templateId: e.target.value,
                    category: (tpl?.category as ContractCategory) ?? f.category,
                  }));
                }}
              >
                {workspace?.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.approvalStatus})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Category
              <select
                value={form.category}
                onChange={(e) =>
                  setForm((f) => ({ ...f, category: e.target.value as ContractCategory }))
                }
              >
                {CONTRACT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Agreement Title *
              <input
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Acme Corp — DB Health Audit SOW"
              />
            </label>
            <label>
              Primary Recipient Name *
              <input
                required
                value={form.recipientName}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm((f) => ({ ...f, recipientName: val }));
                  setCreateParties((prev) =>
                    prev.map((p, idx) => (idx === 0 ? { ...p, fullName: val } : p)),
                  );
                }}
              />
            </label>
            <label>
              Primary Recipient Email *
              <input
                required
                type="email"
                value={form.recipientEmail}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm((f) => ({ ...f, recipientEmail: val }));
                  setCreateParties((prev) =>
                    prev.map((p, idx) => (idx === 0 ? { ...p, email: val } : p)),
                  );
                }}
              />
            </label>
            <label>
              Company / Organization
              <input
                value={form.recipientOrg}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm((f) => ({ ...f, recipientOrg: val }));
                  setCreateParties((prev) =>
                    prev.map((p, idx) => (idx === 0 ? { ...p, organization: val } : p)),
                  );
                }}
              />
            </label>
            <label>
              Amount (USD)
              <input
                type="number"
                min="0"
                value={form.contractAmountUsd}
                onChange={(e) => setForm((f) => ({ ...f, contractAmountUsd: e.target.value }))}
              />
            </label>
            <label>
              Payment Terms
              <input
                value={form.paymentTerms}
                onChange={(e) => setForm((f) => ({ ...f, paymentTerms: e.target.value }))}
              />
            </label>
            <label>
              Start Date
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
              />
            </label>
            <label>
              Company Signatory Name
              <input
                value={form.signatoryName}
                onChange={(e) => setForm((f) => ({ ...f, signatoryName: e.target.value }))}
              />
            </label>
          </div>

          {/* Multi-party configuration */}
          <div
            style={{
              border: "1px solid var(--border)",
              borderRadius: "8px",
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
                gap: "0.5rem",
              }}
            >
              <strong style={{ fontSize: "0.86rem", display: "inline-flex", gap: "0.35rem" }}>
                <Users size={15} /> Signing Parties ({createParties.length}/6)
              </strong>
              <button
                type="button"
                className="btn-secondary"
                disabled={createParties.length >= 6}
                onClick={() => setCreateParties((prev) => [...prev, EMPTY_PARTY(prev.length + 1)])}
              >
                <Plus size={14} /> Add Party
              </button>
            </div>
            {createParties.map((party, idx) => (
              <div key={idx} className="contracts-party-row contracts-party-row-create">
                <select
                  aria-label={`Party ${idx + 1} Role`}
                  value={party.role}
                  onChange={(e) =>
                    setCreateParties((prev) =>
                      prev.map((p, i) => (i === idx ? { ...p, role: e.target.value } : p)),
                    )
                  }
                >
                  {CONTRACT_PARTY_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <input
                  placeholder="Full name"
                  value={party.fullName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCreateParties((prev) =>
                      prev.map((p, i) => (i === idx ? { ...p, fullName: val } : p)),
                    );
                    if (idx === 0) setForm((f) => ({ ...f, recipientName: val }));
                  }}
                />
                <input
                  type="email"
                  placeholder="Email"
                  value={party.email}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCreateParties((prev) =>
                      prev.map((p, i) => (i === idx ? { ...p, email: val } : p)),
                    );
                    if (idx === 0) setForm((f) => ({ ...f, recipientEmail: val }));
                  }}
                />
                <input
                  placeholder="Organization"
                  value={party.organization ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCreateParties((prev) =>
                      prev.map((p, i) => (i === idx ? { ...p, organization: val } : p)),
                    );
                    if (idx === 0) setForm((f) => ({ ...f, recipientOrg: val }));
                  }}
                />
                <input
                  type="number"
                  min={1}
                  max={6}
                  aria-label={`Party ${idx + 1} Signing Order`}
                  value={party.signingOrder ?? idx + 1}
                  onChange={(e) =>
                    setCreateParties((prev) =>
                      prev.map((p, i) =>
                        i === idx ? { ...p, signingOrder: Number(e.target.value) || 1 } : p,
                      ),
                    )
                  }
                />
                <select
                  aria-label={`Party ${idx + 1} Verification`}
                  value={party.verificationMethod ?? "email_otp"}
                  onChange={(e) =>
                    setCreateParties((prev) =>
                      prev.map((p, i) =>
                        i === idx ? { ...p, verificationMethod: e.target.value } : p,
                      ),
                    )
                  }
                >
                  {VERIFICATION_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={createParties.length <= 1}
                  onClick={() => setCreateParties((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label={`Remove party ${idx + 1}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>

          {preview && (
            <div>
              <strong style={{ fontSize: "0.85rem" }}>Live Safe Preview (HTML Escaped)</strong>
              <pre
                style={{
                  whiteSpace: "pre-wrap",
                  background: "#faf8f5",
                  border: "1px solid var(--border)",
                  padding: "0.9rem",
                  borderRadius: "8px",
                  fontSize: "0.8rem",
                  maxHeight: "220px",
                  overflowY: "auto",
                  marginTop: "0.35rem",
                }}
              >
                {preview.rendered}
              </pre>
            </div>
          )}

          <div style={{ display: "flex", gap: "0.6rem" }}>
            <button type="submit" className="btn-primary">
              Save Draft v1
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setCreating(false);
                setPrefillBanner(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Contracts Tab */}
      {tab === "contracts" && (
        <div className={`contracts-split-grid${detail ? " has-detail" : ""}`}>
          <div
            className="surface-card"
            style={{ padding: "1rem", display: "grid", gap: "0.75rem", minWidth: 0 }}
          >
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              <input
                type="search"
                placeholder="Search title, category, or ID…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ flex: "1 1 180px" }}
              />
              <select
                aria-label="Filter by contract status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="All">All Statuses</option>
                {[
                  "Draft",
                  "Pending Approval",
                  "Approved",
                  "Sent",
                  "Viewed",
                  "Awaiting Signature",
                  "Signed",
                  "Declined",
                  "Expired",
                  "Canceled",
                  "Superseded",
                ].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="admin-table-wrap">
              {filteredContracts.length === 0 ? (
                <p style={{ padding: "1rem", margin: 0 }}>
                  {(workspace?.contracts.length ?? 0) === 0
                    ? "No contracts yet. Click New Draft to prepare your first agreement."
                    : "No contracts match the current filter."}
                </p>
              ) : (
                <table
                  className="admin-table"
                  style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}
                >
                  <thead>
                    <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border)" }}>
                      <th style={{ padding: "0.5rem" }}>Title</th>
                      <th style={{ padding: "0.5rem" }}>Category</th>
                      <th style={{ padding: "0.5rem" }}>Status</th>
                      <th style={{ padding: "0.5rem" }}>Ver</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredContracts.map((c) => (
                      <tr
                        key={c.id}
                        onClick={() => void loadDetail(c.id)}
                        style={{
                          cursor: "pointer",
                          borderBottom: "1px solid var(--border)",
                          background: selectedId === c.id ? "rgba(124,58,237,0.06)" : "transparent",
                        }}
                      >
                        <td style={{ padding: "0.6rem 0.5rem", fontWeight: 600 }}>{c.title}</td>
                        <td style={{ padding: "0.6rem 0.5rem" }}>{c.category}</td>
                        <td style={{ padding: "0.6rem 0.5rem" }}>
                          <StatusBadge status={c.status} />
                        </td>
                        <td style={{ padding: "0.6rem 0.5rem" }}>v{c.currentVersion}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {detail && (
            <div
              className="surface-card"
              style={{ padding: "1.25rem", display: "grid", gap: "1rem", minWidth: 0 }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "0.5rem",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <h3 style={{ margin: 0 }}>{detail.contract.title}</h3>
                  <p style={{ margin: "0.2rem 0 0", fontSize: "0.82rem", opacity: 0.75 }}>
                    {detail.contract.category} · Current v{detail.contract.currentVersion} ·{" "}
                    <code>{detail.contract.id}</code>
                  </p>
                </div>
                <StatusBadge status={detail.contract.status} />
              </div>

              {/* Private Preview & Download Actions */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
                <a
                  className="btn-secondary"
                  href={`/api/contracts/${encodeURIComponent(detail.contract.id)}/preview?version=${activeVersion?.versionNumber ?? detail.contract.currentVersion}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}
                >
                  <ExternalLink size={14} /> Preview PDF (v
                  {activeVersion?.versionNumber ?? detail.contract.currentVersion})
                </a>
                <a
                  className="btn-secondary"
                  href={`/api/contracts/${encodeURIComponent(detail.contract.id)}/preview?version=${activeVersion?.versionNumber ?? detail.contract.currentVersion}&download=1`}
                  style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}
                >
                  <Download size={14} /> Download PDF
                </a>
                <a
                  className="btn-secondary"
                  href={`/api/contracts/${encodeURIComponent(detail.contract.id)}/preview?version=${activeVersion?.versionNumber ?? detail.contract.currentVersion}&format=html`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}
                >
                  <FileText size={14} /> HTML Preview
                </a>
                {detail.contract.signedPdfStorageKey && (
                  <a
                    className="btn-primary"
                    href={`/api/contracts/${encodeURIComponent(detail.contract.id)}/preview?artifact=signed&download=1`}
                    style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}
                  >
                    <FileCheck2 size={14} /> Signed PDF
                  </a>
                )}
              </div>

              {/* Lifecycle & Amendment Actions */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                {detail.contract.status === "Draft" && (
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void handleTransition(detail.contract.id, "Pending Approval")}
                  >
                    <Clock size={14} /> Submit for Approval
                  </button>
                )}
                {canEditCurrentDraft && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setDraftEditForm({
                        title: detail.contract.title,
                        contractAmountUsd:
                          detail.contract.contractAmountUsd !== null
                            ? String(detail.contract.contractAmountUsd)
                            : "",
                        paymentTerms: detail.contract.paymentTerms,
                        startDate: detail.contract.startDate,
                        renderedTextOverride: currentVersionRow.renderedText,
                      });
                      setEditingDraft((v) => !v);
                      setAmending(false);
                    }}
                  >
                    <Pencil size={14} /> Edit Draft v{detail.contract.currentVersion}
                  </button>
                )}
                {detail.contract.status === "Pending Approval" && workspace?.canApprove && (
                  <>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => void handleTransition(detail.contract.id, "Approved")}
                    >
                      <CheckCircle2 size={14} /> Approve Agreement
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void handleTransition(detail.contract.id, "Draft")}
                    >
                      Return to Draft
                    </button>
                  </>
                )}
                {detail.contract.status === "Pending Approval" && !workspace?.canApprove && (
                  <span style={{ fontSize: "0.82rem", color: "#92400e" }}>
                    Awaiting approval from an authorized company signatory (
                    <code>is_authorized_signatory = true</code>).
                  </span>
                )}
                {detail.contract.status === "Approved" && (
                  <Link to="/admin/$section" params={{ section: "recruitment" }}>
                    Open hiring agreements in Recruitment
                  </Link>
                )}
                {(detail.contract.status === "Approved" || detail.contract.status === "Signed") &&
                  hasPermission(workspace?.role, "projects:write") && (
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={creatingProjectFromContract}
                      onClick={() => void handleCreateProjectFromContract(detail.contract.id)}
                      style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}
                    >
                      <FolderKanban size={14} />{" "}
                      {creatingProjectFromContract ? "Creating Project…" : "Create Project"}
                    </button>
                  )}
                {(detail.contract.status === "Approved" || detail.contract.status === "Signed") &&
                  hasPermission(workspace?.role, "finance:read") && (
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={creatingInvoiceFromContract}
                      onClick={() => void handleCreateInvoiceFromContract(detail.contract.id)}
                      style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}
                    >
                      <Receipt size={14} />{" "}
                      {creatingInvoiceFromContract
                        ? "Creating Draft Invoice…"
                        : "Create Draft Invoice"}
                    </button>
                  )}
                {isAmendmentEligibleStatus(detail.contract.status as ContractStatus) && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      const latest = detail.versions[0];
                      setAmendForm({
                        title: detail.contract.title,
                        contractAmountUsd:
                          detail.contract.contractAmountUsd !== null
                            ? String(detail.contract.contractAmountUsd)
                            : "",
                        paymentTerms: detail.contract.paymentTerms,
                        startDate: detail.contract.startDate,
                        amendmentNotes: "",
                        renderedTextOverride: latest?.renderedText ?? "",
                      });
                      setAmending((v) => !v);
                      setEditingDraft(false);
                    }}
                  >
                    <GitBranch size={14} /> Create Amendment (v{detail.contract.currentVersion + 1})
                  </button>
                )}
              </div>

              {/* In-place Edit Draft vN Form */}
              {editingDraft && canEditCurrentDraft && (
                <form
                  onSubmit={handleSaveDraftEdit}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                    padding: "0.9rem",
                    display: "grid",
                    gap: "0.75rem",
                    background: "#faf8f5",
                  }}
                >
                  <strong>Edit Draft v{detail.contract.currentVersion}</strong>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                      gap: "0.65rem",
                    }}
                  >
                    <label>
                      Title
                      <input
                        required
                        value={draftEditForm.title}
                        onChange={(e) => setDraftEditForm((f) => ({ ...f, title: e.target.value }))}
                      />
                    </label>
                    <label>
                      Amount (USD)
                      <input
                        type="number"
                        min="0"
                        value={draftEditForm.contractAmountUsd}
                        onChange={(e) =>
                          setDraftEditForm((f) => ({ ...f, contractAmountUsd: e.target.value }))
                        }
                      />
                    </label>
                    <label>
                      Payment Terms
                      <input
                        value={draftEditForm.paymentTerms}
                        onChange={(e) =>
                          setDraftEditForm((f) => ({ ...f, paymentTerms: e.target.value }))
                        }
                      />
                    </label>
                    <label>
                      Start Date
                      <input
                        type="date"
                        value={draftEditForm.startDate}
                        onChange={(e) =>
                          setDraftEditForm((f) => ({ ...f, startDate: e.target.value }))
                        }
                      />
                    </label>
                  </div>
                  <label>
                    Agreement Text
                    <textarea
                      rows={8}
                      value={draftEditForm.renderedTextOverride}
                      onChange={(e) =>
                        setDraftEditForm((f) => ({
                          ...f,
                          renderedTextOverride: e.target.value,
                        }))
                      }
                    />
                  </label>
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    <button type="submit" className="btn-primary">
                      Save Draft Changes
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setEditingDraft(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {/* Create v2+ Amendment Draft Form */}
              {amending && (
                <form
                  onSubmit={handleCreateAmendment}
                  style={{
                    border: "1px solid #c4b5fd",
                    borderRadius: "8px",
                    padding: "0.9rem",
                    display: "grid",
                    gap: "0.75rem",
                    background: "#f5f3ff",
                  }}
                >
                  <strong style={{ color: "#4c1d95" }}>
                    New Editable Amendment Draft (v{detail.contract.currentVersion + 1})
                  </strong>
                  <p style={{ margin: 0, fontSize: "0.8rem", color: "#5b21b6" }}>
                    Prior versions (v1..v{detail.contract.currentVersion}) remain locked and
                    immutable. Creating an amendment resets contract status to Draft and requires
                    signatory re-approval.
                  </p>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                      gap: "0.65rem",
                    }}
                  >
                    <label>
                      Amendment Reason / Notes
                      <input
                        placeholder="e.g. Updated milestone payment schedule"
                        value={amendForm.amendmentNotes}
                        onChange={(e) =>
                          setAmendForm((f) => ({ ...f, amendmentNotes: e.target.value }))
                        }
                      />
                    </label>
                    <label>
                      Title
                      <input
                        value={amendForm.title}
                        onChange={(e) => setAmendForm((f) => ({ ...f, title: e.target.value }))}
                      />
                    </label>
                    <label>
                      Amount (USD)
                      <input
                        type="number"
                        min="0"
                        value={amendForm.contractAmountUsd}
                        onChange={(e) =>
                          setAmendForm((f) => ({ ...f, contractAmountUsd: e.target.value }))
                        }
                      />
                    </label>
                    <label>
                      Payment Terms
                      <input
                        value={amendForm.paymentTerms}
                        onChange={(e) =>
                          setAmendForm((f) => ({ ...f, paymentTerms: e.target.value }))
                        }
                      />
                    </label>
                  </div>
                  <label>
                    Amended Agreement Text
                    <textarea
                      rows={8}
                      value={amendForm.renderedTextOverride}
                      onChange={(e) =>
                        setAmendForm((f) => ({ ...f, renderedTextOverride: e.target.value }))
                      }
                    />
                  </label>
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    <button type="submit" className="btn-primary">
                      Create Draft v{detail.contract.currentVersion + 1}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setAmending(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {/* Detail Sub-tabs */}
              <div
                style={{
                  display: "flex",
                  gap: "0.4rem",
                  borderBottom: "1px solid var(--border)",
                  flexWrap: "wrap",
                }}
              >
                {(
                  [
                    ["versions", `Versions (${detail.versions.length})`],
                    ["parties", `Parties (${detail.parties.length})`],
                    ["evidence", `Evidence (${detail.events.length})`],
                    ["audits", `Audit & Approvals (${detail.audits.length})`],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setDetailTab(k)}
                    style={{
                      border: "none",
                      background: "transparent",
                      padding: "0.45rem 0.7rem",
                      cursor: "pointer",
                      fontSize: "0.82rem",
                      fontWeight: detailTab === k ? 700 : 500,
                      color: detailTab === k ? "#5b21b6" : "inherit",
                      borderBottom: detailTab === k ? "2px solid #6d28d9" : "2px solid transparent",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Versions & Diff Tab */}
              {detailTab === "versions" && activeVersion && (
                <div style={{ display: "grid", gap: "0.75rem" }}>
                  <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                    {detail.versions.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        className={
                          activeVersion.versionNumber === v.versionNumber
                            ? "btn-primary"
                            : "btn-secondary"
                        }
                        onClick={() => setActiveVersionNum(v.versionNumber)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.3rem",
                          fontSize: "0.78rem",
                          padding: "0.35rem 0.65rem",
                        }}
                      >
                        {v.isLocked && <Lock size={12} />} v{v.versionNumber} ({v.status})
                      </button>
                    ))}
                    {detail.versions.length >= 2 && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setShowDiff((s) => !s)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.3rem",
                          fontSize: "0.78rem",
                          padding: "0.35rem 0.65rem",
                        }}
                      >
                        <FileDiff size={13} /> {showDiff ? "Hide Diff" : "Compare Versions"}
                      </button>
                    )}
                  </div>

                  {showDiff && detail.versions.length >= 2 && (
                    <div
                      style={{
                        border: "1px solid var(--border)",
                        borderRadius: "8px",
                        padding: "0.75rem",
                        display: "grid",
                        gap: "0.5rem",
                      }}
                    >
                      <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                        <span style={{ fontSize: "0.78rem", fontWeight: 600 }}>Compare</span>
                        <select
                          aria-label="Compare base version"
                          value={compareFromVer ?? ""}
                          onChange={(e) => setCompareFromVer(Number(e.target.value))}
                        >
                          {detail.versions.map((v) => (
                            <option key={v.id} value={v.versionNumber}>
                              v{v.versionNumber} ({v.status})
                            </option>
                          ))}
                        </select>
                        <span style={{ fontSize: "0.78rem" }}>→</span>
                        <select
                          aria-label="Compare target version"
                          value={compareToVer ?? ""}
                          onChange={(e) => setCompareToVer(Number(e.target.value))}
                        >
                          {detail.versions.map((v) => (
                            <option key={v.id} value={v.versionNumber}>
                              v{v.versionNumber} ({v.status})
                            </option>
                          ))}
                        </select>
                      </div>
                      <pre
                        style={{
                          margin: 0,
                          maxHeight: "200px",
                          overflowY: "auto",
                          fontSize: "0.76rem",
                          background: "#fafafa",
                          padding: "0.6rem",
                          borderRadius: "6px",
                        }}
                      >
                        {diffLines.map((d, idx) => (
                          <div
                            key={idx}
                            style={{
                              backgroundColor:
                                d.kind === "added"
                                  ? "#dcfce7"
                                  : d.kind === "removed"
                                    ? "#fee2e2"
                                    : "transparent",
                              color:
                                d.kind === "added"
                                  ? "#166534"
                                  : d.kind === "removed"
                                    ? "#991b1b"
                                    : "inherit",
                            }}
                          >
                            {d.kind === "added" ? "+ " : d.kind === "removed" ? "- " : "  "}
                            {d.line}
                          </div>
                        ))}
                      </pre>
                    </div>
                  )}

                  <div>
                    <strong style={{ fontSize: "0.8rem" }}>
                      v{activeVersion.versionNumber} SHA-256:{" "}
                      <code>{activeVersion.sha256Hash.slice(0, 24)}…</code>{" "}
                      {activeVersion.isLocked ? "(LOCKED)" : "(Editable Draft)"}
                    </strong>
                    <pre
                      style={{
                        whiteSpace: "pre-wrap",
                        background: "#faf8f5",
                        border: "1px solid var(--border)",
                        padding: "0.75rem",
                        borderRadius: "8px",
                        fontSize: "0.78rem",
                        maxHeight: "240px",
                        overflowY: "auto",
                        marginTop: "0.35rem",
                      }}
                    >
                      {activeVersion.renderedText}
                    </pre>
                  </div>
                </div>
              )}

              {/* Parties Tab */}
              {detailTab === "parties" && (
                <div style={{ display: "grid", gap: "0.75rem" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "0.5rem",
                    }}
                  >
                    <strong style={{ fontSize: "0.84rem" }}>Assigned Signing Parties</strong>
                    {detail.contract.status === "Draft" && !detail.contract.providerEnvelopeId && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          setPartyDrafts(
                            detail.parties.map((p) => ({
                              role: p.role,
                              fullName: p.fullName,
                              email: p.email,
                              organization: p.organization,
                              signingOrder: p.signingOrder,
                              verificationMethod: p.verificationMethod,
                            })),
                          );
                          setEditingParties((v) => !v);
                        }}
                      >
                        <Pencil size={13} /> {editingParties ? "Cancel" : "Manage Parties"}
                      </button>
                    )}
                  </div>

                  {!editingParties ? (
                    <div className="admin-table-wrap">
                      <table
                        className="admin-table"
                        style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}
                      >
                        <thead>
                          <tr
                            style={{ textAlign: "left", borderBottom: "1px solid var(--border)" }}
                          >
                            <th style={{ padding: "0.4rem" }}>#</th>
                            <th style={{ padding: "0.4rem" }}>Role</th>
                            <th style={{ padding: "0.4rem" }}>Name</th>
                            <th style={{ padding: "0.4rem" }}>Email</th>
                            <th style={{ padding: "0.4rem" }}>Method</th>
                            <th style={{ padding: "0.4rem" }}>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.parties.map((p) => (
                            <tr key={p.id} style={{ borderBottom: "1px solid var(--border)" }}>
                              <td style={{ padding: "0.4rem" }}>{p.signingOrder}</td>
                              <td style={{ padding: "0.4rem" }}>{p.role}</td>
                              <td style={{ padding: "0.4rem", fontWeight: 600 }}>
                                {p.fullName}
                                {p.organization ? ` (${p.organization})` : ""}
                              </td>
                              <td style={{ padding: "0.4rem" }}>{p.email}</td>
                              <td style={{ padding: "0.4rem" }}>{p.verificationMethod}</td>
                              <td style={{ padding: "0.4rem" }}>
                                <StatusBadge status={p.status} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <form onSubmit={handleSaveParties} style={{ display: "grid", gap: "0.55rem" }}>
                      {partyDrafts.map((p, idx) => (
                        <div key={idx} className="contracts-party-row">
                          <select
                            value={p.role}
                            onChange={(e) =>
                              setPartyDrafts((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, role: e.target.value } : x,
                                ),
                              )
                            }
                          >
                            {CONTRACT_PARTY_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                          <input
                            required
                            placeholder="Full name"
                            value={p.fullName}
                            onChange={(e) =>
                              setPartyDrafts((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, fullName: e.target.value } : x,
                                ),
                              )
                            }
                          />
                          <input
                            required
                            type="email"
                            placeholder="Email"
                            value={p.email}
                            onChange={(e) =>
                              setPartyDrafts((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, email: e.target.value } : x,
                                ),
                              )
                            }
                          />
                          <input
                            placeholder="Organization"
                            value={p.organization ?? ""}
                            onChange={(e) =>
                              setPartyDrafts((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, organization: e.target.value } : x,
                                ),
                              )
                            }
                          />
                          <input
                            type="number"
                            min={1}
                            max={6}
                            value={p.signingOrder ?? idx + 1}
                            onChange={(e) =>
                              setPartyDrafts((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? { ...x, signingOrder: Number(e.target.value) || 1 }
                                    : x,
                                ),
                              )
                            }
                          />
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={partyDrafts.length <= 1}
                            onClick={() =>
                              setPartyDrafts((prev) => prev.filter((_, i) => i !== idx))
                            }
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                      <div style={{ display: "flex", gap: "0.5rem" }}>
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={partyDrafts.length >= 6}
                          onClick={() =>
                            setPartyDrafts((prev) => [...prev, EMPTY_PARTY(prev.length + 1)])
                          }
                        >
                          <Plus size={13} /> Add Party
                        </button>
                        <button type="submit" className="btn-primary">
                          Save Parties
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Evidence & Signatures Tab */}
              {detailTab === "evidence" && (
                <div style={{ display: "grid", gap: "0.75rem", fontSize: "0.82rem" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "0.5rem",
                    }}
                  >
                    <div>
                      <strong>Provider:</strong> {detail.contract.provider} ·{" "}
                      <strong>Envelope:</strong>{" "}
                      <code>{detail.contract.providerEnvelopeId || "none"}</code>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void handleInspectEvidence(detail.contract.id)}
                      style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}
                    >
                      <ShieldCheck size={14} /> Verify SHA-256 &amp; Evidence
                    </button>
                  </div>

                  {evidence && (
                    <div
                      style={{
                        border: "1px solid #86efac",
                        background: "#f0fdf4",
                        borderRadius: "8px",
                        padding: "0.75rem",
                        display: "grid",
                        gap: "0.4rem",
                      }}
                    >
                      <div>
                        <strong>Signed PDF Artifact Integrity:</strong>{" "}
                        <code>{evidence.signedArtifactStatus}</code>
                      </div>
                      {evidence.versionsIntegrity.map((vi) => (
                        <div key={vi.versionNumber}>
                          v{vi.versionNumber} ({vi.status}):{" "}
                          <strong>{vi.integrityValid ? "SHA-256 VALID" : "MISMATCH"}</strong> ·{" "}
                          <code>{vi.sha256Hash.slice(0, 16)}…</code>
                        </div>
                      ))}
                    </div>
                  )}

                  <div>
                    <strong>Verified Signature Events ({detail.events.length})</strong>
                    {detail.events.length === 0 ? (
                      <p style={{ margin: "0.25rem 0 0", opacity: 0.7 }}>
                        No verified webhook or provider signature events recorded yet.
                      </p>
                    ) : (
                      <ul style={{ margin: "0.35rem 0 0", paddingLeft: "1.1rem" }}>
                        {detail.events.map((ev) => (
                          <li key={ev.id}>
                            <strong>{ev.provider}</strong> · {ev.eventType} (event{" "}
                            <code>{ev.providerEventId}</code>) · verified:{" "}
                            {ev.verified ? "yes" : "no"}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <strong>Signing Requests ({detail.signingRequests?.length ?? 0})</strong>
                    {(detail.signingRequests?.length ?? 0) === 0 ? (
                      <p style={{ margin: "0.25rem 0 0", opacity: 0.7 }}>
                        No signing requests dispatched yet.
                      </p>
                    ) : (
                      <ul style={{ margin: "0.35rem 0 0", paddingLeft: "1.1rem" }}>
                        {detail.signingRequests?.map((sr) => (
                          <li key={sr.id}>
                            {sr.provider} · {sr.verificationMethod} · <strong>{sr.status}</strong>{" "}
                            (tx: <code>{sr.providerTransactionId || "-"}</code>)
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              {/* Audit & Approvals Tab */}
              {detailTab === "audits" && (
                <div style={{ display: "grid", gap: "0.75rem" }}>
                  <div>
                    <strong style={{ fontSize: "0.82rem" }}>Signatory Approvals</strong>
                    {detail.approvals.length === 0 ? (
                      <p style={{ margin: "0.25rem 0 0", fontSize: "0.78rem", opacity: 0.7 }}>
                        No approval decisions recorded yet.
                      </p>
                    ) : (
                      <ul
                        style={{
                          margin: "0.35rem 0 0",
                          paddingLeft: "1.1rem",
                          fontSize: "0.78rem",
                        }}
                      >
                        {detail.approvals.map((ap) => (
                          <li key={ap.id}>
                            <strong>{ap.decision}</strong> v{ap.versionNumber} ({ap.actorRole})
                            {ap.notes ? ` — ${ap.notes}` : ""}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <strong style={{ fontSize: "0.82rem" }}>Audit Timeline</strong>
                    <ul
                      style={{ margin: "0.4rem 0 0", paddingLeft: "1.1rem", fontSize: "0.78rem" }}
                    >
                      {detail.audits.map((a) => (
                        <li key={a.id}>
                          <strong>{a.action}</strong> ({a.fromStatus || "new"} → {a.toStatus}){" "}
                          {a.details ? `— ${a.details}` : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Template Library Tab */}
      {tab === "templates" && (
        <div style={{ display: "grid", gap: "0.9rem" }}>
          {workspace?.canApprove && (
            <details className="surface-card" style={{ padding: "1rem" }}>
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                Add reviewed contract template
              </summary>
              <form
                style={{ display: "grid", gap: "0.7rem", marginTop: "0.75rem" }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const formEl = e.currentTarget;
                  const fields = new FormData(formEl);
                  try {
                    await saveContractTemplateFn({
                      data: {
                        name: String(fields.get("name")),
                        category: String(fields.get("category")) as ContractCategory,
                        description: String(fields.get("review")),
                        bodyText: String(fields.get("body")),
                        approvalStatus: "Approved",
                      },
                    });
                    formEl.reset();
                    await loadWorkspace();
                    toast.success("Approved template saved");
                  } catch (error) {
                    toast.error(String(error));
                  }
                }}
              >
                <label>
                  Template name
                  <input name="name" required />
                </label>
                <label>
                  Engagement
                  <select name="category">
                    {CONTRACT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Legal review reference
                  <input name="review" required />
                </label>
                <label>
                  Reviewed agreement text
                  <textarea name="body" rows={10} required />
                </label>
                <label style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
                  <input type="checkbox" required /> I confirm this version has legal approval.
                </label>
                <button type="submit" className="btn-primary">
                  Approve template
                </button>
              </form>
            </details>
          )}
          {workspace?.templates.map((t) => (
            <div key={t.id} className="surface-card" style={{ padding: "1rem 1.2rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem" }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: "1rem" }}>{t.name}</h3>
                  <p style={{ margin: "0.2rem 0 0", fontSize: "0.82rem", opacity: 0.78 }}>
                    {t.category} · v{t.version} · {t.description}
                  </p>
                </div>
                <StatusBadge status={t.approvalStatus} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Providers Tab */}
      {tab === "providers" && (
        <div className="surface-card admin-table-wrap" style={{ padding: "1rem" }}>
          <table
            className="admin-table"
            style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}
          >
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border)" }}>
                <th style={{ padding: "0.5rem" }}>Provider</th>
                <th style={{ padding: "0.5rem" }}>Key Strength</th>
                <th style={{ padding: "0.5rem" }}>Identity Verification</th>
                <th style={{ padding: "0.5rem" }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {workspace?.providers.map((p) => (
                <tr key={p.provider} style={{ borderBottom: "1px solid var(--border)" }}>
                  <td style={{ padding: "0.6rem 0.5rem", fontWeight: 600 }}>{p.label}</td>
                  <td style={{ padding: "0.6rem 0.5rem" }}>{p.strength}</td>
                  <td style={{ padding: "0.6rem 0.5rem" }}>{p.verification}</td>
                  <td style={{ padding: "0.6rem 0.5rem" }}>
                    <StatusBadge status={p.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

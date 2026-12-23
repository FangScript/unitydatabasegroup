import { useEffect, useState } from "react";
import {
  FileSignature,
  FileText,
  ShieldAlert,
  Plus,
  CheckCircle2,
  Clock,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import {
  createContractDraftFn,
  getContractDetailFn,
  getContractsWorkspaceFn,
  saveContractTemplateFn,
  transitionContractFn,
} from "@/lib/contracts-admin";
import {
  CONTRACT_CATEGORIES,
  renderContractTemplate,
  type ContractCategory,
  type ContractStatus,
} from "@/lib/contracts";

type WorkspaceData = Awaited<ReturnType<typeof getContractsWorkspaceFn>>;
type DetailData = Awaited<ReturnType<typeof getContractDetailFn>>["detail"];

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
      }}
    >
      {status}
    </span>
  );
}

export function ContractsManager() {
  const [tab, setTab] = useState<"contracts" | "templates" | "providers">("contracts");
  const [loading, setLoading] = useState(true);
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailData | null>(null);
  const [creating, setCreating] = useState(false);

  const [form, setForm] = useState({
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
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load contracts workspace.");
    } finally {
      setLoading(false);
    }
  }

  async function loadDetail(id: string) {
    setSelectedId(id);
    try {
      const res = await getContractDetailFn({ data: { contractId: id } });
      setDetail(res.detail);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load contract details.");
    }
  }

  useEffect(() => {
    void loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await createContractDraftFn({
        data: {
          templateId: form.templateId,
          title: form.title,
          category: form.category,
          contractAmountUsd: form.contractAmountUsd ? Number(form.contractAmountUsd) : null,
          paymentTerms: form.paymentTerms,
          startDate: form.startDate,
          recipientName: form.recipientName,
          recipientEmail: form.recipientEmail,
          recipientOrg: form.recipientOrg,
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
      toast.success(`Draft created (SHA-256: ${res.sha256Hash.slice(0, 10)}…)`);
      setCreating(false);
      await loadWorkspace();
      await loadDetail(res.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create draft.");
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

  if (loading && !workspace) {
    return (
      <div className="admin-card" style={{ padding: "2rem" }}>
        Loading Contract Lifecycle Management workspace...
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div>
          <p style={{ fontSize: "0.75rem", fontWeight: 700, color: "#6d28d9", margin: 0 }}>
            CONTRACT LIFECYCLE MANAGEMENT
          </p>
          <h1 style={{ margin: "0.2rem 0 0", fontSize: "1.6rem" }}>
            Contracts &amp; Verified E-Signatures
          </h1>
        </div>
        <div style={{ display: "flex", gap: "0.6rem" }}>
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
            : "E-Signature Provider Disabled — Pending Approval. You can prepare, preview, version, and internally approve drafts now. Live signing requires provider selection and legal review."}
        </span>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: "0.5rem", borderBottom: "1px solid var(--border)" }}>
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
          <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Create Contract Draft (v1)</h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "0.85rem",
            }}
          >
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
                    {t.name}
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
              Recipient Name *
              <input
                required
                value={form.recipientName}
                onChange={(e) => setForm((f) => ({ ...f, recipientName: e.target.value }))}
              />
            </label>
            <label>
              Recipient Email *
              <input
                required
                type="email"
                value={form.recipientEmail}
                onChange={(e) => setForm((f) => ({ ...f, recipientEmail: e.target.value }))}
              />
            </label>
            <label>
              Company / Organization
              <input
                value={form.recipientOrg}
                onChange={(e) => setForm((f) => ({ ...f, recipientOrg: e.target.value }))}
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
              Start Date
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
              />
            </label>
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
            <button type="button" className="btn-secondary" onClick={() => setCreating(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Contracts Tab */}
      {tab === "contracts" && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: detail ? "1.1fr 1fr" : "1fr",
            gap: "1rem",
            alignItems: "start",
          }}
        >
          <div className="surface-card" style={{ padding: "1rem", overflowX: "auto" }}>
            {(workspace?.contracts.length ?? 0) === 0 ? (
              <p style={{ padding: "1rem", margin: 0 }}>
                No contracts yet. Click <strong>New Draft</strong> to prepare your first agreement.
              </p>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                <thead>
                  <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border)" }}>
                    <th style={{ padding: "0.5rem" }}>Title</th>
                    <th style={{ padding: "0.5rem" }}>Category</th>
                    <th style={{ padding: "0.5rem" }}>Status</th>
                    <th style={{ padding: "0.5rem" }}>Ver</th>
                  </tr>
                </thead>
                <tbody>
                  {workspace?.contracts.map((c) => (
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

          {detail && (
            <div
              className="surface-card"
              style={{ padding: "1.25rem", display: "grid", gap: "1rem" }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                <div>
                  <h3 style={{ margin: 0 }}>{detail.contract.title}</h3>
                  <p style={{ margin: "0.2rem 0 0", fontSize: "0.82rem", opacity: 0.75 }}>
                    {detail.contract.category} · v{detail.contract.currentVersion}
                  </p>
                </div>
                <StatusBadge status={detail.contract.status} />
              </div>

              {/* Lifecycle Actions */}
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
                  <a href="/admin/recruitment">Open hiring agreements in Recruitment</a>
                )}
              </div>

              {detail.versions[0] && (
                <div>
                  <strong style={{ fontSize: "0.8rem" }}>
                    Document SHA-256: <code>{detail.versions[0].sha256Hash.slice(0, 20)}…</code>{" "}
                    {detail.versions[0].isLocked ? "(LOCKED)" : "(Editable Draft)"}
                  </strong>
                  <pre
                    style={{
                      whiteSpace: "pre-wrap",
                      background: "#faf8f5",
                      border: "1px solid var(--border)",
                      padding: "0.75rem",
                      borderRadius: "8px",
                      fontSize: "0.78rem",
                      maxHeight: "200px",
                      overflowY: "auto",
                    }}
                  >
                    {detail.versions[0].renderedText}
                  </pre>
                </div>
              )}

              <div>
                <strong style={{ fontSize: "0.82rem" }}>Audit Timeline</strong>
                <ul style={{ margin: "0.4rem 0 0", paddingLeft: "1.1rem", fontSize: "0.78rem" }}>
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

      {/* Template Library Tab */}
      {tab === "templates" && (
        <div style={{ display: "grid", gap: "0.9rem" }}>
          {workspace?.canApprove && (
            <details>
              <summary>Add reviewed hiring template</summary>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const fields = new FormData(form);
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
                    form.reset();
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
                    <option>Project-Based Contractor Agreement</option>
                    <option>Sales Representative Agreement</option>
                    <option>Employment Agreement</option>
                  </select>
                </label>
                <label>
                  Legal review reference
                  <input name="review" required />
                </label>
                <label>
                  Reviewed agreement text
                  <textarea name="body" rows={12} required />
                </label>
                <label>
                  <input type="checkbox" required /> I confirm this version has legal approval.
                </label>
                <button type="submit" className="button">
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
        <div className="surface-card" style={{ padding: "1rem", overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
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

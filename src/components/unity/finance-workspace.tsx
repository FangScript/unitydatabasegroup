import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  CreditCard,
  DollarSign,
  FileText,
  Plus,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminPage,
  AdminPageHeader,
  AdminSection,
  AdminStatusBadge,
} from "./admin-ui";
import {
  createInvoiceFn,
  createInvoiceFromProjectTimeFn,
  getFinanceWorkspaceFn,
  getInvoiceDetailFn,
  downloadInvoicePdfFn,
  recordExpenseFn,
  recordPaymentFn,
  reviewExpenseFn,
  updateDraftInvoiceFn,
  updateInvoiceStatusFn,
} from "@/lib/finance-admin";

export type FinanceTab = "invoices" | "payments" | "expenses" | "reports";

type FinanceWorkspaceData = Awaited<ReturnType<typeof getFinanceWorkspaceFn>>;
type InvoiceDetailData = Awaited<ReturnType<typeof getInvoiceDetailFn>>;
type ManageableStatus = "Draft" | "Approved" | "Sent" | "Void" | "Archived";

const CURRENCIES = ["USD", "EUR", "GBP", "CAD"] as const;
const INVOICE_STATUS_FILTERS = [
  "All",
  "Draft",
  "Approved",
  "Sent",
  "Partially Paid",
  "Paid",
  "Void",
  "Archived",
] as const;

const PAYMENT_METHODS = ["Bank Transfer", "ACH", "Wire", "Credit Card", "Check"] as const;
const EXPENSE_CATEGORIES = [
  "General",
  "Cloud & Infrastructure",
  "Software",
  "Contractors",
  "Travel",
  "Hardware",
] as const;

function isForbiddenError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /forbidden|unauthorized/i.test(msg);
}

function formatMoney(cents: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
    }).format((cents || 0) / 100);
  } catch {
    return `${currency} ${((cents || 0) / 100).toFixed(2)}`;
  }
}

function statusTone(status: string): "default" | "success" | "warning" | "danger" {
  if (status === "Paid" || status === "Approved" || status === "Completed") return "success";
  if (status === "Sent" || status === "Partially Paid" || status === "Pending") return "warning";
  if (status === "Void" || status === "Rejected") return "danger";
  return "default";
}

function getAvailableTransitions(status: string, paidCents: number): ManageableStatus[] {
  if (status === "Draft") return ["Approved", "Void", "Archived"];
  if (status === "Approved") return ["Sent", "Draft", "Void", "Archived"];
  if (status === "Sent") return paidCents > 0 ? [] : ["Void", "Archived"];
  if (status === "Partially Paid" || status === "Paid" || status === "Void") return ["Archived"];
  return [];
}

function transitionLabel(nextStatus: ManageableStatus): string {
  if (nextStatus === "Approved") return "Approve";
  if (nextStatus === "Sent") return "Mark Sent";
  if (nextStatus === "Draft") return "Revert to Draft";
  if (nextStatus === "Void") return "Void";
  return "Archive";
}

interface DraftLineItem {
  id: string;
  description: string;
  quantity: string;
  unitPriceDollars: string;
}

export function FinanceWorkspace({
  activeTab = "invoices",
  selectedInvoiceId,
  onNavigate,
}: {
  activeTab?: FinanceTab;
  selectedInvoiceId?: string | undefined;
  onNavigate?: (next: { tab: FinanceTab; invoiceId?: string | undefined }) => void;
}) {
  const [tab, setTab] = useState<FinanceTab>(activeTab);
  const [currency, setCurrency] = useState<string>("USD");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<FinanceWorkspaceData | null>(null);

  const [detailId, setDetailId] = useState<string | null>(selectedInvoiceId ?? null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [invoiceDetail, setInvoiceDetail] = useState<InvoiceDetailData | null>(null);

  const [showCreateInvoice, setShowCreateInvoice] = useState(false);
  const [submittingInvoice, setSubmittingInvoice] = useState(false);
  const [showBillTime, setShowBillTime] = useState(false);
  const [submittingBillTime, setSubmittingBillTime] = useState(false);
  const [billTimeForm, setBillTimeForm] = useState({
    projectId: "",
    hourlyRateDollars: "150.00",
    title: "",
    dueDate: "",
    taxRatePercent: "0",
    discountDollars: "0",
  });
  const [editingDraft, setEditingDraft] = useState(false);
  const [submittingDraftEdit, setSubmittingDraftEdit] = useState(false);
  const [editDraftForm, setEditDraftForm] = useState({
    title: "",
    clientId: "",
    projectId: "",
    issueDate: "",
    dueDate: "",
    paymentTerms: "Net 30",
    discountDollars: "0",
    taxRatePercent: "0",
    notes: "",
  });
  const [editDraftItems, setEditDraftItems] = useState<DraftLineItem[]>([]);
  const [invoiceForm, setInvoiceForm] = useState({
    title: "",
    clientId: "",
    projectId: "",
    proposalId: "",
    contractId: "",
    currency: "USD",
    discountDollars: "0",
    taxRatePercent: "0",
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: "",
    paymentTerms: "Net 30",
    notes: "",
  });
  const [lineItems, setLineItems] = useState<DraftLineItem[]>([
    { id: "li-1", description: "", quantity: "1", unitPriceDollars: "0.00" },
  ]);

  const [paymentForm, setPaymentForm] = useState({
    amountDollars: "",
    method: "Bank Transfer",
    referenceCode: "",
    notes: "",
  });
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [transitioningId, setTransitioningId] = useState<string | null>(null);

  const [showCreateExpense, setShowCreateExpense] = useState(false);
  const [submittingExpense, setSubmittingExpense] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    projectId: "",
    category: "General",
    vendor: "",
    description: "",
    currency: "USD",
    amountDollars: "",
    incurredDate: new Date().toISOString().slice(0, 10),
  });
  const [reviewingExpenseId, setReviewingExpenseId] = useState<string | null>(null);

  useEffect(() => {
    setTab(activeTab);
  }, [activeTab]);

  useEffect(() => {
    setDetailId(selectedInvoiceId ?? null);
  }, [selectedInvoiceId]);

  const navigateTab = (nextTab: FinanceTab, nextInvoiceId?: string) => {
    setTab(nextTab);
    setDetailId(nextInvoiceId ?? null);
    onNavigate?.({ tab: nextTab, invoiceId: nextInvoiceId });
  };

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await getFinanceWorkspaceFn({
        data: {
          currency,
          ...(statusFilter !== "All" ? { status: statusFilter } : {}),
        },
      });
      setWorkspace(res);
      setForbidden(false);
    } catch (err) {
      if (isForbiddenError(err)) {
        setForbidden(true);
      } else {
        const msg = err instanceof Error ? err.message : "Failed to load finance workspace.";
        setErrorMsg(msg);
        toast.error(msg);
      }
    } finally {
      setLoading(false);
    }
  }, [currency, statusFilter]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const loadInvoiceDetail = useCallback(async (invoiceId: string) => {
    setDetailLoading(true);
    try {
      const res = await getInvoiceDetailFn({ data: { invoiceId } });
      setInvoiceDetail(res);
      setEditingDraft(false);
      setEditDraftForm({
        title: res.invoice.title,
        clientId: res.invoice.clientId ?? "",
        projectId: res.invoice.projectId ?? "",
        issueDate: res.invoice.issueDate ?? "",
        dueDate: res.invoice.dueDate ?? "",
        paymentTerms: res.invoice.paymentTerms ?? "Net 30",
        discountDollars: (Number(res.invoice.discountCents ?? 0) / 100).toFixed(2),
        taxRatePercent: ((res.invoice.taxRateBps ?? 0) / 100).toFixed(2),
        notes: res.invoice.notes ?? "",
      });
      setEditDraftItems(
        res.items.map((it, idx) => ({
          id: it.id || `eli-${idx}`,
          description: it.description,
          quantity: String(it.quantity),
          unitPriceDollars: (Number(it.unitPriceCents) / 100).toFixed(2),
        })),
      );
      const remaining = Math.max(0, res.invoice.totalCents - res.invoice.paidCents);
      setPaymentForm((prev) => ({
        ...prev,
        amountDollars: remaining > 0 ? (remaining / 100).toFixed(2) : "",
      }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load invoice details.");
      setInvoiceDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!detailId || forbidden) {
      setInvoiceDetail(null);
      return;
    }
    void loadInvoiceDetail(detailId);
  }, [detailId, forbidden, loadInvoiceDetail]);

  const clientMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of workspace?.lookups.clients ?? []) {
      map.set(c.id, c.companyName);
    }
    return map;
  }, [workspace?.lookups.clients]);

  const projectMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of workspace?.lookups.projects ?? []) {
      map.set(p.id, `${p.referenceCode} · ${p.name}`);
    }
    return map;
  }, [workspace?.lookups.projects]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (workspace?.invoices ?? []).filter((inv) => {
      if (!q) return true;
      const clientName = inv.clientId ? (clientMap.get(inv.clientId) ?? "") : "";
      return `${inv.referenceCode} ${inv.title} ${inv.status} ${clientName}`
        .toLowerCase()
        .includes(q);
    });
  }, [workspace?.invoices, searchQuery, clientMap]);

  const draftTotals = useMemo(() => {
    const subtotalCents = lineItems.reduce((sum, item) => {
      const qty = Math.max(0, Math.trunc(Number(item.quantity) || 0));
      const unitCents = Math.max(0, Math.round((Number(item.unitPriceDollars) || 0) * 100));
      return sum + qty * unitCents;
    }, 0);
    const discountCents = Math.min(
      subtotalCents,
      Math.max(0, Math.round((Number(invoiceForm.discountDollars) || 0) * 100)),
    );
    const taxRateBps = Math.min(
      10_000,
      Math.max(0, Math.round((Number(invoiceForm.taxRatePercent) || 0) * 100)),
    );
    const taxable = subtotalCents - discountCents;
    const taxCents = Math.round((taxable * taxRateBps) / 10_000);
    return {
      subtotalCents,
      discountCents,
      taxRateBps,
      taxCents,
      totalCents: taxable + taxCents,
    };
  }, [lineItems, invoiceForm.discountDollars, invoiceForm.taxRatePercent]);

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    const preparedItems = lineItems
      .filter((li) => li.description.trim().length > 0)
      .map((li) => ({
        description: li.description.trim(),
        quantity: Math.max(1, Math.trunc(Number(li.quantity) || 1)),
        unitPriceCents: Math.max(0, Math.round((Number(li.unitPriceDollars) || 0) * 100)),
      }));

    if (!preparedItems.length) {
      toast.error("Add at least one line item with a description.");
      return;
    }

    setSubmittingInvoice(true);
    try {
      const res = await createInvoiceFn({
        data: {
          title: invoiceForm.title.trim(),
          clientId: invoiceForm.clientId || null,
          projectId: invoiceForm.projectId || null,
          proposalId: invoiceForm.proposalId || null,
          contractId: invoiceForm.contractId || null,
          currency: invoiceForm.currency,
          discountCents: draftTotals.discountCents,
          taxRateBps: draftTotals.taxRateBps,
          issueDate: invoiceForm.issueDate,
          dueDate: invoiceForm.dueDate,
          paymentTerms: invoiceForm.paymentTerms,
          notes: invoiceForm.notes,
          items: preparedItems,
        },
      });
      toast.success(`Draft invoice ${res.invoice.referenceCode} created.`);
      setShowCreateInvoice(false);
      setInvoiceForm({
        title: "",
        clientId: "",
        projectId: "",
        proposalId: "",
        contractId: "",
        currency,
        discountDollars: "0",
        taxRatePercent: "0",
        issueDate: new Date().toISOString().slice(0, 10),
        dueDate: "",
        paymentTerms: "Net 30",
        notes: "",
      });
      setLineItems([{ id: "li-1", description: "", quantity: "1", unitPriceDollars: "0.00" }]);
      await loadWorkspace();
      navigateTab("invoices", res.invoice.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create draft invoice.");
    } finally {
      setSubmittingInvoice(false);
    }
  }

  async function handleBillApprovedTime(e: React.FormEvent) {
    e.preventDefault();
    if (!billTimeForm.projectId) {
      toast.error("Select a project first.");
      return;
    }
    const hourlyRateCents = Math.round((Number(billTimeForm.hourlyRateDollars) || 0) * 100);
    if (hourlyRateCents <= 0) {
      toast.error("Hourly rate must be greater than zero.");
      return;
    }
    const taxRateBps = Math.min(
      10_000,
      Math.max(0, Math.round((Number(billTimeForm.taxRatePercent) || 0) * 100)),
    );
    const discountCents = Math.max(
      0,
      Math.round((Number(billTimeForm.discountDollars) || 0) * 100),
    );

    setSubmittingBillTime(true);
    try {
      const res = await createInvoiceFromProjectTimeFn({
        data: {
          projectId: billTimeForm.projectId,
          hourlyRateCents,
          ...(billTimeForm.title.trim() ? { title: billTimeForm.title.trim() } : {}),
          ...(billTimeForm.dueDate ? { dueDate: billTimeForm.dueDate } : {}),
          taxRateBps,
          discountCents,
        },
      });
      toast.success(`Draft invoice ${res.invoice.referenceCode} generated from approved time.`);
      setShowBillTime(false);
      setBillTimeForm({
        projectId: "",
        hourlyRateDollars: "150.00",
        title: "",
        dueDate: "",
        taxRatePercent: "0",
        discountDollars: "0",
      });
      await loadWorkspace();
      navigateTab("invoices", res.invoice.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate invoice from time.");
    } finally {
      setSubmittingBillTime(false);
    }
  }

  async function handleUpdateDraftInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!invoiceDetail) return;
    const preparedItems = editDraftItems
      .filter((li) => li.description.trim().length > 0)
      .map((li) => ({
        description: li.description.trim(),
        quantity: Math.max(1, Math.trunc(Number(li.quantity) || 1)),
        unitPriceCents: Math.max(0, Math.round((Number(li.unitPriceDollars) || 0) * 100)),
      }));

    if (!preparedItems.length) {
      toast.error("Add at least one line item with a description.");
      return;
    }

    const discountCents = Math.max(
      0,
      Math.round((Number(editDraftForm.discountDollars) || 0) * 100),
    );
    const taxRateBps = Math.min(
      10_000,
      Math.max(0, Math.round((Number(editDraftForm.taxRatePercent) || 0) * 100)),
    );

    setSubmittingDraftEdit(true);
    try {
      await updateDraftInvoiceFn({
        data: {
          id: invoiceDetail.invoice.id,
          expectedVersion: invoiceDetail.invoice.version,
          title: editDraftForm.title.trim(),
          clientId: editDraftForm.clientId || null,
          projectId: editDraftForm.projectId || null,
          issueDate: editDraftForm.issueDate,
          dueDate: editDraftForm.dueDate,
          paymentTerms: editDraftForm.paymentTerms,
          discountCents,
          taxRateBps,
          notes: editDraftForm.notes,
          items: preparedItems,
        },
      });
      toast.success("Draft invoice updated.");
      setEditingDraft(false);
      await Promise.all([loadWorkspace(), loadInvoiceDetail(invoiceDetail.invoice.id)]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update draft invoice.");
    } finally {
      setSubmittingDraftEdit(false);
    }
  }

  async function handleTransitionStatus(
    id: string,
    expectedVersion: number,
    nextStatus: ManageableStatus,
  ) {
    setTransitioningId(id);
    try {
      const res = await updateInvoiceStatusFn({
        data: { id, expectedVersion, nextStatus },
      });
      toast.success(`Invoice ${res.invoice.referenceCode} moved to ${res.invoice.status}.`);
      await Promise.all([loadWorkspace(), loadInvoiceDetail(id)]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update invoice status.");
    } finally {
      setTransitioningId(null);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!invoiceDetail) return;
    const amountCents = Math.round((Number(paymentForm.amountDollars) || 0) * 100);
    if (amountCents <= 0) {
      toast.error("Payment amount must be greater than zero.");
      return;
    }

    setSubmittingPayment(true);
    try {
      await recordPaymentFn({
        data: {
          invoiceId: invoiceDetail.invoice.id,
          amountCents,
          method: paymentForm.method,
          referenceCode: paymentForm.referenceCode.trim(),
          notes: paymentForm.notes.trim(),
        },
      });
      toast.success("Payment recorded.");
      setPaymentForm({
        amountDollars: "",
        method: "Bank Transfer",
        referenceCode: "",
        notes: "",
      });
      await Promise.all([loadWorkspace(), loadInvoiceDetail(invoiceDetail.invoice.id)]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to record payment.");
    } finally {
      setSubmittingPayment(false);
    }
  }

  async function handleRecordExpense(e: React.FormEvent) {
    e.preventDefault();
    const amountCents = Math.round((Number(expenseForm.amountDollars) || 0) * 100);
    if (amountCents <= 0) {
      toast.error("Expense amount must be greater than zero.");
      return;
    }

    setSubmittingExpense(true);
    try {
      await recordExpenseFn({
        data: {
          projectId: expenseForm.projectId || null,
          category: expenseForm.category,
          vendor: expenseForm.vendor.trim(),
          description: expenseForm.description.trim(),
          currency: expenseForm.currency,
          amountCents,
          incurredDate: expenseForm.incurredDate,
        },
      });
      toast.success("Expense submitted for review.");
      setShowCreateExpense(false);
      setExpenseForm({
        projectId: "",
        category: "General",
        vendor: "",
        description: "",
        currency,
        amountDollars: "",
        incurredDate: new Date().toISOString().slice(0, 10),
      });
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit expense.");
    } finally {
      setSubmittingExpense(false);
    }
  }

  async function handleReviewExpense(id: string, decision: "Approved" | "Rejected") {
    setReviewingExpenseId(id);
    try {
      await reviewExpenseFn({ data: { id, decision } });
      toast.success(`Expense marked ${decision}.`);
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to review expense.");
    } finally {
      setReviewingExpenseId(null);
    }
  }

  if (forbidden) {
    return (
      <AdminPage>
        <AdminPageHeader
          eyebrow="FINANCE & ACCOUNTING"
          title="Finance Workspace"
          description="Invoices, payments, expenses, and live PostgreSQL financial reporting."
        />
        <AdminCard>
          <AdminEmptyState
            title="Access Restricted"
            description="Your role does not include finance:read permission. Contact a Super Admin if you need access to Finance & Accounting."
          />
        </AdminCard>
      </AdminPage>
    );
  }

  const canRead = workspace?.permissions.canRead ?? false;
  const canApprove = workspace?.permissions.canApprove ?? false;
  const summary = workspace?.summary;
  const report = workspace?.report;

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="FINANCE & ACCOUNTING"
        title="Finance Workspace"
        description="Manage invoices, payments, operational expenses, and live currency-scoped financial reports."
        actions={
          <div className="admin-ui-actions">
            <label style={{ minWidth: "110px" }}>
              <span className="sr-only">Report Currency</span>
              <select
                aria-label="Report Currency"
                value={currency}
                onChange={(e) => {
                  const nextCur = e.target.value;
                  setCurrency(nextCur);
                  setInvoiceForm((f) => ({ ...f, currency: nextCur }));
                  setExpenseForm((f) => ({ ...f, currency: nextCur }));
                }}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <AdminButton
              type="button"
              variant="secondary"
              onClick={() => void loadWorkspace()}
              disabled={loading}
            >
              <RefreshCw size={15} /> Refresh
            </AdminButton>
            {canRead && tab === "invoices" && (
              <>
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={() => setShowBillTime((v) => !v)}
                >
                  <Plus size={15} /> Bill Approved Time
                </AdminButton>
                <AdminButton
                  type="button"
                  variant="primary"
                  onClick={() => setShowCreateInvoice((v) => !v)}
                >
                  <Plus size={15} /> New Draft Invoice
                </AdminButton>
              </>
            )}
            {canRead && tab === "expenses" && (
              <AdminButton
                type="button"
                variant="primary"
                onClick={() => setShowCreateExpense((v) => !v)}
              >
                <Plus size={15} /> Submit Expense
              </AdminButton>
            )}
          </div>
        }
      />

      {!canApprove && workspace && (
        <div
          style={{
            padding: "0.75rem 1rem",
            borderRadius: "10px",
            background: "#f5f0ff",
            border: "1px solid var(--admin-border-strong)",
            color: "var(--admin-ink)",
            display: "flex",
            alignItems: "center",
            gap: "0.6rem",
            fontSize: "0.84rem",
          }}
        >
          <ShieldAlert size={17} />
          <span>
            Read &amp; Draft mode: You can draft invoices and submit expenses. Invoice approvals,
            payments, and expense approvals require <strong>finance:approve</strong> (Super Admin).
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="hiring-error-banner" role="alert">
          <span>{errorMsg}</span>
          <AdminButton type="button" variant="secondary" onClick={() => void loadWorkspace()}>
            Retry
          </AdminButton>
        </div>
      )}

      {/* KPI Strip */}
      <div className="dashboard-stats">
        <article className="stat-card">
          <span>Active Invoices ({summary?.currency ?? currency})</span>
          <strong>{summary?.invoiceCount ?? 0}</strong>
        </article>
        <article className="stat-card">
          <span>Total Invoiced</span>
          <strong>{formatMoney(summary?.invoicedCents ?? 0, summary?.currency ?? currency)}</strong>
        </article>
        <article className="stat-card">
          <span>Collected</span>
          <strong>
            {formatMoney(summary?.collectedCents ?? 0, summary?.currency ?? currency)}
          </strong>
        </article>
        <article className="stat-card">
          <span>Outstanding</span>
          <strong>
            {formatMoney(summary?.outstandingCents ?? 0, summary?.currency ?? currency)}
          </strong>
        </article>
        <article className="stat-card">
          <span>Expenses ({summary?.currency ?? currency})</span>
          <strong>{formatMoney(summary?.expensesCents ?? 0, summary?.currency ?? currency)}</strong>
        </article>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="filter-tabs admin-tabs" role="tablist" aria-label="Finance sections">
        {(
          [
            ["invoices", "Invoices", FileText],
            ["payments", "Payments", CreditCard],
            ["expenses", "Expenses", Receipt],
            ["reports", "Reports", BarChart3],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? "active" : ""}
            onClick={() =>
              navigateTab(key, key === "invoices" ? (detailId ?? undefined) : undefined)
            }
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {/* INVOICES TAB */}
      {tab === "invoices" && (
        <div style={{ display: "grid", gap: "1rem" }}>
          {showBillTime && canRead && (
            <AdminSection title="Generate Draft Invoice from Approved Project Time">
              <form onSubmit={handleBillApprovedTime} style={{ display: "grid", gap: "0.9rem" }}>
                <div className="crm-form-row-3">
                  <label>
                    Project *
                    <select
                      required
                      aria-label="Bill time project"
                      value={billTimeForm.projectId}
                      onChange={(e) =>
                        setBillTimeForm((f) => ({ ...f, projectId: e.target.value }))
                      }
                    >
                      <option value="">Select project…</option>
                      {(workspace?.lookups.projects ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.referenceCode} · {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Hourly Rate ({currency}) *
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      aria-label="Hourly rate"
                      value={billTimeForm.hourlyRateDollars}
                      onChange={(e) =>
                        setBillTimeForm((f) => ({ ...f, hourlyRateDollars: e.target.value }))
                      }
                    />
                  </label>
                  <label>
                    Invoice Title (Optional)
                    <input
                      value={billTimeForm.title}
                      onChange={(e) => setBillTimeForm((f) => ({ ...f, title: e.target.value }))}
                      placeholder="Auto-generated if left blank"
                    />
                  </label>
                </div>
                <div className="crm-form-row-3">
                  <label>
                    Due Date
                    <input
                      type="date"
                      value={billTimeForm.dueDate}
                      onChange={(e) => setBillTimeForm((f) => ({ ...f, dueDate: e.target.value }))}
                    />
                  </label>
                  <label>
                    Discount ({currency})
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={billTimeForm.discountDollars}
                      onChange={(e) =>
                        setBillTimeForm((f) => ({ ...f, discountDollars: e.target.value }))
                      }
                    />
                  </label>
                  <label>
                    Tax Rate (%)
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={billTimeForm.taxRatePercent}
                      onChange={(e) =>
                        setBillTimeForm((f) => ({ ...f, taxRatePercent: e.target.value }))
                      }
                    />
                  </label>
                </div>
                <div className="hiring-form-actions">
                  <AdminButton
                    type="button"
                    variant="secondary"
                    onClick={() => setShowBillTime(false)}
                  >
                    Cancel
                  </AdminButton>
                  <AdminButton type="submit" variant="primary" disabled={submittingBillTime}>
                    {submittingBillTime ? "Generating..." : "Generate Draft Invoice"}
                  </AdminButton>
                </div>
              </form>
            </AdminSection>
          )}

          {showCreateInvoice && canRead && (
            <AdminSection title="Create Draft Invoice">
              <form onSubmit={handleCreateInvoice} style={{ display: "grid", gap: "1rem" }}>
                <div className="crm-form-row-3">
                  <label>
                    Invoice Title *
                    <input
                      required
                      value={invoiceForm.title}
                      onChange={(e) => setInvoiceForm((f) => ({ ...f, title: e.target.value }))}
                      placeholder="e.g. Q1 Database Performance Retainer"
                    />
                  </label>
                  <label>
                    Client
                    <select
                      value={invoiceForm.clientId}
                      onChange={(e) => setInvoiceForm((f) => ({ ...f, clientId: e.target.value }))}
                    >
                      <option value="">— None —</option>
                      {(workspace?.lookups.clients ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Project
                    <select
                      value={invoiceForm.projectId}
                      onChange={(e) => setInvoiceForm((f) => ({ ...f, projectId: e.target.value }))}
                    >
                      <option value="">— None —</option>
                      {(workspace?.lookups.projects ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.referenceCode} · {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="crm-form-row-3">
                  <label>
                    Proposal (Optional)
                    <select
                      value={invoiceForm.proposalId}
                      onChange={(e) =>
                        setInvoiceForm((f) => ({ ...f, proposalId: e.target.value }))
                      }
                    >
                      <option value="">— None —</option>
                      {(workspace?.lookups.proposals ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.referenceCode} · {p.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Contract (Optional)
                    <select
                      value={invoiceForm.contractId}
                      onChange={(e) =>
                        setInvoiceForm((f) => ({ ...f, contractId: e.target.value }))
                      }
                    >
                      <option value="">— None —</option>
                      {(workspace?.lookups.contracts ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Currency
                    <select
                      value={invoiceForm.currency}
                      onChange={(e) => setInvoiceForm((f) => ({ ...f, currency: e.target.value }))}
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="crm-form-row-3">
                  <label>
                    Issue Date
                    <input
                      type="date"
                      value={invoiceForm.issueDate}
                      onChange={(e) => setInvoiceForm((f) => ({ ...f, issueDate: e.target.value }))}
                    />
                  </label>
                  <label>
                    Due Date
                    <input
                      type="date"
                      value={invoiceForm.dueDate}
                      onChange={(e) => setInvoiceForm((f) => ({ ...f, dueDate: e.target.value }))}
                    />
                  </label>
                  <label>
                    Payment Terms
                    <input
                      value={invoiceForm.paymentTerms}
                      onChange={(e) =>
                        setInvoiceForm((f) => ({ ...f, paymentTerms: e.target.value }))
                      }
                    />
                  </label>
                </div>

                <div style={{ display: "grid", gap: "0.55rem" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <strong style={{ fontSize: "0.86rem", color: "var(--admin-ink)" }}>
                      Line Items
                    </strong>
                    <AdminButton
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        setLineItems((prev) => [
                          ...prev,
                          {
                            id: `li-${Date.now()}-${prev.length + 1}`,
                            description: "",
                            quantity: "1",
                            unitPriceDollars: "0.00",
                          },
                        ])
                      }
                    >
                      <Plus size={14} /> Add Line Item
                    </AdminButton>
                  </div>
                  {lineItems.map((item, idx) => (
                    <div key={item.id} className="proposals-line-item-row">
                      <input
                        aria-label={`Line item ${idx + 1} description`}
                        placeholder="Service or deliverable description"
                        required
                        value={item.description}
                        onChange={(e) =>
                          setLineItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id ? { ...row, description: e.target.value } : row,
                            ),
                          )
                        }
                      />
                      <input
                        aria-label={`Line item ${idx + 1} quantity`}
                        type="number"
                        min={1}
                        required
                        value={item.quantity}
                        onChange={(e) =>
                          setLineItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id ? { ...row, quantity: e.target.value } : row,
                            ),
                          )
                        }
                      />
                      <input
                        aria-label={`Line item ${idx + 1} unit price`}
                        type="number"
                        min={0}
                        step="0.01"
                        required
                        value={item.unitPriceDollars}
                        onChange={(e) =>
                          setLineItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id
                                ? { ...row, unitPriceDollars: e.target.value }
                                : row,
                            ),
                          )
                        }
                      />
                      <AdminButton
                        type="button"
                        variant="ghost"
                        disabled={lineItems.length <= 1}
                        aria-label="Remove line item"
                        onClick={() =>
                          setLineItems((prev) => prev.filter((row) => row.id !== item.id))
                        }
                      >
                        <Trash2 size={15} />
                      </AdminButton>
                    </div>
                  ))}
                </div>

                <div className="crm-form-row-3">
                  <label>
                    Discount ({invoiceForm.currency})
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={invoiceForm.discountDollars}
                      onChange={(e) =>
                        setInvoiceForm((f) => ({ ...f, discountDollars: e.target.value }))
                      }
                    />
                  </label>
                  <label>
                    Tax Rate (%)
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={invoiceForm.taxRatePercent}
                      onChange={(e) =>
                        setInvoiceForm((f) => ({ ...f, taxRatePercent: e.target.value }))
                      }
                    />
                  </label>
                  <div
                    style={{
                      display: "grid",
                      alignContent: "end",
                      fontSize: "0.84rem",
                      color: "var(--admin-ink)",
                    }}
                  >
                    <span>
                      Subtotal: {formatMoney(draftTotals.subtotalCents, invoiceForm.currency)} ·
                      Tax: {formatMoney(draftTotals.taxCents, invoiceForm.currency)}
                    </span>
                    <strong>
                      Total: {formatMoney(draftTotals.totalCents, invoiceForm.currency)}
                    </strong>
                  </div>
                </div>

                <label>
                  Notes
                  <textarea
                    value={invoiceForm.notes}
                    onChange={(e) => setInvoiceForm((f) => ({ ...f, notes: e.target.value }))}
                    placeholder="Optional billing instructions or milestone notes..."
                  />
                </label>

                <div className="hiring-form-actions">
                  <AdminButton
                    type="button"
                    variant="secondary"
                    onClick={() => setShowCreateInvoice(false)}
                  >
                    Cancel
                  </AdminButton>
                  <AdminButton type="submit" variant="primary" disabled={submittingInvoice}>
                    {submittingInvoice ? "Creating Draft..." : "Create Draft Invoice"}
                  </AdminButton>
                </div>
              </form>
            </AdminSection>
          )}

          {/* Invoice Detail Panel */}
          {detailId && (
            <AdminCard>
              {detailLoading ? (
                <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>
                  Loading invoice details...
                </p>
              ) : invoiceDetail ? (
                <div style={{ display: "grid", gap: "1rem" }}>
                  <div className="hiring-drawer-head">
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                        <h2 style={{ margin: 0 }}>
                          {invoiceDetail.invoice.referenceCode} — {invoiceDetail.invoice.title}
                        </h2>
                        <button
                          type="button"
                          className="button button-outline"
                          onClick={async () => {
                            try {
                              const result = await downloadInvoicePdfFn({
                                data: { invoiceId: invoiceDetail.invoice.id },
                              });
                              const bytes = Uint8Array.from(atob(result.bytes), (char) =>
                                char.charCodeAt(0),
                              );
                              const url = URL.createObjectURL(
                                new Blob([bytes], { type: "application/pdf" }),
                              );
                              const link = document.createElement("a");
                              link.href = url;
                              link.download = result.filename;
                              link.click();
                              setTimeout(() => URL.revokeObjectURL(url), 1000);
                            } catch (err) {
                              toast.error(
                                err instanceof Error ? err.message : "Invoice download failed",
                              );
                            }
                          }}
                        >
                          Download invoice PDF
                        </button>
                        <AdminStatusBadge tone={statusTone(invoiceDetail.invoice.status)}>
                          {invoiceDetail.invoice.status}
                        </AdminStatusBadge>
                      </div>
                      <p className="hiring-drawer-meta">
                        Client:{" "}
                        {invoiceDetail.invoice.clientId
                          ? (clientMap.get(invoiceDetail.invoice.clientId) ??
                            invoiceDetail.invoice.clientId)
                          : "Unassigned"}{" "}
                        · Issue: {invoiceDetail.invoice.issueDate || "—"} · Due:{" "}
                        {invoiceDetail.invoice.dueDate || "—"} · Terms:{" "}
                        {invoiceDetail.invoice.paymentTerms} · v{invoiceDetail.invoice.version}
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                      {canRead && invoiceDetail.invoice.status === "Draft" && (
                        <AdminButton
                          type="button"
                          variant="secondary"
                          onClick={() => setEditingDraft((v) => !v)}
                        >
                          {editingDraft ? "Cancel Edit" : "Edit Draft"}
                        </AdminButton>
                      )}
                      <AdminButton
                        type="button"
                        variant="ghost"
                        aria-label="Close invoice detail"
                        onClick={() => navigateTab("invoices", undefined)}
                      >
                        <X size={16} /> Close
                      </AdminButton>
                    </div>
                  </div>

                  {editingDraft && canRead && invoiceDetail.invoice.status === "Draft" && (
                    <form
                      onSubmit={handleUpdateDraftInvoice}
                      style={{
                        display: "grid",
                        gap: "0.85rem",
                        padding: "0.95rem",
                        borderRadius: "10px",
                        background: "#faf7ff",
                        border: "1px solid var(--admin-border-strong)",
                      }}
                    >
                      <strong style={{ fontSize: "0.88rem", color: "var(--admin-ink)" }}>
                        Edit Draft Invoice ({invoiceDetail.invoice.referenceCode})
                      </strong>
                      <div className="crm-form-row-3">
                        <label>
                          Title *
                          <input
                            required
                            value={editDraftForm.title}
                            onChange={(e) =>
                              setEditDraftForm((f) => ({ ...f, title: e.target.value }))
                            }
                          />
                        </label>
                        <label>
                          Client
                          <select
                            value={editDraftForm.clientId}
                            onChange={(e) =>
                              setEditDraftForm((f) => ({ ...f, clientId: e.target.value }))
                            }
                          >
                            <option value="">— None —</option>
                            {(workspace?.lookups.clients ?? []).map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.companyName}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Project
                          <select
                            value={editDraftForm.projectId}
                            onChange={(e) =>
                              setEditDraftForm((f) => ({ ...f, projectId: e.target.value }))
                            }
                          >
                            <option value="">— None —</option>
                            {(workspace?.lookups.projects ?? []).map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.referenceCode} · {p.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <div className="crm-form-row-3">
                        <label>
                          Issue Date
                          <input
                            type="date"
                            value={editDraftForm.issueDate}
                            onChange={(e) =>
                              setEditDraftForm((f) => ({ ...f, issueDate: e.target.value }))
                            }
                          />
                        </label>
                        <label>
                          Due Date
                          <input
                            type="date"
                            value={editDraftForm.dueDate}
                            onChange={(e) =>
                              setEditDraftForm((f) => ({ ...f, dueDate: e.target.value }))
                            }
                          />
                        </label>
                        <label>
                          Payment Terms
                          <input
                            value={editDraftForm.paymentTerms}
                            onChange={(e) =>
                              setEditDraftForm((f) => ({ ...f, paymentTerms: e.target.value }))
                            }
                          />
                        </label>
                      </div>
                      <div style={{ display: "grid", gap: "0.5rem" }}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <strong style={{ fontSize: "0.84rem" }}>Line Items</strong>
                          <AdminButton
                            type="button"
                            variant="secondary"
                            onClick={() =>
                              setEditDraftItems((prev) => [
                                ...prev,
                                {
                                  id: `eli-${Date.now()}-${prev.length + 1}`,
                                  description: "",
                                  quantity: "1",
                                  unitPriceDollars: "0.00",
                                },
                              ])
                            }
                          >
                            <Plus size={14} /> Add Line Item
                          </AdminButton>
                        </div>
                        {editDraftItems.map((item, idx) => (
                          <div key={item.id} className="proposals-line-item-row">
                            <input
                              aria-label={`Edit line item ${idx + 1} description`}
                              required
                              value={item.description}
                              onChange={(e) =>
                                setEditDraftItems((prev) =>
                                  prev.map((r) =>
                                    r.id === item.id ? { ...r, description: e.target.value } : r,
                                  ),
                                )
                              }
                            />
                            <input
                              aria-label={`Edit line item ${idx + 1} quantity`}
                              type="number"
                              min={1}
                              required
                              value={item.quantity}
                              onChange={(e) =>
                                setEditDraftItems((prev) =>
                                  prev.map((r) =>
                                    r.id === item.id ? { ...r, quantity: e.target.value } : r,
                                  ),
                                )
                              }
                            />
                            <input
                              aria-label={`Edit line item ${idx + 1} unit price`}
                              type="number"
                              min={0}
                              step="0.01"
                              required
                              value={item.unitPriceDollars}
                              onChange={(e) =>
                                setEditDraftItems((prev) =>
                                  prev.map((r) =>
                                    r.id === item.id
                                      ? { ...r, unitPriceDollars: e.target.value }
                                      : r,
                                  ),
                                )
                              }
                            />
                            <AdminButton
                              type="button"
                              variant="ghost"
                              disabled={editDraftItems.length <= 1}
                              aria-label="Remove draft line item"
                              onClick={() =>
                                setEditDraftItems((prev) => prev.filter((r) => r.id !== item.id))
                              }
                            >
                              <Trash2 size={15} />
                            </AdminButton>
                          </div>
                        ))}
                      </div>
                      <div className="crm-form-row-2">
                        <label>
                          Discount ({invoiceDetail.invoice.currency})
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={editDraftForm.discountDollars}
                            onChange={(e) =>
                              setEditDraftForm((f) => ({ ...f, discountDollars: e.target.value }))
                            }
                          />
                        </label>
                        <label>
                          Tax Rate (%)
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.01"
                            value={editDraftForm.taxRatePercent}
                            onChange={(e) =>
                              setEditDraftForm((f) => ({ ...f, taxRatePercent: e.target.value }))
                            }
                          />
                        </label>
                      </div>
                      <label>
                        Notes
                        <textarea
                          value={editDraftForm.notes}
                          onChange={(e) =>
                            setEditDraftForm((f) => ({ ...f, notes: e.target.value }))
                          }
                        />
                      </label>
                      <div className="hiring-form-actions">
                        <AdminButton
                          type="button"
                          variant="secondary"
                          onClick={() => setEditingDraft(false)}
                        >
                          Cancel
                        </AdminButton>
                        <AdminButton type="submit" variant="primary" disabled={submittingDraftEdit}>
                          {submittingDraftEdit ? "Saving..." : "Save Draft Changes"}
                        </AdminButton>
                      </div>
                    </form>
                  )}

                  {/* Totals & Status Transitions */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "0.75rem",
                      padding: "0.85rem 1rem",
                      borderRadius: "10px",
                      background: "#faf7ff",
                      border: "1px solid var(--admin-border)",
                    }}
                  >
                    <div style={{ display: "flex", gap: "1.25rem", flexWrap: "wrap" }}>
                      <div>
                        <small style={{ display: "block", color: "var(--admin-ink-soft)" }}>
                          Total
                        </small>
                        <strong>
                          {formatMoney(
                            invoiceDetail.invoice.totalCents,
                            invoiceDetail.invoice.currency,
                          )}
                        </strong>
                      </div>
                      <div>
                        <small style={{ display: "block", color: "var(--admin-ink-soft)" }}>
                          Paid
                        </small>
                        <strong>
                          {formatMoney(
                            invoiceDetail.invoice.paidCents,
                            invoiceDetail.invoice.currency,
                          )}
                        </strong>
                      </div>
                      <div>
                        <small style={{ display: "block", color: "var(--admin-ink-soft)" }}>
                          Balance Due
                        </small>
                        <strong>
                          {formatMoney(
                            Math.max(
                              0,
                              invoiceDetail.invoice.totalCents - invoiceDetail.invoice.paidCents,
                            ),
                            invoiceDetail.invoice.currency,
                          )}
                        </strong>
                      </div>
                    </div>

                    {canApprove && (
                      <div className="admin-ui-actions">
                        {getAvailableTransitions(
                          invoiceDetail.invoice.status,
                          invoiceDetail.invoice.paidCents,
                        ).map((nextStatus) => (
                          <AdminButton
                            key={nextStatus}
                            type="button"
                            variant={nextStatus === "Void" ? "danger" : "secondary"}
                            disabled={transitioningId === invoiceDetail.invoice.id}
                            onClick={() =>
                              void handleTransitionStatus(
                                invoiceDetail.invoice.id,
                                invoiceDetail.invoice.version,
                                nextStatus,
                              )
                            }
                          >
                            {transitionLabel(nextStatus)}
                          </AdminButton>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Line Items Table */}
                  <div>
                    <h3 className="admin-ui-section-title">Line Items</h3>
                    <div className="admin-table-wrap table-scroll">
                      <table className="admin-table">
                        <thead>
                          <tr>
                            <th>Description</th>
                            <th>Qty</th>
                            <th>Unit Price</th>
                            <th>Line Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {invoiceDetail.items.map((item) => (
                            <tr key={item.id}>
                              <td>{item.description}</td>
                              <td>{item.quantity}</td>
                              <td>
                                {formatMoney(item.unitPriceCents, invoiceDetail.invoice.currency)}
                              </td>
                              <td>
                                <strong>
                                  {formatMoney(item.lineTotalCents, invoiceDetail.invoice.currency)}
                                </strong>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Invoice Payments & Record Payment Form */}
                  <div className="admin-ui-grid-2">
                    <div>
                      <h3 className="admin-ui-section-title">Recorded Payments</h3>
                      {invoiceDetail.payments.length === 0 ? (
                        <p
                          style={{ margin: 0, fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}
                        >
                          No payments recorded for this invoice yet.
                        </p>
                      ) : (
                        <div className="admin-table-wrap table-scroll">
                          <table className="admin-table">
                            <thead>
                              <tr>
                                <th>Date</th>
                                <th>Method</th>
                                <th>Ref</th>
                                <th>Amount</th>
                              </tr>
                            </thead>
                            <tbody>
                              {invoiceDetail.payments.map((pay) => (
                                <tr key={pay.id}>
                                  <td>{new Date(pay.receivedAt).toLocaleDateString()}</td>
                                  <td>{pay.method}</td>
                                  <td>{pay.referenceCode || "—"}</td>
                                  <td>
                                    <strong>{formatMoney(pay.amountCents, pay.currency)}</strong>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    {canApprove &&
                      invoiceDetail.invoice.status !== "Void" &&
                      invoiceDetail.invoice.status !== "Archived" &&
                      invoiceDetail.invoice.totalCents > invoiceDetail.invoice.paidCents && (
                        <div>
                          <h3 className="admin-ui-section-title">Record Payment</h3>
                          <form onSubmit={handleRecordPayment} className="hiring-action-form">
                            <div className="crm-form-row-2">
                              <label>
                                Amount ({invoiceDetail.invoice.currency}) *
                                <input
                                  type="number"
                                  min="0.01"
                                  step="0.01"
                                  required
                                  value={paymentForm.amountDollars}
                                  onChange={(e) =>
                                    setPaymentForm((f) => ({ ...f, amountDollars: e.target.value }))
                                  }
                                />
                              </label>
                              <label>
                                Method
                                <select
                                  value={paymentForm.method}
                                  onChange={(e) =>
                                    setPaymentForm((f) => ({ ...f, method: e.target.value }))
                                  }
                                >
                                  {PAYMENT_METHODS.map((m) => (
                                    <option key={m} value={m}>
                                      {m}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </div>
                            <label>
                              Payment Reference / Transaction ID
                              <input
                                value={paymentForm.referenceCode}
                                onChange={(e) =>
                                  setPaymentForm((f) => ({ ...f, referenceCode: e.target.value }))
                                }
                                placeholder="e.g. WIRE-88412"
                              />
                            </label>
                            <label>
                              Notes
                              <input
                                value={paymentForm.notes}
                                onChange={(e) =>
                                  setPaymentForm((f) => ({ ...f, notes: e.target.value }))
                                }
                              />
                            </label>
                            <div className="hiring-form-actions">
                              <AdminButton
                                type="submit"
                                variant="primary"
                                disabled={submittingPayment}
                              >
                                <DollarSign size={14} />{" "}
                                {submittingPayment ? "Recording..." : "Record Payment"}
                              </AdminButton>
                            </div>
                          </form>
                        </div>
                      )}
                  </div>
                </div>
              ) : (
                <AdminEmptyState
                  title="Invoice Not Found"
                  description="The requested invoice could not be found."
                />
              )}
            </AdminCard>
          )}

          {/* Invoices Table */}
          <AdminSection title="Invoices">
            <div className="hiring-toolbar">
              <div className="search-field hiring-search">
                <input
                  aria-label="Search invoices"
                  placeholder="Search reference, title, client..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <div className="hiring-toolbar-controls">
                <select
                  aria-label="Filter invoices by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  {INVOICE_STATUS_FILTERS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {loading && !workspace ? (
              <p style={{ margin: 0 }}>Loading invoices...</p>
            ) : filteredInvoices.length === 0 ? (
              <AdminEmptyState
                title="No Invoices Found"
                description="Create a draft invoice to begin billing clients and tracking collections."
              />
            ) : (
              <div className="admin-table-wrap table-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Title</th>
                      <th>Client</th>
                      <th>Status</th>
                      <th>Due Date</th>
                      <th>Total</th>
                      <th>Paid</th>
                      <th className="actions-heading">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInvoices.map((inv) => (
                      <tr key={inv.id}>
                        <td>
                          <button
                            type="button"
                            className="hiring-record-link"
                            onClick={() => navigateTab("invoices", inv.id)}
                          >
                            {inv.referenceCode}
                          </button>
                        </td>
                        <td>{inv.title}</td>
                        <td>
                          {inv.clientId ? (clientMap.get(inv.clientId) ?? inv.clientId) : "—"}
                        </td>
                        <td>
                          <AdminStatusBadge tone={statusTone(inv.status)}>
                            {inv.status}
                          </AdminStatusBadge>
                        </td>
                        <td>{inv.dueDate || "—"}</td>
                        <td>
                          <strong>{formatMoney(inv.totalCents, inv.currency)}</strong>
                        </td>
                        <td>{formatMoney(inv.paidCents, inv.currency)}</td>
                        <td className="actions-heading">
                          <AdminButton
                            type="button"
                            variant="secondary"
                            onClick={() => navigateTab("invoices", inv.id)}
                          >
                            Details
                          </AdminButton>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminSection>
        </div>
      )}

      {/* PAYMENTS TAB */}
      {tab === "payments" && (
        <AdminSection title="Recorded Payments">
          {!workspace || workspace.payments.length === 0 ? (
            <AdminEmptyState
              title="No Payments Recorded"
              description="Open an invoice in the Invoices tab to record a payment."
            />
          ) : (
            <div className="admin-table-wrap table-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Received</th>
                    <th>Invoice</th>
                    <th>Method</th>
                    <th>Reference</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {workspace.payments.map((pay) => (
                    <tr key={pay.id}>
                      <td>{new Date(pay.receivedAt).toLocaleDateString()}</td>
                      <td>
                        <button
                          type="button"
                          className="hiring-record-link"
                          onClick={() => navigateTab("invoices", pay.invoiceId)}
                        >
                          {pay.invoiceReferenceCode} · {pay.invoiceTitle}
                        </button>
                      </td>
                      <td>{pay.method}</td>
                      <td>{pay.referenceCode || "—"}</td>
                      <td>
                        <strong>{formatMoney(pay.amountCents, pay.currency)}</strong>
                      </td>
                      <td>
                        <AdminStatusBadge tone={statusTone(pay.status)}>
                          {pay.status}
                        </AdminStatusBadge>
                      </td>
                      <td>{pay.notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminSection>
      )}

      {/* EXPENSES TAB */}
      {tab === "expenses" && (
        <div style={{ display: "grid", gap: "1rem" }}>
          {showCreateExpense && canRead && (
            <AdminSection title="Submit Operational Expense">
              <form onSubmit={handleRecordExpense} style={{ display: "grid", gap: "0.9rem" }}>
                <div className="crm-form-row-3">
                  <label>
                    Description *
                    <input
                      required
                      value={expenseForm.description}
                      onChange={(e) =>
                        setExpenseForm((f) => ({ ...f, description: e.target.value }))
                      }
                      placeholder="e.g. Production PostgreSQL replica cluster"
                    />
                  </label>
                  <label>
                    Category
                    <select
                      value={expenseForm.category}
                      onChange={(e) => setExpenseForm((f) => ({ ...f, category: e.target.value }))}
                    >
                      {EXPENSE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Project (Optional)
                    <select
                      value={expenseForm.projectId}
                      onChange={(e) => setExpenseForm((f) => ({ ...f, projectId: e.target.value }))}
                    >
                      <option value="">— General / Overhead —</option>
                      {(workspace?.lookups.projects ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.referenceCode} · {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="crm-form-row-3">
                  <label>
                    Vendor
                    <input
                      value={expenseForm.vendor}
                      onChange={(e) => setExpenseForm((f) => ({ ...f, vendor: e.target.value }))}
                      placeholder="e.g. AWS, JetBrains"
                    />
                  </label>
                  <label>
                    Amount ({expenseForm.currency}) *
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={expenseForm.amountDollars}
                      onChange={(e) =>
                        setExpenseForm((f) => ({ ...f, amountDollars: e.target.value }))
                      }
                    />
                  </label>
                  <label>
                    Incurred Date *
                    <input
                      type="date"
                      required
                      value={expenseForm.incurredDate}
                      onChange={(e) =>
                        setExpenseForm((f) => ({ ...f, incurredDate: e.target.value }))
                      }
                    />
                  </label>
                </div>

                <div className="hiring-form-actions">
                  <AdminButton
                    type="button"
                    variant="secondary"
                    onClick={() => setShowCreateExpense(false)}
                  >
                    Cancel
                  </AdminButton>
                  <AdminButton type="submit" variant="primary" disabled={submittingExpense}>
                    {submittingExpense ? "Submitting..." : "Submit Expense"}
                  </AdminButton>
                </div>
              </form>
            </AdminSection>
          )}

          <AdminSection title="Expenses">
            {!workspace || workspace.expenses.length === 0 ? (
              <AdminEmptyState
                title="No Expenses Logged"
                description="Submit operational or project expenses to track approvals and net margins."
              />
            ) : (
              <div className="admin-table-wrap table-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Description</th>
                      <th>Category</th>
                      <th>Vendor</th>
                      <th>Project</th>
                      <th>Amount</th>
                      <th>Status</th>
                      {canApprove && <th className="actions-heading">Review</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {workspace.expenses.map((exp) => (
                      <tr key={exp.id}>
                        <td>{exp.incurredDate}</td>
                        <td>{exp.description}</td>
                        <td>{exp.category}</td>
                        <td>{exp.vendor || "—"}</td>
                        <td>
                          {exp.projectId
                            ? (projectMap.get(exp.projectId) ?? exp.projectName ?? exp.projectId)
                            : "General"}
                        </td>
                        <td>
                          <strong>{formatMoney(exp.amountCents, exp.currency)}</strong>
                        </td>
                        <td>
                          <AdminStatusBadge tone={statusTone(exp.status)}>
                            {exp.status}
                          </AdminStatusBadge>
                        </td>
                        {canApprove && (
                          <td className="actions-heading">
                            {exp.status === "Pending" ? (
                              <div className="table-actions">
                                <AdminButton
                                  type="button"
                                  variant="secondary"
                                  disabled={reviewingExpenseId === exp.id}
                                  onClick={() => void handleReviewExpense(exp.id, "Approved")}
                                >
                                  <CheckCircle2 size={14} /> Approve
                                </AdminButton>
                                <AdminButton
                                  type="button"
                                  variant="danger"
                                  disabled={reviewingExpenseId === exp.id}
                                  onClick={() => void handleReviewExpense(exp.id, "Rejected")}
                                >
                                  Reject
                                </AdminButton>
                              </div>
                            ) : (
                              <span style={{ color: "var(--admin-ink-soft)" }}>Reviewed</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminSection>
        </div>
      )}

      {/* REPORTS TAB */}
      {tab === "reports" && (
        <div style={{ display: "grid", gap: "1rem" }}>
          <AdminSection title={`Overdue Invoices (${report?.currency ?? currency})`}>
            <p
              style={{ margin: "0 0 0.75rem", fontSize: "0.86rem", color: "var(--admin-ink-soft)" }}
            >
              {report?.overdueCount ?? 0} overdue open invoices totaling{" "}
              <strong>
                {formatMoney(report?.overdueCents ?? 0, report?.currency ?? currency)}
              </strong>
              .
            </p>
            {!report || report.overdueInvoices.length === 0 ? (
              <AdminEmptyState
                title="No Overdue Invoices"
                description="All open invoices in this currency are within their due dates."
              />
            ) : (
              <div className="admin-table-wrap table-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Title</th>
                      <th>Client</th>
                      <th>Due Date</th>
                      <th>Total</th>
                      <th>Outstanding</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.overdueInvoices.map((inv) => (
                      <tr key={inv.id}>
                        <td>
                          <button
                            type="button"
                            className="hiring-record-link"
                            onClick={() => navigateTab("invoices", inv.id)}
                          >
                            {inv.referenceCode}
                          </button>
                        </td>
                        <td>{inv.title}</td>
                        <td>{inv.clientName}</td>
                        <td>{inv.dueDate}</td>
                        <td>{formatMoney(inv.totalCents, report.currency)}</td>
                        <td>
                          <strong>{formatMoney(inv.outstandingCents, report.currency)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminSection>

          <div className="admin-ui-grid-2">
            <AdminSection title="Invoice Totals by Status">
              {!report || report.byStatus.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}>
                  No invoice records for {currency}.
                </p>
              ) : (
                <div className="admin-table-wrap table-scroll">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Status</th>
                        <th>Count</th>
                        <th>Total</th>
                        <th>Paid</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.byStatus.map((row) => (
                        <tr key={row.status}>
                          <td>
                            <AdminStatusBadge tone={statusTone(row.status)}>
                              {row.status}
                            </AdminStatusBadge>
                          </td>
                          <td>{row.count}</td>
                          <td>{formatMoney(row.totalCents, report.currency)}</td>
                          <td>{formatMoney(row.paidCents, report.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </AdminSection>

            <AdminSection title="Monthly Cashflow Series">
              {!report || report.monthlySeries.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}>
                  No monthly activity recorded for {currency}.
                </p>
              ) : (
                <div className="admin-table-wrap table-scroll">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Month</th>
                        <th>Invoiced</th>
                        <th>Collected</th>
                        <th>Expenses</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.monthlySeries.map((row) => (
                        <tr key={row.month}>
                          <td>
                            <strong>{row.month}</strong>
                          </td>
                          <td>{formatMoney(row.invoicedCents, report.currency)}</td>
                          <td>{formatMoney(row.collectedCents, report.currency)}</td>
                          <td>{formatMoney(row.expensesCents, report.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </AdminSection>
          </div>

          <div className="admin-ui-grid-2">
            <AdminSection title="Top Clients">
              {!report || report.topClients.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}>
                  No client-attributed invoices in {currency}.
                </p>
              ) : (
                <div className="admin-table-wrap table-scroll">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Client</th>
                        <th>Invoices</th>
                        <th>Invoiced</th>
                        <th>Collected</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.topClients.map((row) => (
                        <tr key={row.clientId}>
                          <td>
                            <strong>{row.clientName}</strong>
                          </td>
                          <td>{row.invoiceCount}</td>
                          <td>{formatMoney(row.invoicedCents, report.currency)}</td>
                          <td>{formatMoney(row.collectedCents, report.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </AdminSection>

            <AdminSection title="Top Projects">
              {!report || report.topProjects.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}>
                  No project-attributed financial records in {currency}.
                </p>
              ) : (
                <div className="admin-table-wrap table-scroll">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Project</th>
                        <th>Invoices</th>
                        <th>Invoiced</th>
                        <th>Collected</th>
                        <th>Expenses</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.topProjects.map((row) => (
                        <tr key={row.projectId}>
                          <td>
                            <strong>
                              {row.referenceCode ? `${row.referenceCode} · ` : ""}
                              {row.projectName}
                            </strong>
                          </td>
                          <td>{row.invoiceCount}</td>
                          <td>{formatMoney(row.invoicedCents, report.currency)}</td>
                          <td>{formatMoney(row.collectedCents, report.currency)}</td>
                          <td>{formatMoney(row.expensesCents, report.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </AdminSection>
          </div>
        </div>
      )}
    </AdminPage>
  );
}

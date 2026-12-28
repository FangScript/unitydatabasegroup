import { BarChart3, Download, Lock, RefreshCw, ShieldAlert, Sparkles } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { formatMoneyCents } from "@/lib/crm-types";
import { getBusinessIntelligenceFn } from "@/lib/enterprise-workspace";
import { generateBiBriefingFn } from "@/lib/internal-ai";
import {
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminPage,
  AdminPageHeader,
  AdminSection,
  AdminStatusBadge,
} from "./admin-ui";

type BiData = Awaited<ReturnType<typeof getBusinessIntelligenceFn>>;
type BiBriefing = Awaited<ReturnType<typeof generateBiBriefingFn>>["briefing"];

const DAY_WINDOWS = [7, 30, 90, 365] as const;
const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "PKR"] as const;

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function buildBiCsv(data: BiData): string {
  const rows: string[] = [
    ["Section", "Metric", "Currency", "Value"].map(escapeCsvCell).join(","),
    ["Meta", "Lookback Days", "", data.days].map(escapeCsvCell).join(","),
    ["Meta", "Filter Currency", "", data.currency].map(escapeCsvCell).join(","),
    ["Meta", "Generated At", "", data.generatedAt].map(escapeCsvCell).join(","),
  ];

  if (data.crm) {
    rows.push(["CRM", "Total Leads", "", data.crm.leadCount].map(escapeCsvCell).join(","));
    rows.push(["CRM", "Recent Leads", "", data.crm.recentLeadCount].map(escapeCsvCell).join(","));
    rows.push(
      ["CRM", "Open Opportunities", "", data.crm.openOpportunityCount].map(escapeCsvCell).join(","),
    );
    rows.push(
      ["CRM", "Won Opportunities", "", data.crm.wonOpportunityCount].map(escapeCsvCell).join(","),
    );
    rows.push(
      [
        "CRM",
        "Open Pipeline Value",
        "",
        data.crm.canViewValues ? JSON.stringify(data.crm.pipelineValueByCurrency) : "Masked",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
    rows.push(
      [
        "CRM",
        "Weighted Forecast",
        "",
        data.crm.canViewValues ? JSON.stringify(data.crm.weightedForecastByCurrency) : "Masked",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
    rows.push(
      [
        "CRM",
        "Closed Won Value",
        "",
        data.crm.canViewValues ? JSON.stringify(data.crm.wonValueByCurrency) : "Masked",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  if (data.finance) {
    rows.push(
      ["Finance", "Active Invoices", data.finance.currency, data.finance.invoiceCount]
        .map(escapeCsvCell)
        .join(","),
    );
    rows.push(
      ["Finance", "Invoiced Cents", data.finance.currency, data.finance.invoicedCents]
        .map(escapeCsvCell)
        .join(","),
    );
    rows.push(
      ["Finance", "Collected Cents", data.finance.currency, data.finance.collectedCents]
        .map(escapeCsvCell)
        .join(","),
    );
    rows.push(
      ["Finance", "Outstanding Cents", data.finance.currency, data.finance.outstandingCents]
        .map(escapeCsvCell)
        .join(","),
    );
    rows.push(
      [
        "Finance",
        "Approved Expenses Cents",
        data.finance.currency,
        data.finance.approvedExpensesCents,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
    rows.push(
      ["Finance", "Net Cashflow Cents", data.finance.currency, data.finance.netCashflowCents]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  if (data.projects) {
    rows.push(
      ["Projects", "Active Projects", "", data.projects.activeProjects]
        .map(escapeCsvCell)
        .join(","),
    );
    rows.push(
      ["Projects", "Total Projects", "", data.projects.totalProjects].map(escapeCsvCell).join(","),
    );
    rows.push(
      ["Projects", "Overdue Tasks", "", data.projects.overdueTasks].map(escapeCsvCell).join(","),
    );
    rows.push(
      ["Projects", "Logged Hours (Period)", "", data.projects.periodHours]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  if (data.support) {
    rows.push(
      ["Support", "Total Tickets", "", data.support.totalTickets].map(escapeCsvCell).join(","),
    );
    rows.push(
      ["Support", "Open Tickets", "", data.support.openTickets].map(escapeCsvCell).join(","),
    );
    rows.push(
      ["Support", "High Priority Open", "", data.support.highPriorityOpen]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  if (data.hr) {
    rows.push(["HR", "Active Personnel", "", data.hr.activePersonnel].map(escapeCsvCell).join(","));
    rows.push(
      ["HR", "Pending Leave Requests", "", data.hr.pendingLeaveRequests]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  if (data.projectMargins) {
    for (const pm of data.projectMargins) {
      rows.push(
        [
          "Project Margin",
          `${pm.referenceCode} ${pm.projectName}`,
          pm.currency,
          `Budget=${pm.budgetCents}; Invoiced=${pm.invoicedCents}; Collected=${pm.collectedCents}; Expenses=${pm.approvedExpensesCents}; Margin=${pm.marginCents}`,
        ]
          .map(escapeCsvCell)
          .join(","),
      );
    }
  }

  return rows.join("\r\n");
}

function isForbiddenError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /forbidden/i.test(msg);
}

function formatCurrencyMap(map: Record<string, number> | null | undefined): string {
  if (!map) return "Masked";
  const entries = Object.entries(map);
  if (entries.length === 0) return "$0";
  return entries.map(([cur, cents]) => formatMoneyCents(cents, cur)).join(" · ");
}

export function BiWorkspace() {
  const [days, setDays] = useState<number>(30);
  const [currency, setCurrency] = useState<string>("USD");
  const [data, setData] = useState<BiData | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [briefing, setBriefing] = useState<BiBriefing | null>(null);
  const [generatingBriefing, setGeneratingBriefing] = useState(false);

  const loadBi = useCallback(async () => {
    setLoading(true);
    setForbidden(false);
    setLoadError(null);
    try {
      const res = await getBusinessIntelligenceFn({ data: { days, currency } });
      setData(res);
    } catch (err) {
      if (isForbiddenError(err)) {
        setForbidden(true);
      } else {
        setLoadError(err instanceof Error ? err.message : "Failed to load business intelligence.");
      }
    } finally {
      setLoading(false);
    }
  }, [days, currency]);

  useEffect(() => {
    void loadBi();
  }, [loadBi]);

  async function handleGenerateBriefing() {
    setGeneratingBriefing(true);
    try {
      const res = await generateBiBriefingFn({ data: { days, currency } });
      setBriefing(res.briefing);
      toast.success("Executive briefing generated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate executive briefing.");
    } finally {
      setGeneratingBriefing(false);
    }
  }

  const noVisibleSections =
    data !== null && !data.crm && !data.projects && !data.finance && !data.support && !data.hr;

  if (forbidden || noVisibleSections) {
    return (
      <AdminPage>
        <AdminPageHeader
          eyebrow="Analytics"
          title="Business Intelligence"
          description="Live cross-module PostgreSQL operational KPIs."
        />
        <AdminCard>
          <AdminEmptyState
            title="Access Restricted"
            description="Your role does not have read permissions for CRM, Projects, Finance, Support, or HR analytics."
          />
        </AdminCard>
      </AdminPage>
    );
  }

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="Analytics"
        title="Business Intelligence"
        description="Live PostgreSQL aggregates across Sales & CRM, Projects, Finance, Customer Support, and HR — strictly scoped by your RBAC permissions."
        actions={
          <div
            style={{ display: "flex", gap: "0.55rem", flexWrap: "wrap", alignItems: "flex-end" }}
          >
            <label style={{ minWidth: "130px" }}>
              Lookback Window
              <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                {DAY_WINDOWS.map((d) => (
                  <option key={d} value={d}>
                    Last {d} days
                  </option>
                ))}
              </select>
            </label>
            <label style={{ minWidth: "115px" }}>
              Finance Currency
              <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {CURRENCIES.map((cur) => (
                  <option key={cur} value={cur}>
                    {cur}
                  </option>
                ))}
              </select>
            </label>
            <AdminButton type="button" variant="secondary" onClick={() => void loadBi()}>
              <RefreshCw size={15} /> Refresh
            </AdminButton>
            {data && (
              <>
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    downloadFile(
                      `unity-bi-snapshot-${data.days}d-${data.currency}.json`,
                      JSON.stringify(data, null, 2),
                      "application/json;charset=utf-8",
                    );
                    toast.success("Exported RBAC-scoped BI snapshot (JSON).");
                  }}
                >
                  <Download size={15} /> Export JSON
                </AdminButton>
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    downloadFile(
                      `unity-bi-snapshot-${data.days}d-${data.currency}.csv`,
                      buildBiCsv(data),
                      "text/csv;charset=utf-8",
                    );
                    toast.success("Exported RBAC-scoped BI snapshot (CSV).");
                  }}
                >
                  <Download size={15} /> Export CSV
                </AdminButton>
                <AdminButton
                  type="button"
                  variant="primary"
                  disabled={generatingBriefing}
                  onClick={() => void handleGenerateBriefing()}
                >
                  <Sparkles size={15} />{" "}
                  {generatingBriefing ? "Generating…" : "Generate Executive Briefing"}
                </AdminButton>
              </>
            )}
          </div>
        }
      />

      {loadError && (
        <AdminCard>
          <AdminEmptyState
            title="Unable to load BI aggregates"
            description={loadError}
            action={
              <AdminButton type="button" onClick={() => void loadBi()}>
                Retry
              </AdminButton>
            }
          />
        </AdminCard>
      )}

      {loading && !data && (
        <AdminCard>
          <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>
            Aggregating PostgreSQL operational metrics…
          </p>
        </AdminCard>
      )}

      {data && (
        <>
          {/* Active RBAC Module Visibility Strip */}
          <AdminCard>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.6rem",
              }}
            >
              <div
                style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap", alignItems: "center" }}
              >
                <BarChart3 size={16} color="var(--admin-accent)" />
                <strong style={{ fontSize: "0.85rem", color: "var(--admin-ink)" }}>
                  Authorized Modules:
                </strong>
                <AdminStatusBadge tone={data.crm ? "success" : "default"}>
                  CRM {data.crm ? "Visible" : "Restricted"}
                </AdminStatusBadge>
                <AdminStatusBadge tone={data.projects ? "success" : "default"}>
                  Projects {data.projects ? "Visible" : "Restricted"}
                </AdminStatusBadge>
                <AdminStatusBadge tone={data.finance ? "success" : "default"}>
                  Finance {data.finance ? "Visible" : "Restricted"}
                </AdminStatusBadge>
                <AdminStatusBadge tone={data.support ? "success" : "default"}>
                  Support {data.support ? "Visible" : "Restricted"}
                </AdminStatusBadge>
                <AdminStatusBadge tone={data.hr ? "success" : "default"}>
                  HR {data.hr ? "Visible" : "Restricted"}
                </AdminStatusBadge>
              </div>
              <span style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
                Window: {data.days}d · Currency: {data.currency}
              </span>
            </div>
          </AdminCard>

          {briefing && (
            <AdminSection title="Executive AI Briefing">
              <AdminCard>
                <div style={{ display: "grid", gap: "0.85rem" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "0.5rem",
                    }}
                  >
                    <strong style={{ fontSize: "1.02rem", color: "var(--admin-ink)" }}>
                      {briefing.headline}
                    </strong>
                    <div style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
                      <AdminStatusBadge tone={briefing.mode === "ai" ? "success" : "default"}>
                        {briefing.mode === "ai" ? "AI Grounded" : "Deterministic Local"}
                      </AdminStatusBadge>
                      <span style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                        {new Date(briefing.generatedAt).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <div className="admin-ui-grid-3">
                    <div>
                      <strong style={{ fontSize: "0.82rem", color: "#047857" }}>Highlights</strong>
                      <ul
                        style={{
                          margin: "0.35rem 0 0",
                          paddingLeft: "1.1rem",
                          fontSize: "0.83rem",
                          display: "grid",
                          gap: "0.25rem",
                        }}
                      >
                        {briefing.highlights.map((h, i) => (
                          <li key={i}>{h}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <strong style={{ fontSize: "0.82rem", color: "#b91c1c" }}>Risk Alerts</strong>
                      <ul
                        style={{
                          margin: "0.35rem 0 0",
                          paddingLeft: "1.1rem",
                          fontSize: "0.83rem",
                          display: "grid",
                          gap: "0.25rem",
                        }}
                      >
                        {briefing.risks.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <strong style={{ fontSize: "0.82rem", color: "var(--admin-accent)" }}>
                        Recommended Actions
                      </strong>
                      <ul
                        style={{
                          margin: "0.35rem 0 0",
                          paddingLeft: "1.1rem",
                          fontSize: "0.83rem",
                          display: "grid",
                          gap: "0.25rem",
                        }}
                      >
                        {briefing.recommendations.map((rec, i) => (
                          <li key={i}>{rec}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </AdminCard>
            </AdminSection>
          )}

          {/* CRM Section */}
          {data.crm && (
            <AdminSection title="Sales & CRM Pipeline">
              <div style={{ display: "grid", gap: "1rem" }}>
                {!data.crm.canViewValues && (
                  <div
                    role="status"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.65rem",
                      padding: "0.75rem 1rem",
                      borderRadius: "10px",
                      background: "#fffbeb",
                      border: "1px solid #fcd34d",
                      color: "#92400e",
                      fontSize: "0.84rem",
                    }}
                  >
                    <Lock size={16} style={{ flexShrink: 0 }} />
                    <span>
                      <strong>P0 Value Masking Active:</strong> Monetary pipeline, weighted
                      forecast, won revenue, and proposal totals are masked because your role does
                      not include <code>crm:view_values</code>.
                    </span>
                  </div>
                )}

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                    gap: "0.75rem",
                  }}
                >
                  <AdminCard>
                    <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                      Total Leads ({data.days}d new)
                    </div>
                    <strong style={{ fontSize: "1.35rem", color: "var(--admin-ink)" }}>
                      {data.crm.leadCount}{" "}
                      <span style={{ fontSize: "0.82rem", color: "var(--admin-accent)" }}>
                        (+{data.crm.recentLeadCount})
                      </span>
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                      Open / Won / Lost Opps
                    </div>
                    <strong style={{ fontSize: "1.35rem", color: "var(--admin-ink)" }}>
                      {data.crm.openOpportunityCount} / {data.crm.wonOpportunityCount} /{" "}
                      {data.crm.lostOpportunityCount}
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                      Open Pipeline Value
                    </div>
                    <strong style={{ fontSize: "1.15rem", color: "var(--admin-ink)" }}>
                      {data.crm.canViewValues
                        ? formatCurrencyMap(data.crm.pipelineValueByCurrency)
                        : "Masked"}
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                      Weighted Forecast
                    </div>
                    <strong style={{ fontSize: "1.15rem", color: "var(--admin-accent)" }}>
                      {data.crm.canViewValues
                        ? formatCurrencyMap(data.crm.weightedForecastByCurrency)
                        : "Masked"}
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                      Closed Won Value
                    </div>
                    <strong style={{ fontSize: "1.15rem", color: "#047857" }}>
                      {data.crm.canViewValues
                        ? formatCurrencyMap(data.crm.wonValueByCurrency)
                        : "Masked"}
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                      Proposals / Contracts
                    </div>
                    <strong style={{ fontSize: "1.35rem", color: "var(--admin-ink)" }}>
                      {data.crm.proposalCounts.total} / {data.crm.contractCounts.total}
                    </strong>
                  </AdminCard>
                </div>

                <div className="admin-ui-grid-2">
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Pipeline Stage</th>
                          <th>Deals</th>
                          <th>Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.crm.opportunitiesByStage.length === 0 ? (
                          <tr>
                            <td colSpan={3}>No opportunities recorded.</td>
                          </tr>
                        ) : (
                          data.crm.opportunitiesByStage.map((s) => (
                            <tr key={s.stage}>
                              <td>{s.stage}</td>
                              <td>{s.count}</td>
                              <td>
                                {data.crm?.canViewValues && s.valueCents !== null
                                  ? formatMoneyCents(s.valueCents, data.currency)
                                  : "Masked"}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Lead Source</th>
                          <th>Count</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.crm.leadsBySource.length === 0 ? (
                          <tr>
                            <td colSpan={2}>No leads recorded.</td>
                          </tr>
                        ) : (
                          data.crm.leadsBySource.map((src) => (
                            <tr key={src.source}>
                              <td>{src.source}</td>
                              <td>{src.count}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </AdminSection>
          )}

          {/* Finance Section */}
          {data.finance && (
            <AdminSection title={`Finance Overview (${data.finance.currency})`}>
              <div style={{ display: "grid", gap: "1rem" }}>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                    gap: "0.75rem",
                  }}
                >
                  <AdminCard>
                    <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                      Invoiced ({data.finance.invoiceCount} active)
                    </div>
                    <strong style={{ fontSize: "1.3rem", color: "var(--admin-ink)" }}>
                      {formatMoneyCents(data.finance.invoicedCents, data.finance.currency)}
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                      Collected ({data.finance.paymentsCount} payments)
                    </div>
                    <strong style={{ fontSize: "1.3rem", color: "#047857" }}>
                      {formatMoneyCents(data.finance.collectedCents, data.finance.currency)}
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                      Outstanding ({data.finance.overdueInvoicesCount} overdue)
                    </div>
                    <strong
                      style={{
                        fontSize: "1.3rem",
                        color:
                          data.finance.overdueInvoicesCount > 0 ? "#b91c1c" : "var(--admin-ink)",
                      }}
                    >
                      {formatMoneyCents(data.finance.outstandingCents, data.finance.currency)}
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                      Approved Expenses
                    </div>
                    <strong style={{ fontSize: "1.3rem", color: "var(--admin-ink)" }}>
                      {formatMoneyCents(data.finance.approvedExpensesCents, data.finance.currency)}
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                      Net Cashflow
                    </div>
                    <strong style={{ fontSize: "1.3rem", color: "var(--admin-accent)" }}>
                      {formatMoneyCents(data.finance.netCashflowCents, data.finance.currency)}
                    </strong>
                  </AdminCard>
                </div>
              </div>
            </AdminSection>
          )}

          {/* Projects Section */}
          {data.projects && (
            <AdminSection title="Project Delivery & Utilization">
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                  gap: "0.75rem",
                }}
              >
                <AdminCard>
                  <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                    Projects (Active / Total)
                  </div>
                  <strong style={{ fontSize: "1.35rem", color: "var(--admin-ink)" }}>
                    {data.projects.activeProjects} / {data.projects.totalProjects}
                  </strong>
                </AdminCard>
                <AdminCard>
                  <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                    Tasks (Done / Total)
                  </div>
                  <strong style={{ fontSize: "1.35rem", color: "var(--admin-ink)" }}>
                    {data.projects.completedTasks} / {data.projects.totalTasks}
                  </strong>
                </AdminCard>
                <AdminCard>
                  <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                    Overdue (Projects / Tasks)
                  </div>
                  <strong
                    style={{
                      fontSize: "1.35rem",
                      color:
                        data.projects.overdueProjects + data.projects.overdueTasks > 0
                          ? "#b91c1c"
                          : "var(--admin-ink)",
                    }}
                  >
                    {data.projects.overdueProjects} / {data.projects.overdueTasks}
                  </strong>
                </AdminCard>
                <AdminCard>
                  <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                    Milestones Done
                  </div>
                  <strong style={{ fontSize: "1.35rem", color: "#047857" }}>
                    {data.projects.completedMilestones} / {data.projects.totalMilestones}
                  </strong>
                </AdminCard>
                <AdminCard>
                  <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                    Logged Hours ({data.days}d)
                  </div>
                  <strong style={{ fontSize: "1.35rem", color: "var(--admin-accent)" }}>
                    {data.projects.periodHours}h ({data.projects.periodBillableHours}h billable)
                  </strong>
                </AdminCard>
              </div>
            </AdminSection>
          )}

          {/* Project Margins Section (Projects + Finance RBAC) */}
          {data.projectMargins && (
            <AdminSection title="Project Margins (Collected Revenue vs Approved Expenses)">
              {data.projectMargins.length === 0 ? (
                <AdminEmptyState
                  title="No project margin records yet"
                  description="Create projects and link invoices or approved expenses to view per-project margins."
                />
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Project</th>
                        <th>Currency</th>
                        <th>Budget</th>
                        <th>Invoiced</th>
                        <th>Collected</th>
                        <th>Approved Expenses</th>
                        <th>Margin</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.projectMargins.map((pm) => (
                        <tr key={pm.projectId}>
                          <td>
                            <a
                              href={`/admin/projects?projectId=${encodeURIComponent(pm.projectId)}`}
                              style={{ color: "var(--admin-accent)", fontWeight: 700 }}
                            >
                              {pm.referenceCode}
                            </a>{" "}
                            · {pm.projectName}
                          </td>
                          <td>{pm.currency}</td>
                          <td>{formatMoneyCents(pm.budgetCents, pm.currency)}</td>
                          <td>{formatMoneyCents(pm.invoicedCents, pm.currency)}</td>
                          <td>{formatMoneyCents(pm.collectedCents, pm.currency)}</td>
                          <td>{formatMoneyCents(pm.approvedExpensesCents, pm.currency)}</td>
                          <td>
                            <strong
                              style={{
                                color: pm.marginCents >= 0 ? "#047857" : "#b91c1c",
                              }}
                            >
                              {formatMoneyCents(pm.marginCents, pm.currency)}
                            </strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </AdminSection>
          )}

          {/* Support & HR Sections */}
          <div className="admin-ui-grid-2">
            {data.support && (
              <AdminSection title="Customer Support SLA">
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                    gap: "0.65rem",
                  }}
                >
                  <AdminCard>
                    <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                      Total Tickets
                    </div>
                    <strong style={{ fontSize: "1.25rem" }}>{data.support.totalTickets}</strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                      Open / In Progress
                    </div>
                    <strong style={{ fontSize: "1.25rem" }}>
                      {data.support.openTickets} / {data.support.inProgressTickets}
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                      High Priority Open
                    </div>
                    <strong
                      style={{
                        fontSize: "1.25rem",
                        color: data.support.highPriorityOpen > 0 ? "#b91c1c" : "var(--admin-ink)",
                      }}
                    >
                      {data.support.highPriorityOpen}
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                      Resolved / Closed
                    </div>
                    <strong style={{ fontSize: "1.25rem", color: "#047857" }}>
                      {data.support.resolvedTickets + data.support.closedTickets}
                    </strong>
                  </AdminCard>
                </div>
              </AdminSection>
            )}

            {data.hr && (
              <AdminSection title="Human Resources">
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                    gap: "0.65rem",
                  }}
                >
                  <AdminCard>
                    <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                      Active / Total Personnel
                    </div>
                    <strong style={{ fontSize: "1.25rem" }}>
                      {data.hr.activePersonnel} / {data.hr.totalPersonnel}
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                      Pending Leave
                    </div>
                    <strong style={{ fontSize: "1.25rem", color: "#b45309" }}>
                      {data.hr.pendingLeaveRequests}
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                      Attendance ({data.days}d)
                    </div>
                    <strong style={{ fontSize: "1.25rem" }}>
                      {data.hr.attendanceRecordsInPeriod} logs (
                      {(data.hr.attendanceMinutesInPeriod / 60).toFixed(1)}h)
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                      Active Project Assignments
                    </div>
                    <strong style={{ fontSize: "1.25rem" }}>
                      {data.hr.activeProjectAssignments}
                    </strong>
                  </AdminCard>
                  <AdminCard>
                    <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                      Open Assigned Tasks
                    </div>
                    <strong style={{ fontSize: "1.25rem" }}>{data.hr.openAssignedTasks}</strong>
                  </AdminCard>
                </div>
              </AdminSection>
            )}
          </div>

          {(!data.crm || !data.projects || !data.finance || !data.support || !data.hr) && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                fontSize: "0.82rem",
                color: "var(--admin-ink-soft)",
              }}
            >
              <ShieldAlert size={15} />
              <span>
                Some BI sections are hidden because your role lacks read permission for those
                modules.
              </span>
            </div>
          )}
        </>
      )}
    </AdminPage>
  );
}

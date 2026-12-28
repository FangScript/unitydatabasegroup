import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  FileCheck2,
  FileText,
  FolderKanban,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MessageSquarePlus,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Logo } from "./shared";
import {
  createPortalTicketFn,
  getPortalDashboardFn,
  getPortalInvoiceDetailFn,
  getPortalSessionFn,
  getPortalTicketDetailFn,
  loginClientPortalFn,
  logoutClientPortalFn,
  replyPortalTicketFn,
  reviewPortalDeliverableFn,
  switchPortalClientFn,
} from "@/lib/portal-server";

type PortalSessionResult = Awaited<ReturnType<typeof getPortalSessionFn>>;
type AuthenticatedSession = Extract<PortalSessionResult, { authenticated: true }>;
type PortalDashboardResult = Awaited<ReturnType<typeof getPortalDashboardFn>>;
type PortalInvoiceDetailResult = Awaited<ReturnType<typeof getPortalInvoiceDetailFn>>;
type PortalTicketDetailResult = Awaited<ReturnType<typeof getPortalTicketDetailFn>>;
type PortalTab = "overview" | "projects" | "invoices" | "agreements" | "tickets";

const TICKET_CATEGORIES = ["General", "Technical Support", "Billing", "Access & Security"] as const;
const TICKET_PRIORITIES = ["Low", "Medium", "High", "Critical"] as const;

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

function badgeClass(status: string): string {
  const s = status.toLowerCase();
  if (
    s === "active" ||
    s === "paid" ||
    s === "approved" ||
    s === "resolved" ||
    s === "completed" ||
    s === "signed" ||
    s === "accepted"
  )
    return "portal-badge success";
  if (
    s === "in progress" ||
    s === "sent" ||
    s === "viewed" ||
    s === "awaiting signature" ||
    s === "partially paid" ||
    s === "waiting for customer" ||
    s === "submitted" ||
    s === "in review" ||
    s === "at risk"
  )
    return "portal-badge warning";
  if (
    s === "closed" ||
    s === "void" ||
    s === "critical" ||
    s === "high" ||
    s === "changes requested"
  )
    return "portal-badge danger";
  return "portal-badge";
}

const PORTAL_SCOPED_CSS = `
.portal-app {
  --admin-bg: #f6f2fc;
  --admin-surface: #ffffff;
  --admin-ink: #2e1065;
  --admin-ink-soft: #5b4b73;
  --admin-accent: #6d28d9;
  --admin-accent-hover: #5b21b6;
  --admin-border: rgba(109, 40, 217, 0.14);
  --admin-border-strong: rgba(109, 40, 217, 0.28);
  min-height: 100dvh;
  background: var(--admin-bg);
  color: var(--admin-ink);
  display: flex;
  flex-direction: column;
  max-width: 100%;
  overflow-x: hidden;
}
.portal-app *, .portal-app *::before, .portal-app *::after {
  box-sizing: border-box;
}
.portal-header {
  background: var(--admin-surface);
  border-bottom: 1px solid var(--admin-border);
  position: sticky;
  top: 0;
  z-index: 20;
}
.portal-header-inner {
  max-width: 1240px;
  width: 100%;
  margin: 0 auto;
  padding: 0.85rem 1.25rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
}
.portal-brand {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.portal-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  background: #f3ecff;
  color: var(--admin-accent);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}
.portal-user-bar {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.portal-main {
  max-width: 1240px;
  width: 100%;
  margin: 0 auto;
  padding: 1.4rem 1.25rem 2.5rem;
  display: grid;
  gap: 1.25rem;
  flex: 1;
}
.portal-nav {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.portal-tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.6rem 0.95rem;
  border-radius: 9px;
  border: 1px solid var(--admin-border);
  background: var(--admin-surface);
  color: var(--admin-ink-soft);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.portal-tab-btn.active {
  background: #f3ecff;
  color: var(--admin-ink);
  border-color: var(--admin-accent);
}
.portal-kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 0.9rem;
}
.portal-card {
  background: var(--admin-surface);
  border: 1px solid var(--admin-border);
  border-radius: 12px;
  padding: 1.2rem;
  box-shadow: 0 4px 18px rgba(46, 16, 101, 0.045);
  min-width: 0;
  max-width: 100%;
}
.portal-card h2, .portal-card h3 {
  margin: 0 0 0.75rem;
  color: var(--admin-ink);
}
.portal-kpi-card {
  background: var(--admin-surface);
  border: 1px solid var(--admin-border);
  border-radius: 12px;
  padding: 1rem 1.1rem;
  display: grid;
  gap: 0.3rem;
}
.portal-kpi-card span {
  font-size: 0.74rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--admin-ink-soft);
}
.portal-kpi-card strong {
  font-size: 1.65rem;
  line-height: 1.15;
  color: var(--admin-ink);
}
.portal-table-wrap, .portal-app .table-scroll {
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  border: 1px solid var(--admin-border);
  border-radius: 10px;
  background: var(--admin-surface);
}
.portal-table {
  width: 100%;
  min-width: 560px;
  border-collapse: collapse;
  text-align: left;
}
.portal-table th {
  padding: 0.75rem 0.9rem;
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--admin-ink-soft);
  background: #faf7ff;
  border-bottom: 1px solid var(--admin-border);
  white-space: nowrap;
}
.portal-table td {
  padding: 0.75rem 0.9rem;
  font-size: 0.84rem;
  border-bottom: 1px solid var(--admin-border);
  vertical-align: middle;
}
.portal-table tbody tr:last-child td {
  border-bottom: 0;
}
.portal-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 600;
  background: #f3ecff;
  color: #5b21b6;
  white-space: nowrap;
}
.portal-badge.success {
  background: #ecfdf5;
  color: #047857;
}
.portal-badge.warning {
  background: #fffbeb;
  color: #b45309;
}
.portal-badge.danger {
  background: #fef2f2;
  color: #b91c1c;
}
.portal-btn-primary, .portal-btn-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: 40px;
  padding: 0 1rem;
  border-radius: 9px;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
  white-space: nowrap;
}
.portal-btn-primary {
  background: linear-gradient(135deg, #6d28d9 0%, #5b21b6 100%);
  color: #ffffff;
  border: 1px solid #5b21b6;
}
.portal-btn-primary:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.portal-btn-secondary {
  background: #ffffff;
  color: var(--admin-ink);
  border: 1px solid var(--admin-border-strong);
}
.portal-app label {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--admin-ink);
}
.portal-app input, .portal-app select, .portal-app textarea {
  width: 100%;
  min-height: 40px;
  padding: 0.5rem 0.75rem;
  background: #ffffff;
  color: #1f1633;
  border: 1px solid #d9d0ea;
  border-radius: 8px;
  font-family: inherit;
  font-size: 0.88rem;
}
.portal-app textarea {
  min-height: 96px;
  resize: vertical;
}
.portal-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 0.85rem;
}
.portal-split {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
}
.portal-login-shell {
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: 1.5rem 1rem;
  background: radial-gradient(circle at 80% 20%, rgba(167, 139, 250, 0.25), transparent 55%), var(--admin-bg);
}
.portal-login-card {
  width: min(460px, 100%);
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-strong);
  border-radius: 16px;
  padding: clamp(1.35rem, 3.5vw, 2.2rem);
  box-shadow: 0 20px 50px rgba(46, 16, 101, 0.1);
  display: grid;
  gap: 1rem;
}
@media (max-width: 780px) {
  .portal-split {
    grid-template-columns: 1fr;
  }
}
`;

export function ClientPortal() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [session, setSession] = useState<AuthenticatedSession | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  const [tab, setTab] = useState<PortalTab>("overview");
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [dashboard, setDashboard] = useState<PortalDashboardResult | null>(null);
  const [switchingOrg, setSwitchingOrg] = useState(false);

  const [showNewTicket, setShowNewTicket] = useState(false);
  const [creatingTicket, setCreatingTicket] = useState(false);
  const [ticketForm, setTicketForm] = useState({
    subject: "",
    projectId: "",
    category: "General",
    priority: "Medium" as (typeof TICKET_PRIORITIES)[number],
    description: "",
  });

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [loadingTicketDetail, setLoadingTicketDetail] = useState(false);
  const [ticketDetail, setTicketDetail] = useState<PortalTicketDetailResult | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [loadingInvoiceDetail, setLoadingInvoiceDetail] = useState(false);
  const [invoiceDetail, setInvoiceDetail] = useState<PortalInvoiceDetailResult | null>(null);

  const [reviewingDeliverableId, setReviewingDeliverableId] = useState<string | null>(null);
  const [deliverableFeedback, setDeliverableFeedback] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadSession = useCallback(async () => {
    setCheckingSession(true);
    try {
      const res = await getPortalSessionFn();
      if (res.authenticated) {
        setSession(res);
      } else {
        setSession(null);
      }
    } catch {
      setSession(null);
    } finally {
      setCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const loadDashboard = useCallback(async () => {
    setLoadingDashboard(true);
    try {
      const res = await getPortalDashboardFn();
      setDashboard(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load client portal dashboard.");
    } finally {
      setLoadingDashboard(false);
    }
  }, []);

  useEffect(() => {
    if (!session) {
      setDashboard(null);
      return;
    }
    void loadDashboard();
  }, [session, session?.activeClient.id, loadDashboard]);

  const loadTicketDetail = useCallback(async (ticketId: string) => {
    setSelectedTicketId(ticketId);
    setLoadingTicketDetail(true);
    try {
      const res = await getPortalTicketDetailFn({ data: { ticketId } });
      setTicketDetail(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load ticket conversation.");
      setTicketDetail(null);
    } finally {
      setLoadingTicketDetail(false);
    }
  }, []);

  const loadInvoiceDetail = useCallback(async (invoiceId: string) => {
    setSelectedInvoiceId(invoiceId);
    setLoadingInvoiceDetail(true);
    try {
      const res = await getPortalInvoiceDetailFn({ data: { invoiceId } });
      setInvoiceDetail(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load invoice detail.");
      setInvoiceDetail(null);
    } finally {
      setLoadingInvoiceDetail(false);
    }
  }, []);

  async function handleReviewDeliverable(
    deliverableId: string,
    decision: "Approved" | "Changes Requested",
  ) {
    setSubmittingReview(true);
    try {
      await reviewPortalDeliverableFn({
        data: {
          deliverableId,
          decision,
          ...(deliverableFeedback.trim() ? { feedback: deliverableFeedback.trim() } : {}),
        },
      });
      toast.success(
        decision === "Approved" ? "Deliverable approved." : "Changes requested with your feedback.",
      );
      setReviewingDeliverableId(null);
      setDeliverableFeedback("");
      await loadDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit deliverable review.");
    } finally {
      setSubmittingReview(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    setLoggingIn(true);
    try {
      const res = await loginClientPortalFn({
        data: { email: email.trim(), password },
      });
      if (!res.ok) {
        setLoginError(res.error);
        return;
      }
      setPassword("");
      await loadSession();
      toast.success("Signed in to Unity Client Portal.");
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    try {
      await logoutClientPortalFn();
    } finally {
      setSession(null);
      setDashboard(null);
      setSelectedTicketId(null);
      setTicketDetail(null);
      setSelectedInvoiceId(null);
      setInvoiceDetail(null);
      setReviewingDeliverableId(null);
      toast.success("Signed out.");
    }
  }

  async function handleSwitchOrganization(clientId: string) {
    if (!session || clientId === session.activeClient.id) return;
    setSwitchingOrg(true);
    try {
      const updated = await switchPortalClientFn({ data: { clientId } });
      setSession({
        authenticated: true,
        user: updated.user,
        activeClient: updated.activeClient,
        memberships: updated.memberships,
      });
      setSelectedTicketId(null);
      setTicketDetail(null);
      setSelectedInvoiceId(null);
      setInvoiceDetail(null);
      setReviewingDeliverableId(null);
      toast.success(`Switched organization to ${updated.activeClient.companyName}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to switch client organization.");
    } finally {
      setSwitchingOrg(false);
    }
  }

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    setCreatingTicket(true);
    try {
      const res = await createPortalTicketFn({
        data: {
          subject: ticketForm.subject.trim(),
          projectId: ticketForm.projectId || null,
          category: ticketForm.category,
          priority: ticketForm.priority,
          description: ticketForm.description.trim(),
        },
      });
      toast.success(`Support ticket ${res.ticket.referenceCode} created.`);
      setShowNewTicket(false);
      setTicketForm({
        subject: "",
        projectId: "",
        category: "General",
        priority: "Medium",
        description: "",
      });
      await loadDashboard();
      await loadTicketDetail(res.ticket.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create support ticket.");
    } finally {
      setCreatingTicket(false);
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!ticketDetail || !replyBody.trim()) return;
    setSendingReply(true);
    try {
      await replyPortalTicketFn({
        data: {
          ticketId: ticketDetail.ticket.id,
          body: replyBody.trim(),
        },
      });
      toast.success("Reply sent.");
      setReplyBody("");
      await Promise.all([loadTicketDetail(ticketDetail.ticket.id), loadDashboard()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send reply.");
    } finally {
      setSendingReply(false);
    }
  }

  const projectMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of dashboard?.summary.projects ?? []) {
      map.set(p.id, `${p.referenceCode} · ${p.name}`);
    }
    return map;
  }, [dashboard?.summary.projects]);

  if (checkingSession) {
    return (
      <div className="portal-app">
        <style>{PORTAL_SCOPED_CSS}</style>
        <div className="portal-login-shell">
          <div className="portal-login-card" style={{ textAlign: "center" }}>
            <Logo />
            <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>
              Verifying client portal session...
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="portal-app">
        <style>{PORTAL_SCOPED_CSS}</style>
        <div className="portal-login-shell">
          <div className="portal-login-card">
            <div style={{ display: "grid", gap: "0.45rem" }}>
              <Logo />
              <span className="portal-pill" style={{ width: "fit-content", marginTop: "0.35rem" }}>
                <ShieldCheck size={14} /> Unity Client Portal
              </span>
              <h1 style={{ margin: "0.25rem 0 0", fontSize: "1.45rem" }}>
                Sign in to your workspace
              </h1>
              <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--admin-ink-soft)" }}>
                View active projects, client-visible deliverables, invoices, and support tickets.
              </p>
            </div>

            <form onSubmit={handleLogin} style={{ display: "grid", gap: "0.85rem" }}>
              <label>
                Work Email
                <input
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your portal password"
                />
              </label>
              {loginError && (
                <p
                  role="alert"
                  style={{
                    margin: 0,
                    padding: "0.55rem 0.75rem",
                    borderRadius: "8px",
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    color: "#b91c1c",
                    fontSize: "0.82rem",
                  }}
                >
                  {loginError}
                </p>
              )}
              <button type="submit" className="portal-btn-primary" disabled={loggingIn}>
                {loggingIn ? "Signing In..." : "Sign In to Client Portal"}{" "}
                <ArrowUpRight size={16} />
              </button>
            </form>

            <div
              style={{
                borderTop: "1px solid var(--admin-border)",
                paddingTop: "0.85rem",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.5rem",
                flexWrap: "wrap",
                fontSize: "0.8rem",
                color: "var(--admin-ink-soft)",
              }}
            >
              <span>Provisioned by Unity account team</span>
              <Link
                to="/"
                style={{
                  color: "var(--admin-accent)",
                  fontWeight: 600,
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.25rem",
                }}
              >
                Back to Website <ArrowUpRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const summary = dashboard?.summary;
  const outstandingCents = (summary?.invoices ?? []).reduce(
    (sum, inv) =>
      inv.status === "Void" || inv.status === "Archived"
        ? sum
        : sum + Math.max(0, inv.totalCents - inv.paidCents),
    0,
  );

  return (
    <div className="portal-app">
      <style>{PORTAL_SCOPED_CSS}</style>
      <header className="portal-header">
        <div className="portal-header-inner">
          <div className="portal-brand">
            <Logo small />
            <span className="portal-pill">Client Portal</span>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                fontSize: "0.85rem",
                fontWeight: 600,
              }}
            >
              <Building2 size={15} />
              {session.activeClient.companyName}
            </span>
          </div>

          <div className="portal-user-bar">
            {session.memberships.length > 1 && (
              <label style={{ flexDirection: "row", alignItems: "center", gap: "0.4rem" }}>
                <span style={{ fontSize: "0.78rem", whiteSpace: "nowrap" }}>Organization:</span>
                <select
                  aria-label="Switch active client organization"
                  value={session.activeClient.id}
                  disabled={switchingOrg}
                  onChange={(e) => void handleSwitchOrganization(e.target.value)}
                  style={{ minWidth: "170px", minHeight: "36px" }}
                >
                  {session.memberships.map((m) => (
                    <option key={m.clientId} value={m.clientId}>
                      {m.companyName} ({m.role})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div style={{ textAlign: "right", fontSize: "0.8rem" }}>
              <strong style={{ display: "block" }}>{session.user.fullName}</strong>
              <span style={{ color: "var(--admin-ink-soft)" }}>
                {session.user.email} · {session.activeClient.role}
              </span>
            </div>

            <button
              type="button"
              className="portal-btn-secondary"
              onClick={() => void handleLogout()}
            >
              <LogOut size={15} /> Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="portal-main">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "0.75rem",
            flexWrap: "wrap",
          }}
        >
          <nav className="portal-nav" aria-label="Client portal navigation">
            {(
              [
                ["overview", "Overview", LayoutDashboard],
                ["projects", "Projects & Deliverables", FolderKanban],
                ["invoices", "Invoices", FileText],
                ["agreements", "Agreements", FileCheck2],
                ["tickets", "Support Tickets", LifeBuoy],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                className={`portal-tab-btn${tab === key ? " active" : ""}`}
                onClick={() => setTab(key)}
              >
                <Icon size={15} /> {label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            className="portal-btn-secondary"
            disabled={loadingDashboard}
            onClick={() => void loadDashboard()}
          >
            <RefreshCw size={15} /> Refresh
          </button>
        </div>

        {/* OVERVIEW TAB */}
        {tab === "overview" && (
          <div style={{ display: "grid", gap: "1rem" }}>
            <div className="portal-kpi-grid">
              <article className="portal-kpi-card">
                <span>Active Projects</span>
                <strong>{summary?.projects.length ?? 0}</strong>
              </article>
              <article className="portal-kpi-card">
                <span>Client Deliverables</span>
                <strong>{summary?.deliverables.length ?? 0}</strong>
              </article>
              <article className="portal-kpi-card">
                <span>Invoices</span>
                <strong>{summary?.invoices.length ?? 0}</strong>
              </article>
              <article className="portal-kpi-card">
                <span>Outstanding Balance</span>
                <strong>
                  {formatMoney(outstandingCents, summary?.invoices[0]?.currency ?? "USD")}
                </strong>
              </article>
              <article className="portal-kpi-card">
                <span>Support Tickets</span>
                <strong>{summary?.tickets.length ?? 0}</strong>
              </article>
            </div>

            <div className="portal-split">
              <section className="portal-card">
                <h3>Recent Projects</h3>
                {!summary || summary.projects.length === 0 ? (
                  <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--admin-ink-soft)" }}>
                    No projects assigned to {session.activeClient.companyName} yet.
                  </p>
                ) : (
                  <div className="portal-table-wrap table-scroll">
                    <table className="portal-table">
                      <thead>
                        <tr>
                          <th>Project</th>
                          <th>Status</th>
                          <th>Health</th>
                          <th>Target Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summary.projects.slice(0, 5).map((p) => (
                          <tr key={p.id}>
                            <td>
                              <strong>
                                {p.referenceCode} · {p.name}
                              </strong>
                            </td>
                            <td>
                              <span className={badgeClass(p.status)}>{p.status}</span>
                            </td>
                            <td>
                              <span className={badgeClass(p.health)}>{p.health}</span>
                            </td>
                            <td>{p.targetDate || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="portal-card">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "0.75rem",
                  }}
                >
                  <h3 style={{ margin: 0 }}>Recent Support Tickets</h3>
                  <button
                    type="button"
                    className="portal-btn-secondary"
                    onClick={() => {
                      setTab("tickets");
                      setShowNewTicket(true);
                    }}
                  >
                    <MessageSquarePlus size={14} /> New Ticket
                  </button>
                </div>
                {!summary || summary.tickets.length === 0 ? (
                  <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--admin-ink-soft)" }}>
                    No support tickets opened yet.
                  </p>
                ) : (
                  <div className="portal-table-wrap table-scroll">
                    <table className="portal-table">
                      <thead>
                        <tr>
                          <th>Ref</th>
                          <th>Subject</th>
                          <th>Status</th>
                          <th>Priority</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summary.tickets.slice(0, 5).map((t) => (
                          <tr key={t.id}>
                            <td>
                              <button
                                type="button"
                                style={{
                                  border: 0,
                                  background: "transparent",
                                  color: "var(--admin-accent)",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                  padding: 0,
                                }}
                                onClick={() => {
                                  setTab("tickets");
                                  void loadTicketDetail(t.id);
                                }}
                              >
                                {t.referenceCode}
                              </button>
                            </td>
                            <td>{t.subject}</td>
                            <td>
                              <span className={badgeClass(t.status)}>{t.status}</span>
                            </td>
                            <td>
                              <span className={badgeClass(t.priority)}>{t.priority}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* PROJECTS & DELIVERABLES TAB */}
        {tab === "projects" && (
          <div style={{ display: "grid", gap: "1rem" }}>
            <section className="portal-card">
              <h2>Projects</h2>
              {!summary || summary.projects.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--admin-ink-soft)" }}>
                  No active projects found for {session.activeClient.companyName}.
                </p>
              ) : (
                <div className="portal-table-wrap table-scroll">
                  <table className="portal-table">
                    <thead>
                      <tr>
                        <th>Reference</th>
                        <th>Project Name</th>
                        <th>Status</th>
                        <th>Health</th>
                        <th>Target Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.projects.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <strong>{p.referenceCode}</strong>
                          </td>
                          <td>{p.name}</td>
                          <td>
                            <span className={badgeClass(p.status)}>{p.status}</span>
                          </td>
                          <td>
                            <span className={badgeClass(p.health)}>{p.health}</span>
                          </td>
                          <td>{p.targetDate || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="portal-card">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "0.5rem",
                  marginBottom: "0.75rem",
                }}
              >
                <h2 style={{ margin: 0 }}>Client Deliverables</h2>
                {session.activeClient.role === "Client Administrator" && (
                  <span style={{ fontSize: "0.78rem", color: "var(--admin-ink-soft)" }}>
                    As Client Administrator, you can approve or request changes on Submitted / In
                    Review deliverables.
                  </span>
                )}
              </div>
              {!summary || summary.deliverables.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--admin-ink-soft)" }}>
                  No client-visible deliverables have been published yet.
                </p>
              ) : (
                <div style={{ display: "grid", gap: "0.9rem" }}>
                  <div className="portal-table-wrap table-scroll">
                    <table className="portal-table">
                      <thead>
                        <tr>
                          <th>Title</th>
                          <th>Project</th>
                          <th>Version</th>
                          <th>Status</th>
                          <th>Feedback</th>
                          {session.activeClient.role === "Client Administrator" && (
                            <th style={{ textAlign: "right" }}>Review</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {summary.deliverables.map((d) => {
                          const canReview =
                            session.activeClient.role === "Client Administrator" &&
                            (d.status === "Submitted" || d.status === "In Review");
                          return (
                            <tr key={d.id}>
                              <td>
                                <strong>{d.title}</strong>
                                {d.description && (
                                  <div
                                    style={{
                                      fontSize: "0.76rem",
                                      color: "var(--admin-ink-soft)",
                                    }}
                                  >
                                    {d.description}
                                  </div>
                                )}
                              </td>
                              <td>{projectMap.get(d.projectId) ?? d.projectId}</td>
                              <td>{d.versionLabel}</td>
                              <td>
                                <span className={badgeClass(d.status)}>{d.status}</span>
                              </td>
                              <td style={{ fontSize: "0.8rem", color: "var(--admin-ink-soft)" }}>
                                {d.feedback || "—"}
                              </td>
                              {session.activeClient.role === "Client Administrator" && (
                                <td style={{ textAlign: "right" }}>
                                  {canReview ? (
                                    <button
                                      type="button"
                                      className="portal-btn-secondary"
                                      onClick={() => {
                                        setReviewingDeliverableId(d.id);
                                        setDeliverableFeedback(d.feedback ?? "");
                                      }}
                                    >
                                      <CheckCircle2 size={14} /> Review
                                    </button>
                                  ) : (
                                    <span
                                      style={{
                                        fontSize: "0.78rem",
                                        color: "var(--admin-ink-soft)",
                                      }}
                                    >
                                      {d.status === "Approved" && d.approvedAt
                                        ? `Approved ${new Date(d.approvedAt).toLocaleDateString()}`
                                        : "Reviewed"}
                                    </span>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {reviewingDeliverableId &&
                    session.activeClient.role === "Client Administrator" &&
                    (() => {
                      const target = summary.deliverables.find(
                        (d) => d.id === reviewingDeliverableId,
                      );
                      if (!target) return null;
                      return (
                        <div
                          style={{
                            border: "1px solid var(--admin-border-strong)",
                            borderRadius: "10px",
                            padding: "1rem",
                            background: "#faf7ff",
                            display: "grid",
                            gap: "0.75rem",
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
                            <strong>
                              Review Deliverable: {target.title} ({target.versionLabel})
                            </strong>
                            <button
                              type="button"
                              className="portal-btn-secondary"
                              onClick={() => {
                                setReviewingDeliverableId(null);
                                setDeliverableFeedback("");
                              }}
                            >
                              <X size={14} /> Cancel
                            </button>
                          </div>
                          <label>
                            Review Feedback (Optional)
                            <textarea
                              value={deliverableFeedback}
                              onChange={(e) => setDeliverableFeedback(e.target.value)}
                              placeholder="Share approval notes or requested revisions..."
                            />
                          </label>
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "flex-end",
                              gap: "0.5rem",
                              flexWrap: "wrap",
                            }}
                          >
                            <button
                              type="button"
                              className="portal-btn-secondary"
                              disabled={submittingReview}
                              onClick={() =>
                                void handleReviewDeliverable(target.id, "Changes Requested")
                              }
                            >
                              Request Changes
                            </button>
                            <button
                              type="button"
                              className="portal-btn-primary"
                              disabled={submittingReview}
                              onClick={() => void handleReviewDeliverable(target.id, "Approved")}
                            >
                              <CheckCircle2 size={15} />{" "}
                              {submittingReview ? "Saving..." : "Approve Deliverable"}
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                </div>
              )}
            </section>
          </div>
        )}

        {/* INVOICES TAB */}
        {tab === "invoices" && (
          <div style={{ display: "grid", gap: "1rem" }}>
            {selectedInvoiceId && (
              <section className="portal-card">
                {loadingInvoiceDetail ? (
                  <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>
                    Loading invoice breakdown...
                  </p>
                ) : invoiceDetail ? (
                  <div style={{ display: "grid", gap: "0.95rem" }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: "0.75rem",
                        borderBottom: "1px solid var(--admin-border)",
                        paddingBottom: "0.75rem",
                        flexWrap: "wrap",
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
                          <h2 style={{ margin: 0 }}>
                            {invoiceDetail.invoice.referenceCode} — {invoiceDetail.invoice.title}
                          </h2>
                          <span className={badgeClass(invoiceDetail.invoice.status)}>
                            {invoiceDetail.invoice.status}
                          </span>
                        </div>
                        <p
                          style={{
                            margin: "0.25rem 0 0",
                            fontSize: "0.8rem",
                            color: "var(--admin-ink-soft)",
                          }}
                        >
                          Issued: {invoiceDetail.invoice.issueDate || "—"} · Due:{" "}
                          {invoiceDetail.invoice.dueDate || "—"} · Terms:{" "}
                          {invoiceDetail.invoice.paymentTerms}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="portal-btn-secondary"
                        onClick={() => {
                          setSelectedInvoiceId(null);
                          setInvoiceDetail(null);
                        }}
                      >
                        <X size={15} /> Close
                      </button>
                    </div>

                    <div>
                      <strong
                        style={{ display: "block", marginBottom: "0.45rem", fontSize: "0.88rem" }}
                      >
                        Line Items
                      </strong>
                      <div className="portal-table-wrap table-scroll">
                        <table className="portal-table">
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
                                    {formatMoney(
                                      item.lineTotalCents,
                                      invoiceDetail.invoice.currency,
                                    )}
                                  </strong>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                        gap: "0.65rem",
                        padding: "0.85rem",
                        borderRadius: "10px",
                        background: "#faf7ff",
                        border: "1px solid var(--admin-border)",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                          Subtotal
                        </div>
                        <strong>
                          {formatMoney(
                            invoiceDetail.invoice.subtotalCents,
                            invoiceDetail.invoice.currency,
                          )}
                        </strong>
                      </div>
                      <div>
                        <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                          Discount
                        </div>
                        <strong>
                          -
                          {formatMoney(
                            invoiceDetail.invoice.discountCents,
                            invoiceDetail.invoice.currency,
                          )}
                        </strong>
                      </div>
                      <div>
                        <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                          Tax ({(invoiceDetail.invoice.taxRateBps / 100).toFixed(2)}%)
                        </div>
                        <strong>
                          {formatMoney(
                            invoiceDetail.invoice.taxCents,
                            invoiceDetail.invoice.currency,
                          )}
                        </strong>
                      </div>
                      <div>
                        <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                          Total / Paid
                        </div>
                        <strong>
                          {formatMoney(
                            invoiceDetail.invoice.totalCents,
                            invoiceDetail.invoice.currency,
                          )}{" "}
                          /{" "}
                          {formatMoney(
                            invoiceDetail.invoice.paidCents,
                            invoiceDetail.invoice.currency,
                          )}
                        </strong>
                      </div>
                      <div>
                        <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                          Balance Due
                        </div>
                        <strong style={{ color: "var(--admin-accent)" }}>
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

                    <div>
                      <strong
                        style={{ display: "block", marginBottom: "0.45rem", fontSize: "0.88rem" }}
                      >
                        Recorded Payments ({invoiceDetail.payments.length})
                      </strong>
                      {invoiceDetail.payments.length === 0 ? (
                        <p
                          style={{
                            margin: 0,
                            fontSize: "0.84rem",
                            color: "var(--admin-ink-soft)",
                          }}
                        >
                          No payments recorded yet.
                        </p>
                      ) : (
                        <div className="portal-table-wrap table-scroll">
                          <table className="portal-table">
                            <thead>
                              <tr>
                                <th>Reference</th>
                                <th>Method</th>
                                <th>Status</th>
                                <th>Received</th>
                                <th>Amount</th>
                              </tr>
                            </thead>
                            <tbody>
                              {invoiceDetail.payments.map((pay) => (
                                <tr key={pay.id}>
                                  <td>{pay.referenceCode || pay.id}</td>
                                  <td>{pay.method}</td>
                                  <td>
                                    <span className={badgeClass(pay.status)}>{pay.status}</span>
                                  </td>
                                  <td>{new Date(pay.receivedAt).toLocaleDateString()}</td>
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
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--admin-ink-soft)" }}>
                    Invoice not found.
                  </p>
                )}
              </section>
            )}

            <section className="portal-card">
              <h2>Invoices</h2>
              {!summary || summary.invoices.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--admin-ink-soft)" }}>
                  No issued invoices found for {session.activeClient.companyName}.
                </p>
              ) : (
                <div className="portal-table-wrap table-scroll">
                  <table className="portal-table">
                    <thead>
                      <tr>
                        <th>Reference</th>
                        <th>Title</th>
                        <th>Status</th>
                        <th>Due Date</th>
                        <th>Total</th>
                        <th>Paid</th>
                        <th>Balance Due</th>
                        <th style={{ textAlign: "right" }}>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.invoices.map((inv) => {
                        const balance = Math.max(0, inv.totalCents - inv.paidCents);
                        return (
                          <tr key={inv.id}>
                            <td>
                              <button
                                type="button"
                                style={{
                                  border: 0,
                                  background: "transparent",
                                  color: "var(--admin-accent)",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                  padding: 0,
                                }}
                                onClick={() => void loadInvoiceDetail(inv.id)}
                              >
                                {inv.referenceCode}
                              </button>
                            </td>
                            <td>{inv.title}</td>
                            <td>
                              <span className={badgeClass(inv.status)}>{inv.status}</span>
                            </td>
                            <td>{inv.dueDate || "—"}</td>
                            <td>{formatMoney(inv.totalCents, inv.currency)}</td>
                            <td>{formatMoney(inv.paidCents, inv.currency)}</td>
                            <td>
                              <strong>{formatMoney(balance, inv.currency)}</strong>
                            </td>
                            <td style={{ textAlign: "right" }}>
                              <button
                                type="button"
                                className="portal-btn-secondary"
                                onClick={() => void loadInvoiceDetail(inv.id)}
                              >
                                View Breakdown
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* AGREEMENTS TAB (READ-ONLY CONTRACTS & PROPOSALS) */}
        {tab === "agreements" && (
          <div style={{ display: "grid", gap: "1rem" }}>
            <section className="portal-card">
              <h2>Contracts</h2>
              {!summary || summary.contracts.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--admin-ink-soft)" }}>
                  No issued contracts found for {session.activeClient.companyName}.
                </p>
              ) : (
                <div className="portal-table-wrap table-scroll">
                  <table className="portal-table">
                    <thead>
                      <tr>
                        <th>Title</th>
                        <th>Category</th>
                        <th>Status</th>
                        <th>Amount</th>
                        <th>Payment Terms</th>
                        <th>Start Date</th>
                        <th>Sent / Signed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.contracts.map((c) => (
                        <tr key={c.id}>
                          <td>
                            <strong>{c.title}</strong>
                            {c.canDownload && (
                              <a href={`/api/portal/contracts/${encodeURIComponent(c.id)}/signed`}>
                                Download signed PDF
                              </a>
                            )}
                          </td>
                          <td>{c.category}</td>
                          <td>
                            <span className={badgeClass(c.status)}>{c.status}</span>
                          </td>
                          <td>
                            {c.contractAmountUsd !== null
                              ? `${c.currency} ${c.contractAmountUsd.toLocaleString("en-US")}`
                              : "—"}
                          </td>
                          <td>{c.paymentTerms || "—"}</td>
                          <td>{c.startDate || "—"}</td>
                          <td style={{ fontSize: "0.8rem", color: "var(--admin-ink-soft)" }}>
                            {c.signedAt
                              ? `Signed ${new Date(c.signedAt).toLocaleDateString()}`
                              : c.sentAt
                                ? `Sent ${new Date(c.sentAt).toLocaleDateString()}`
                                : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="portal-card">
              <h2>Proposals</h2>
              {!summary || summary.proposals.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--admin-ink-soft)" }}>
                  No sent or accepted proposals found for {session.activeClient.companyName}.
                </p>
              ) : (
                <div className="portal-table-wrap table-scroll">
                  <table className="portal-table">
                    <thead>
                      <tr>
                        <th>Reference</th>
                        <th>Title</th>
                        <th>Status</th>
                        <th>Total</th>
                        <th>Valid Until</th>
                        <th>Payment Schedule</th>
                        <th>Scope Summary</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.proposals.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <strong>{p.referenceCode}</strong>
                          </td>
                          <td>{p.title}</td>
                          <td>
                            <span className={badgeClass(p.status)}>{p.status}</span>
                          </td>
                          <td>
                            <strong>{formatMoney(p.totalCents, p.currency)}</strong>
                          </td>
                          <td>{p.validUntil || "—"}</td>
                          <td>{p.paymentSchedule || "—"}</td>
                          <td style={{ fontSize: "0.8rem", color: "var(--admin-ink-soft)" }}>
                            {p.scopeSummary || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* SUPPORT TICKETS TAB */}
        {tab === "tickets" && (
          <div style={{ display: "grid", gap: "1rem" }}>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="portal-btn-primary"
                onClick={() => setShowNewTicket((v) => !v)}
              >
                <MessageSquarePlus size={15} /> New Support Ticket
              </button>
            </div>

            {showNewTicket && (
              <section className="portal-card">
                <h2>Create Support Ticket</h2>
                <form onSubmit={handleCreateTicket} style={{ display: "grid", gap: "0.85rem" }}>
                  <div className="portal-form-grid">
                    <label>
                      Subject *
                      <input
                        required
                        value={ticketForm.subject}
                        onChange={(e) => setTicketForm((f) => ({ ...f, subject: e.target.value }))}
                        placeholder="Brief summary of your request"
                      />
                    </label>
                    <label>
                      Related Project (Optional)
                      <select
                        value={ticketForm.projectId}
                        onChange={(e) =>
                          setTicketForm((f) => ({ ...f, projectId: e.target.value }))
                        }
                      >
                        <option value="">— General Inquiry —</option>
                        {(summary?.projects ?? []).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.referenceCode} · {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Category
                      <select
                        value={ticketForm.category}
                        onChange={(e) => setTicketForm((f) => ({ ...f, category: e.target.value }))}
                      >
                        {TICKET_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Priority
                      <select
                        value={ticketForm.priority}
                        onChange={(e) =>
                          setTicketForm((f) => ({
                            ...f,
                            priority: e.target.value as (typeof TICKET_PRIORITIES)[number],
                          }))
                        }
                      >
                        {TICKET_PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label>
                    Description
                    <textarea
                      value={ticketForm.description}
                      onChange={(e) =>
                        setTicketForm((f) => ({ ...f, description: e.target.value }))
                      }
                      placeholder="Include environment details, impact, or questions for our engineering team..."
                    />
                  </label>

                  <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                    <button
                      type="button"
                      className="portal-btn-secondary"
                      onClick={() => setShowNewTicket(false)}
                    >
                      Cancel
                    </button>
                    <button type="submit" className="portal-btn-primary" disabled={creatingTicket}>
                      {creatingTicket ? "Submitting..." : "Submit Ticket"}
                    </button>
                  </div>
                </form>
              </section>
            )}

            {selectedTicketId && (
              <section className="portal-card">
                {loadingTicketDetail ? (
                  <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>
                    Loading ticket thread...
                  </p>
                ) : ticketDetail ? (
                  <div style={{ display: "grid", gap: "0.95rem" }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: "0.75rem",
                        borderBottom: "1px solid var(--admin-border)",
                        paddingBottom: "0.75rem",
                        flexWrap: "wrap",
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
                          <h2 style={{ margin: 0 }}>
                            {ticketDetail.ticket.referenceCode} — {ticketDetail.ticket.subject}
                          </h2>
                          <span className={badgeClass(ticketDetail.ticket.status)}>
                            {ticketDetail.ticket.status}
                          </span>
                          <span className={badgeClass(ticketDetail.ticket.priority)}>
                            {ticketDetail.ticket.priority}
                          </span>
                        </div>
                        <p
                          style={{
                            margin: "0.25rem 0 0",
                            fontSize: "0.8rem",
                            color: "var(--admin-ink-soft)",
                          }}
                        >
                          Category: {ticketDetail.ticket.category} · Updated{" "}
                          {new Date(ticketDetail.ticket.updatedAt).toLocaleString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="portal-btn-secondary"
                        onClick={() => {
                          setSelectedTicketId(null);
                          setTicketDetail(null);
                        }}
                      >
                        <X size={15} /> Close
                      </button>
                    </div>

                    {ticketDetail.ticket.description && (
                      <div
                        style={{
                          padding: "0.8rem 0.95rem",
                          borderRadius: "10px",
                          background: "#faf7ff",
                          border: "1px solid var(--admin-border)",
                          fontSize: "0.88rem",
                          whiteSpace: "pre-wrap",
                        }}
                      >
                        {ticketDetail.ticket.description}
                      </div>
                    )}

                    <div style={{ display: "grid", gap: "0.6rem" }}>
                      <strong style={{ fontSize: "0.86rem" }}>Conversation</strong>
                      {ticketDetail.messages.length === 0 ? (
                        <p
                          style={{
                            margin: 0,
                            fontSize: "0.84rem",
                            color: "var(--admin-ink-soft)",
                          }}
                        >
                          No replies yet. Add a message below to update the support team.
                        </p>
                      ) : (
                        ticketDetail.messages.map((msg) => (
                          <div
                            key={msg.id}
                            style={{
                              padding: "0.75rem 0.9rem",
                              borderRadius: "10px",
                              background: msg.authorType === "client" ? "#f3ecff" : "#ffffff",
                              border: "1px solid var(--admin-border)",
                              display: "grid",
                              gap: "0.25rem",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                gap: "0.5rem",
                                fontSize: "0.78rem",
                                color: "var(--admin-ink-soft)",
                              }}
                            >
                              <strong style={{ color: "var(--admin-ink)" }}>
                                {msg.authorName ||
                                  (msg.authorType === "client" ? "You" : "Unity Support")}
                              </strong>
                              <span>{new Date(msg.createdAt).toLocaleString()}</span>
                            </div>
                            <p style={{ margin: 0, fontSize: "0.86rem", whiteSpace: "pre-wrap" }}>
                              {msg.body}
                            </p>
                          </div>
                        ))
                      )}
                    </div>

                    {ticketDetail.ticket.status === "Closed" ? (
                      <div
                        style={{
                          padding: "0.7rem 0.9rem",
                          borderRadius: "8px",
                          background: "#fef2f2",
                          border: "1px solid #fecaca",
                          color: "#991b1b",
                          fontSize: "0.84rem",
                        }}
                      >
                        This ticket is closed and cannot receive further replies. Open a new ticket
                        if you need additional assistance.
                      </div>
                    ) : (
                      <form onSubmit={handleSendReply} style={{ display: "grid", gap: "0.65rem" }}>
                        <label>
                          Add Reply
                          <textarea
                            required
                            value={replyBody}
                            onChange={(e) => setReplyBody(e.target.value)}
                            placeholder="Write your reply..."
                          />
                        </label>
                        <div style={{ display: "flex", justifyContent: "flex-end" }}>
                          <button
                            type="submit"
                            className="portal-btn-primary"
                            disabled={sendingReply}
                          >
                            <Send size={14} /> {sendingReply ? "Sending..." : "Send Reply"}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--admin-ink-soft)" }}>
                    Ticket not found.
                  </p>
                )}
              </section>
            )}

            <section className="portal-card">
              <h2>Your Support Tickets</h2>
              {!summary || summary.tickets.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--admin-ink-soft)" }}>
                  No support tickets found for {session.activeClient.companyName}.
                </p>
              ) : (
                <div className="portal-table-wrap table-scroll">
                  <table className="portal-table">
                    <thead>
                      <tr>
                        <th>Reference</th>
                        <th>Subject</th>
                        <th>Status</th>
                        <th>Priority</th>
                        <th>Updated</th>
                        <th style={{ textAlign: "right" }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.tickets.map((t) => (
                        <tr key={t.id}>
                          <td>
                            <strong>{t.referenceCode}</strong>
                          </td>
                          <td>{t.subject}</td>
                          <td>
                            <span className={badgeClass(t.status)}>{t.status}</span>
                          </td>
                          <td>
                            <span className={badgeClass(t.priority)}>{t.priority}</span>
                          </td>
                          <td>{new Date(t.updatedAt).toLocaleDateString()}</td>
                          <td style={{ textAlign: "right" }}>
                            <button
                              type="button"
                              className="portal-btn-secondary"
                              onClick={() => void loadTicketDetail(t.id)}
                            >
                              View Thread
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

import {
  AlertTriangle,
  Clock,
  Headset,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { triageSupportTicketFn } from "@/lib/internal-ai";
import {
  addSupportMessageFn,
  assignSupportTicketFn,
  createSupportTicketFn,
  getSupportTicketDetailFn,
  getSupportWorkspaceFn,
  updateSupportTicketStatusFn,
} from "@/lib/support-admin";
import {
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminPage,
  AdminPageHeader,
  AdminSection,
  AdminStatusBadge,
} from "./admin-ui";

const TICKET_STATUSES = [
  "Open",
  "Assigned",
  "In Progress",
  "Waiting for Customer",
  "Resolved",
  "Closed",
] as const;
type TicketStatus = (typeof TICKET_STATUSES)[number];

const PRIORITIES = ["Low", "Medium", "High", "Urgent", "Critical"] as const;
const CATEGORIES = ["General", "Technical", "Billing", "Security", "Feature Request"] as const;

type SupportWorkspaceData = Awaited<ReturnType<typeof getSupportWorkspaceFn>>;
type SupportDetailData = Awaited<ReturnType<typeof getSupportTicketDetailFn>>["detail"];
type AiTriageResult = Awaited<ReturnType<typeof triageSupportTicketFn>>["triage"];

function getSlaBadgeInfo(
  slaDueAt: Date | string | null | undefined,
  status: string,
): { label: string; tone: "default" | "success" | "warning" | "danger" } {
  if (status === "Resolved" || status === "Closed") {
    return { label: status === "Closed" ? "Closed" : "Resolved", tone: "success" };
  }
  if (!slaDueAt) {
    return { label: "No SLA", tone: "default" };
  }
  const dueMs = new Date(slaDueAt).getTime();
  if (Number.isNaN(dueMs)) {
    return { label: "No SLA", tone: "default" };
  }
  const diffMs = dueMs - Date.now();
  const absMins = Math.max(1, Math.round(Math.abs(diffMs) / 60_000));
  const formatDuration = (mins: number) =>
    mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`;

  if (diffMs < 0) {
    return { label: `Breached (${formatDuration(absMins)})`, tone: "danger" };
  }
  if (diffMs < 2 * 3_600_000) {
    return { label: `${formatDuration(absMins)} left`, tone: "warning" };
  }
  return { label: `${formatDuration(absMins)} left`, tone: "success" };
}

function isForbiddenError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /forbidden/i.test(msg);
}

function isConflictError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /conflict|version/i.test(msg);
}

function ticketStatusTone(status: string): "default" | "success" | "warning" | "danger" {
  if (status === "Resolved" || status === "Closed") return "success";
  if (status === "Waiting for Customer") return "warning";
  if (status === "Open") return "danger";
  return "default";
}

function priorityTone(priority: string): "default" | "success" | "warning" | "danger" {
  if (priority === "Urgent" || priority === "Critical") return "danger";
  if (priority === "High") return "warning";
  return "default";
}

export function SupportWorkspace({
  initialTicketId,
  onTicketSelect,
}: {
  initialTicketId?: string | undefined;
  onTicketSelect?: ((ticketId: string | undefined) => void) | undefined;
}) {
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [clientFilter, setClientFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [workspace, setWorkspace] = useState<SupportWorkspaceData | null>(null);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialTicketId ?? null);
  const [detail, setDetail] = useState<SupportDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);

  // Create Ticket state
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    subject: "",
    clientId: "",
    projectId: "",
    category: "General",
    priority: "Medium" as (typeof PRIORITIES)[number],
    assignedUserId: "",
    description: "",
  });

  // Reply / Note & AI Triage state
  const [replyBody, setReplyBody] = useState("");
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [triaging, setTriaging] = useState(false);
  const [triageResult, setTriageResult] = useState<AiTriageResult | null>(null);

  useEffect(() => {
    setSelectedTicketId(initialTicketId ?? null);
  }, [initialTicketId]);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setForbidden(false);
    setLoadError(null);
    try {
      const data = await getSupportWorkspaceFn({
        data: {
          ...(statusFilter !== "All" ? { status: statusFilter } : {}),
          ...(clientFilter ? { clientId: clientFilter } : {}),
        },
      });
      setWorkspace(data);
    } catch (err) {
      if (isForbiddenError(err)) {
        setForbidden(true);
      } else {
        setLoadError(err instanceof Error ? err.message : "Failed to load support workspace.");
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, clientFilter]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const loadTicketDetail = useCallback(async (ticketId: string) => {
    setLoadingDetail(true);
    setConflictMessage(null);
    setTriageResult(null);
    try {
      const res = await getSupportTicketDetailFn({ data: { ticketId } });
      setDetail(res.detail);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load ticket details.");
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (selectedTicketId) {
      void loadTicketDetail(selectedTicketId);
    } else {
      setDetail(null);
    }
  }, [selectedTicketId, loadTicketDetail]);

  function selectTicket(ticketId: string | null) {
    setSelectedTicketId(ticketId);
    onTicketSelect?.(ticketId ?? undefined);
  }

  const clientNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of workspace?.lookups.clients ?? []) {
      map.set(c.id, c.companyName);
    }
    return map;
  }, [workspace?.lookups.clients]);

  const userNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of workspace?.lookups.adminUsers ?? []) {
      map.set(u.id, u.name || u.email);
    }
    return map;
  }, [workspace?.lookups.adminUsers]);

  const projectNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of workspace?.lookups.projects ?? []) {
      map.set(p.id, `${p.referenceCode} · ${p.name}`);
    }
    return map;
  }, [workspace?.lookups.projects]);

  const availableProjectsForCreate = useMemo(() => {
    const all = workspace?.lookups.projects ?? [];
    if (!createForm.clientId) return all;
    return all.filter((p) => !p.clientId || p.clientId === createForm.clientId);
  }, [workspace?.lookups.projects, createForm.clientId]);

  const filteredTickets = useMemo(() => {
    const list = workspace?.tickets ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((t) =>
      `${t.referenceCode} ${t.subject} ${t.category} ${t.status}`.toLowerCase().includes(q),
    );
  }, [workspace?.tickets, searchQuery]);

  async function handleCreateTicket(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await createSupportTicketFn({
        data: {
          subject: createForm.subject,
          clientId: createForm.clientId || null,
          projectId: createForm.projectId || null,
          category: createForm.category,
          priority: createForm.priority,
          ...(createForm.assignedUserId ? { assignedUserId: createForm.assignedUserId } : {}),
          description: createForm.description,
        },
      });
      toast.success(`Ticket ${res.ticket.referenceCode} created.`);
      setShowCreate(false);
      setCreateForm({
        subject: "",
        clientId: "",
        projectId: "",
        category: "General",
        priority: "Medium",
        assignedUserId: "",
        description: "",
      });
      await loadWorkspace();
      selectTicket(res.ticket.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create ticket.");
    }
  }

  async function handleStatusUpdate(nextStatus: TicketStatus) {
    if (!detail || detail.ticket.status === nextStatus) return;
    try {
      await updateSupportTicketStatusFn({
        data: {
          id: detail.ticket.id,
          expectedVersion: detail.ticket.version,
          nextStatus,
        },
      });
      toast.success(`Ticket status updated to ${nextStatus}.`);
      await Promise.all([loadWorkspace(), loadTicketDetail(detail.ticket.id)]);
    } catch (err) {
      if (isConflictError(err)) {
        setConflictMessage(
          err instanceof Error ? err.message : "Ticket version conflict — reload latest.",
        );
      }
      toast.error(err instanceof Error ? err.message : "Failed to update ticket status.");
    }
  }

  async function handleAssignStaff(assignedUserId: string) {
    if (!detail) return;
    try {
      await assignSupportTicketFn({
        data: {
          id: detail.ticket.id,
          expectedVersion: detail.ticket.version,
          assignedUserId: assignedUserId || null,
        },
      });
      toast.success(assignedUserId ? "Ticket assigned." : "Ticket unassigned.");
      await Promise.all([loadWorkspace(), loadTicketDetail(detail.ticket.id)]);
    } catch (err) {
      if (isConflictError(err)) {
        setConflictMessage(
          err instanceof Error ? err.message : "Ticket version conflict — reload latest.",
        );
      }
      toast.error(err instanceof Error ? err.message : "Failed to assign ticket.");
    }
  }

  async function handleAiTriage() {
    if (!detail) return;
    setTriaging(true);
    try {
      const res = await triageSupportTicketFn({ data: { ticketId: detail.ticket.id } });
      setTriageResult(res.triage);
      setIsInternalNote(false);
      setReplyBody(res.triage.draftReply);
      toast.success("AI triage & draft reply generated for review.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to run AI triage.");
    } finally {
      setTriaging(false);
    }
  }

  async function handleSendMessage(e: FormEvent) {
    e.preventDefault();
    if (!detail || !replyBody.trim()) return;
    setSendingReply(true);
    try {
      await addSupportMessageFn({
        data: {
          ticketId: detail.ticket.id,
          body: replyBody.trim(),
          isInternalNote,
        },
      });
      toast.success(isInternalNote ? "Internal note added." : "Reply sent.");
      setReplyBody("");
      setIsInternalNote(false);
      await Promise.all([loadWorkspace(), loadTicketDetail(detail.ticket.id)]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to post message.");
    } finally {
      setSendingReply(false);
    }
  }

  if (forbidden) {
    return (
      <AdminPage>
        <AdminPageHeader
          eyebrow="Customer Support"
          title="Support Desk"
          description="Ticket queue, SLA tracking, internal staff notes, and client portal replies."
        />
        <AdminCard>
          <AdminEmptyState
            title="Access Restricted"
            description="Your current role does not have permission to view Customer Support (requires support:read)."
          />
        </AdminCard>
      </AdminPage>
    );
  }

  const permissions = workspace?.permissions;

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="Customer Support"
        title="Support Desk"
        description="Live PostgreSQL ticket queue with optimistic concurrency, staff assignment, and client-visible vs internal note separation."
        actions={
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <AdminButton type="button" variant="secondary" onClick={() => void loadWorkspace()}>
              <RefreshCw size={15} /> Refresh
            </AdminButton>
            {permissions?.canWrite && (
              <AdminButton type="button" onClick={() => setShowCreate((v) => !v)}>
                <Plus size={15} /> New Ticket
              </AdminButton>
            )}
          </div>
        }
      />

      {loadError && (
        <AdminCard>
          <AdminEmptyState
            title="Unable to load support queue"
            description={loadError}
            action={
              <AdminButton type="button" onClick={() => void loadWorkspace()}>
                Retry
              </AdminButton>
            }
          />
        </AdminCard>
      )}

      {/* Metrics */}
      {workspace && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))",
            gap: "0.75rem",
          }}
        >
          <AdminCard>
            <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>Total Tickets</div>
            <strong style={{ fontSize: "1.35rem", color: "var(--admin-ink)" }}>
              {workspace.metrics.total}
            </strong>
          </AdminCard>
          <AdminCard>
            <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
              Open / Assigned
            </div>
            <strong style={{ fontSize: "1.35rem", color: "var(--admin-ink)" }}>
              {workspace.metrics.open} / {workspace.metrics.assigned}
            </strong>
          </AdminCard>
          <AdminCard>
            <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>In Progress</div>
            <strong style={{ fontSize: "1.35rem", color: "var(--admin-accent)" }}>
              {workspace.metrics.inProgress}
            </strong>
          </AdminCard>
          <AdminCard>
            <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
              Waiting on Client
            </div>
            <strong style={{ fontSize: "1.35rem", color: "#b45309" }}>
              {workspace.metrics.waitingForCustomer}
            </strong>
          </AdminCard>
          <AdminCard>
            <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
              High Priority Open
            </div>
            <strong
              style={{
                fontSize: "1.35rem",
                color: workspace.metrics.highPriorityOpen > 0 ? "#b91c1c" : "var(--admin-ink)",
              }}
            >
              {workspace.metrics.highPriorityOpen}
            </strong>
          </AdminCard>
          <AdminCard>
            <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>SLA Breached</div>
            <strong
              style={{
                fontSize: "1.35rem",
                color: workspace.metrics.slaBreached > 0 ? "#b91c1c" : "var(--admin-ink)",
              }}
            >
              {workspace.metrics.slaBreached}
            </strong>
          </AdminCard>
          <AdminCard>
            <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
              Resolved / Closed
            </div>
            <strong style={{ fontSize: "1.35rem", color: "#047857" }}>
              {workspace.metrics.resolved + workspace.metrics.closed}
            </strong>
          </AdminCard>
        </div>
      )}

      {/* Create Ticket Form */}
      {showCreate && permissions?.canWrite && workspace && (
        <AdminSection title="Create Support Ticket">
          <form onSubmit={handleCreateTicket} style={{ display: "grid", gap: "0.85rem" }}>
            <div className="admin-ui-grid-2">
              <label>
                Subject *
                <input
                  required
                  value={createForm.subject}
                  onChange={(e) => setCreateForm((f) => ({ ...f, subject: e.target.value }))}
                  placeholder="Replica lag spike during nightly batch"
                />
              </label>
              <label>
                Client Organization
                <select
                  value={createForm.clientId}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, clientId: e.target.value, projectId: "" }))
                  }
                >
                  <option value="">Internal / No Client</option>
                  {workspace.lookups.clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Project (Optional)
                <select
                  value={createForm.projectId}
                  onChange={(e) => setCreateForm((f) => ({ ...f, projectId: e.target.value }))}
                >
                  <option value="">None</option>
                  {availableProjectsForCreate.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.referenceCode} — {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Category
                <select
                  value={createForm.category}
                  onChange={(e) => setCreateForm((f) => ({ ...f, category: e.target.value }))}
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Priority
                <select
                  value={createForm.priority}
                  onChange={(e) =>
                    setCreateForm((f) => ({
                      ...f,
                      priority: e.target.value as (typeof PRIORITIES)[number],
                    }))
                  }
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
              {permissions.canManage && (
                <label>
                  Initial Assignee
                  <select
                    value={createForm.assignedUserId}
                    onChange={(e) =>
                      setCreateForm((f) => ({ ...f, assignedUserId: e.target.value }))
                    }
                  >
                    <option value="">Unassigned (Open)</option>
                    {workspace.lookups.adminUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <label>
              Description
              <textarea
                value={createForm.description}
                onChange={(e) => setCreateForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Describe symptoms, environment, and reproduction steps..."
              />
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              <AdminButton type="button" variant="ghost" onClick={() => setShowCreate(false)}>
                Cancel
              </AdminButton>
              <AdminButton type="submit">Create Ticket</AdminButton>
            </div>
          </form>
        </AdminSection>
      )}

      {/* Filter Bar */}
      <AdminCard>
        <div
          style={{
            display: "flex",
            gap: "0.75rem",
            flexWrap: "wrap",
            alignItems: "flex-end",
            marginBottom: "0.9rem",
          }}
        >
          <label style={{ flex: "1 1 200px" }}>
            Search Queue
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search reference code or subject…"
            />
          </label>
          <label style={{ minWidth: "165px" }}>
            Status
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="All">All Statuses</option>
              {TICKET_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </label>
          <label style={{ minWidth: "180px" }}>
            Client Filter
            <select value={clientFilter} onChange={(e) => setClientFilter(e.target.value)}>
              <option value="">All Clients</option>
              {(workspace?.lookups.clients ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>
          </label>
        </div>

        {loading && !workspace ? (
          <p style={{ color: "var(--admin-ink-soft)" }}>Loading support tickets…</p>
        ) : null}

        <div className={`contracts-split-grid${selectedTicketId ? " has-detail" : ""}`}>
          {/* Queue Table */}
          <div>
            {filteredTickets.length === 0 ? (
              <AdminEmptyState
                title="No support tickets found"
                description="Create a ticket or adjust your status/client filters."
              />
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Ref</th>
                      <th>Subject</th>
                      <th>Client</th>
                      <th>Priority</th>
                      <th>SLA</th>
                      <th>Status</th>
                      <th>Assignee</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTickets.map((t) => {
                      const isSelected = t.id === selectedTicketId;
                      const slaInfo = getSlaBadgeInfo(t.slaDueAt, t.status);
                      return (
                        <tr
                          key={t.id}
                          style={{
                            background: isSelected ? "#f5f0ff" : undefined,
                            cursor: "pointer",
                          }}
                          onClick={() => selectTicket(t.id)}
                        >
                          <td>
                            <strong>{t.referenceCode}</strong>
                          </td>
                          <td>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                selectTicket(t.id);
                              }}
                              style={{
                                border: "none",
                                background: "transparent",
                                padding: 0,
                                textAlign: "left",
                                cursor: "pointer",
                                color: "var(--admin-ink)",
                                fontWeight: 600,
                              }}
                            >
                              {t.subject}
                            </button>
                            <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                              {t.category}
                            </div>
                          </td>
                          <td>
                            {t.clientId
                              ? (clientNameById.get(t.clientId) ?? t.clientId)
                              : "Internal"}
                          </td>
                          <td>
                            <AdminStatusBadge tone={priorityTone(t.priority)}>
                              {t.priority}
                            </AdminStatusBadge>
                          </td>
                          <td>
                            <AdminStatusBadge tone={slaInfo.tone}>
                              <Clock size={11} /> {slaInfo.label}
                            </AdminStatusBadge>
                          </td>
                          <td>
                            <AdminStatusBadge tone={ticketStatusTone(t.status)}>
                              {t.status}
                            </AdminStatusBadge>
                          </td>
                          <td>
                            {t.assignedUserId
                              ? (userNameById.get(t.assignedUserId) ?? t.assignedUserId)
                              : "Unassigned"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Detail Thread Panel */}
          {selectedTicketId && (
            <div
              style={{
                border: "1px solid var(--admin-border)",
                borderRadius: "12px",
                padding: "1rem",
                background: "#ffffff",
                display: "grid",
                gap: "0.9rem",
                minWidth: 0,
              }}
            >
              {loadingDetail && !detail ? (
                <p style={{ color: "var(--admin-ink-soft)", margin: 0 }}>Loading ticket thread…</p>
              ) : null}

              {conflictMessage && (
                <div
                  role="alert"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "0.6rem",
                    flexWrap: "wrap",
                    padding: "0.7rem",
                    borderRadius: "8px",
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    color: "#991b1b",
                    fontSize: "0.82rem",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
                    <AlertTriangle size={15} /> {conflictMessage}
                  </span>
                  <AdminButton
                    type="button"
                    variant="secondary"
                    onClick={() => void loadTicketDetail(selectedTicketId)}
                    style={{ minHeight: "32px", padding: "0 0.6rem", fontSize: "0.76rem" }}
                  >
                    Reload Ticket
                  </AdminButton>
                </div>
              )}

              {detail && (
                <>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: "0.5rem",
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: "0.76rem",
                          color: "var(--admin-accent)",
                          fontWeight: 700,
                        }}
                      >
                        {detail.ticket.referenceCode} · v{detail.ticket.version} ·{" "}
                        {detail.ticket.category}
                      </div>
                      <h2
                        style={{
                          margin: "0.2rem 0 0",
                          fontSize: "1.15rem",
                          color: "var(--admin-ink)",
                        }}
                      >
                        {detail.ticket.subject}
                      </h2>
                      <div
                        style={{
                          fontSize: "0.8rem",
                          color: "var(--admin-ink-soft)",
                          marginTop: "0.25rem",
                          display: "flex",
                          alignItems: "center",
                          gap: "0.45rem",
                          flexWrap: "wrap",
                        }}
                      >
                        <span>
                          Client:{" "}
                          {detail.ticket.clientId
                            ? (clientNameById.get(detail.ticket.clientId) ?? detail.ticket.clientId)
                            : "Internal"}
                          {detail.ticket.projectId
                            ? ` · Project: ${projectNameById.get(detail.ticket.projectId) ?? detail.ticket.projectId}`
                            : ""}
                        </span>
                        {(() => {
                          const sla = getSlaBadgeInfo(detail.ticket.slaDueAt, detail.ticket.status);
                          return (
                            <AdminStatusBadge tone={sla.tone}>
                              <Clock size={11} /> SLA: {sla.label}
                            </AdminStatusBadge>
                          );
                        })()}
                        {detail.ticket.slaDueAt && (
                          <span style={{ fontSize: "0.74rem" }}>
                            (Due {new Date(detail.ticket.slaDueAt).toLocaleString()})
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                      {permissions?.canWrite && (
                        <AdminButton
                          type="button"
                          variant="secondary"
                          disabled={triaging}
                          onClick={() => void handleAiTriage()}
                          style={{ minHeight: "32px", padding: "0 0.65rem", fontSize: "0.78rem" }}
                        >
                          <Sparkles size={13} />{" "}
                          {triaging ? "Triaging…" : "AI Triage & Draft Reply"}
                        </AdminButton>
                      )}
                      <AdminButton
                        type="button"
                        variant="ghost"
                        onClick={() => selectTicket(null)}
                        style={{ minHeight: "32px", padding: "0 0.6rem" }}
                      >
                        Close
                      </AdminButton>
                    </div>
                  </div>

                  {triageResult && (
                    <div
                      style={{
                        padding: "0.8rem",
                        borderRadius: "10px",
                        background: "#f5f0ff",
                        border: "1px solid var(--admin-border-strong)",
                        display: "grid",
                        gap: "0.45rem",
                        fontSize: "0.83rem",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: "0.4rem",
                        }}
                      >
                        <strong style={{ color: "var(--admin-ink)" }}>
                          AI Triage Recommendation ({triageResult.mode.toUpperCase()})
                        </strong>
                        <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
                          <AdminStatusBadge tone={priorityTone(triageResult.suggestedPriority)}>
                            Priority: {triageResult.suggestedPriority}
                          </AdminStatusBadge>
                          <AdminStatusBadge tone="default">
                            Category: {triageResult.suggestedCategory}
                          </AdminStatusBadge>
                          <AdminStatusBadge
                            tone={
                              /high|breach/i.test(triageResult.slaRisk)
                                ? "danger"
                                : /medium/i.test(triageResult.slaRisk)
                                  ? "warning"
                                  : "success"
                            }
                          >
                            SLA Risk: {triageResult.slaRisk}
                          </AdminStatusBadge>
                        </div>
                      </div>
                      <p style={{ margin: 0, color: "var(--admin-ink)" }}>{triageResult.summary}</p>
                      {triageResult.sources.length > 0 && (
                        <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
                          Grounded sources: {triageResult.sources.map((s) => s.title).join(" · ")}
                        </div>
                      )}
                    </div>
                  )}

                  {detail.ticket.description && (
                    <div
                      style={{
                        padding: "0.75rem",
                        borderRadius: "8px",
                        background: "#faf7ff",
                        border: "1px solid var(--admin-border)",
                        fontSize: "0.86rem",
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {detail.ticket.description}
                    </div>
                  )}

                  {/* Controls: Status & Assignment */}
                  <div className="admin-ui-grid-2">
                    <label>
                      Ticket Status
                      {permissions?.canWrite ? (
                        <select
                          aria-label="Update ticket status"
                          value={detail.ticket.status}
                          onChange={(e) => void handleStatusUpdate(e.target.value as TicketStatus)}
                        >
                          {TICKET_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div style={{ paddingTop: "0.35rem" }}>
                          <AdminStatusBadge tone={ticketStatusTone(detail.ticket.status)}>
                            {detail.ticket.status}
                          </AdminStatusBadge>
                        </div>
                      )}
                    </label>
                    <label>
                      Assigned Staff
                      {permissions?.canManage ? (
                        <select
                          aria-label="Assign ticket to staff"
                          value={detail.ticket.assignedUserId ?? ""}
                          onChange={(e) => void handleAssignStaff(e.target.value)}
                        >
                          <option value="">Unassigned</option>
                          {(workspace?.lookups.adminUsers ?? []).map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name} ({u.role})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div style={{ paddingTop: "0.45rem", fontSize: "0.86rem" }}>
                          {detail.ticket.assignedUserId
                            ? (userNameById.get(detail.ticket.assignedUserId) ??
                              detail.ticket.assignedUserId)
                            : "Unassigned"}
                        </div>
                      )}
                    </label>
                  </div>

                  {/* Conversation Thread */}
                  <div style={{ display: "grid", gap: "0.6rem" }}>
                    <strong
                      style={{
                        fontSize: "0.86rem",
                        color: "var(--admin-ink)",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.4rem",
                      }}
                    >
                      <MessageSquare size={15} /> Conversation ({detail.messages.length})
                    </strong>
                    {detail.messages.length === 0 ? (
                      <p style={{ margin: 0, fontSize: "0.83rem", color: "var(--admin-ink-soft)" }}>
                        No replies or internal notes yet.
                      </p>
                    ) : (
                      <div style={{ display: "grid", gap: "0.55rem" }}>
                        {detail.messages.map((msg) => {
                          const internal = msg.isInternalNote;
                          const isClient = msg.authorType === "client";
                          return (
                            <div
                              key={msg.id}
                              style={{
                                padding: "0.75rem",
                                borderRadius: "10px",
                                border: internal
                                  ? "1px solid #fcd34d"
                                  : isClient
                                    ? "1px solid #c4b5fd"
                                    : "1px solid var(--admin-border)",
                                background: internal ? "#fffbeb" : isClient ? "#f5f0ff" : "#fafafa",
                                display: "grid",
                                gap: "0.35rem",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  flexWrap: "wrap",
                                  gap: "0.4rem",
                                  fontSize: "0.76rem",
                                }}
                              >
                                <span style={{ fontWeight: 700, color: "var(--admin-ink)" }}>
                                  {msg.authorName || (isClient ? "Client User" : "Staff")}
                                </span>
                                <div
                                  style={{ display: "flex", gap: "0.35rem", alignItems: "center" }}
                                >
                                  {internal ? (
                                    <AdminStatusBadge tone="warning">
                                      <Lock size={11} /> Internal Note (Staff Only)
                                    </AdminStatusBadge>
                                  ) : (
                                    <AdminStatusBadge tone={isClient ? "default" : "success"}>
                                      {isClient ? "Client Message" : "Client-Visible Reply"}
                                    </AdminStatusBadge>
                                  )}
                                  <span style={{ color: "var(--admin-ink-soft)" }}>
                                    {new Date(msg.createdAt).toLocaleString()}
                                  </span>
                                </div>
                              </div>
                              <div style={{ fontSize: "0.86rem", whiteSpace: "pre-wrap" }}>
                                {msg.body}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Reply / Internal Note Composer */}
                  {permissions?.canWrite && (
                    <form
                      onSubmit={handleSendMessage}
                      style={{
                        display: "grid",
                        gap: "0.65rem",
                        paddingTop: "0.65rem",
                        borderTop: "1px solid var(--admin-border)",
                      }}
                    >
                      <label>
                        {isInternalNote
                          ? "Internal Staff Note (Hidden from Client Portal)"
                          : "Reply to Client"}
                        <textarea
                          required
                          value={replyBody}
                          onChange={(e) => setReplyBody(e.target.value)}
                          placeholder={
                            isInternalNote
                              ? "Add an internal diagnostic note for staff..."
                              : "Write a response visible to the client in the portal..."
                          }
                        />
                      </label>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: "0.5rem",
                        }}
                      >
                        <label>
                          <input
                            type="checkbox"
                            checked={isInternalNote}
                            onChange={(e) => setIsInternalNote(e.target.checked)}
                          />
                          Internal Note (hidden from client)
                        </label>
                        <AdminButton type="submit" disabled={sendingReply || !replyBody.trim()}>
                          <Send size={14} />{" "}
                          {sendingReply
                            ? "Posting…"
                            : isInternalNote
                              ? "Post Internal Note"
                              : "Send Reply"}
                        </AdminButton>
                      </div>
                    </form>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </AdminCard>

      {!loading && !workspace && !forbidden && !loadError && (
        <AdminCard>
          <AdminEmptyState
            title="Support Desk"
            description="No support queue data loaded."
            action={
              <AdminButton type="button" onClick={() => void loadWorkspace()}>
                <Headset size={15} /> Reload
              </AdminButton>
            }
          />
        </AdminCard>
      )}
    </AdminPage>
  );
}

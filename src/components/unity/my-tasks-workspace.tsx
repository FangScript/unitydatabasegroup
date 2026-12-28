import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  ExternalLink,
  ListChecks,
  RefreshCw,
  Search,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { getMyTasksFn, quickToggleCrmTaskFn } from "@/lib/enterprise-workspace";
import { updateTaskStatusFn } from "@/lib/projects-admin";
import {
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminPage,
  AdminPageHeader,
  AdminSection,
  AdminStatusBadge,
} from "./admin-ui";

const TASK_STATUSES = ["To Do", "In Progress", "Review", "Blocked", "Done"] as const;
type TaskStatus = (typeof TASK_STATUSES)[number];

type MyTasksData = Awaited<ReturnType<typeof getMyTasksFn>>;

function isForbiddenError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /forbidden/i.test(msg);
}

function statusTone(status: string): "default" | "success" | "warning" | "danger" {
  if (status === "Done" || status === "Completed") return "success";
  if (status === "Blocked") return "danger";
  if (status === "Review" || status === "In Progress") return "warning";
  return "default";
}

export function MyTasksWorkspace() {
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [data, setData] = useState<MyTasksData | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setForbidden(false);
    setLoadError(null);
    try {
      const res = await getMyTasksFn({ data: { scope } });
      setData(res);
    } catch (err) {
      if (isForbiddenError(err)) {
        setForbidden(true);
      } else {
        setLoadError(err instanceof Error ? err.message : "Failed to load tasks.");
      }
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const isProjectTaskOverdue = useCallback(
    (t: MyTasksData["projectTasks"][number]) =>
      t.status !== "Done" && /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate) && t.dueDate < todayIso,
    [todayIso],
  );

  const counts = useMemo(() => {
    const projectTasks = data?.projectTasks ?? [];
    const crmTasks = data?.crmTasks ?? [];
    const openProject = projectTasks.filter((t) => t.status !== "Done").length;
    const overdueProject = projectTasks.filter((t) => isProjectTaskOverdue(t)).length;
    const doneProject = projectTasks.filter((t) => t.status === "Done").length;
    const openCrm = crmTasks.filter((t) => !t.completedAt).length;
    const overdueCrm = crmTasks.filter((t) => t.isOverdue).length;
    return { openProject, overdueProject, doneProject, openCrm, overdueCrm };
  }, [data, isProjectTaskOverdue]);

  const filteredProjectTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.projectTasks ?? []).filter((t) => {
      if (q) {
        const hay =
          `${t.title} ${t.description} ${t.projectName} ${t.projectReferenceCode} ${t.assignedUserName ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter === "All") return true;
      if (statusFilter === "Open") return t.status !== "Done";
      if (statusFilter === "Overdue") return isProjectTaskOverdue(t);
      return t.status === statusFilter;
    });
  }, [data?.projectTasks, searchQuery, statusFilter, isProjectTaskOverdue]);

  const filteredCrmTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.crmTasks ?? []).filter((c) => {
      if (q) {
        const hay =
          `${c.title} ${c.description} ${c.taskType} ${c.assignedUserName ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter === "All") return true;
      if (statusFilter === "Open") return !c.completedAt;
      if (statusFilter === "Overdue") return c.isOverdue;
      if (statusFilter === "Done") return Boolean(c.completedAt);
      // When filtering by specific project Kanban column ("To Do" | "In Progress" | "Review" | "Blocked"),
      // keep open CRM tasks visible only if they aren't completed
      return !c.completedAt;
    });
  }, [data?.crmTasks, searchQuery, statusFilter]);

  async function handleProjectTaskStatus(
    task: MyTasksData["projectTasks"][number],
    nextStatus: TaskStatus,
  ) {
    if (task.status === nextStatus) return;
    try {
      await updateTaskStatusFn({
        data: { id: task.id, expectedVersion: task.version, nextStatus },
      });
      toast.success(`Updated "${task.title}" to ${nextStatus}.`);
      await loadTasks();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update project task.");
    }
  }

  async function handleToggleCrmTask(taskId: string, completed: boolean) {
    try {
      await quickToggleCrmTaskFn({ data: { taskId, completed } });
      toast.success(completed ? "CRM task marked completed." : "CRM task reopened.");
      await loadTasks();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update CRM task.");
    }
  }

  if (forbidden) {
    return (
      <AdminPage>
        <AdminPageHeader
          eyebrow="Workspace"
          title="My Tasks"
          description="Unified delivery and CRM follow-up action queue."
        />
        <AdminCard>
          <AdminEmptyState
            title="Access Restricted"
            description="Your role does not have permission to view this task workspace."
          />
        </AdminCard>
      </AdminPage>
    );
  }

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="Workspace"
        title="My Tasks"
        description="Live PostgreSQL queue combining project delivery tasks and CRM follow-up actions."
        actions={
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <AdminButton
              type="button"
              variant={scope === "mine" ? "primary" : "secondary"}
              onClick={() => setScope("mine")}
            >
              Assigned to Me
            </AdminButton>
            {(data?.permissions.canReadAllProjects || data?.permissions.canReadAllCrm) && (
              <AdminButton
                type="button"
                variant={scope === "all" ? "primary" : "secondary"}
                onClick={() => setScope("all")}
              >
                All Accessible
              </AdminButton>
            )}
            <AdminButton type="button" variant="secondary" onClick={() => void loadTasks()}>
              <RefreshCw size={15} /> Refresh
            </AdminButton>
          </div>
        }
      />

      {loadError && (
        <AdminCard>
          <AdminEmptyState
            title="Unable to load tasks"
            description={loadError}
            action={
              <AdminButton type="button" onClick={() => void loadTasks()}>
                Retry
              </AdminButton>
            }
          />
        </AdminCard>
      )}

      {data && (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))",
              gap: "0.75rem",
            }}
          >
            <AdminCard>
              <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
                Open Project Tasks
              </div>
              <strong style={{ fontSize: "1.45rem", color: "var(--admin-ink)" }}>
                {counts.openProject}
              </strong>
            </AdminCard>
            <AdminCard>
              <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
                Overdue Project Tasks
              </div>
              <strong
                style={{
                  fontSize: "1.45rem",
                  color: counts.overdueProject > 0 ? "#b91c1c" : "var(--admin-ink)",
                }}
              >
                {counts.overdueProject}
              </strong>
            </AdminCard>
            <AdminCard>
              <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
                Completed Project Tasks
              </div>
              <strong style={{ fontSize: "1.45rem", color: "#047857" }}>
                {counts.doneProject}
              </strong>
            </AdminCard>
            <AdminCard>
              <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
                Open CRM Tasks
              </div>
              <strong style={{ fontSize: "1.45rem", color: "var(--admin-accent)" }}>
                {counts.openCrm}
              </strong>
            </AdminCard>
            <AdminCard>
              <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
                Overdue CRM Tasks
              </div>
              <strong
                style={{
                  fontSize: "1.45rem",
                  color: counts.overdueCrm > 0 ? "#b91c1c" : "var(--admin-ink)",
                }}
              >
                {counts.overdueCrm}
              </strong>
            </AdminCard>
          </div>

          <AdminCard>
            <div
              style={{
                display: "flex",
                gap: "0.75rem",
                flexWrap: "wrap",
                alignItems: "flex-end",
              }}
            >
              <label style={{ flex: "1 1 240px", minWidth: "180px" }}>
                Search Tasks
                <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                  <Search
                    size={15}
                    style={{
                      position: "absolute",
                      left: "0.65rem",
                      color: "var(--admin-ink-soft)",
                      pointerEvents: "none",
                    }}
                  />
                  <input
                    type="search"
                    placeholder="Filter by title, project, or assignee…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{ paddingLeft: "2.1rem" }}
                  />
                </div>
              </label>
              <label style={{ minWidth: "180px" }}>
                Status Filter
                <select
                  aria-label="Filter tasks by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="All">All Statuses</option>
                  <option value="Open">Open (Not Done)</option>
                  <option value="Overdue">Overdue Only</option>
                  {TASK_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>
              {(searchQuery.trim() !== "" || statusFilter !== "All") && (
                <AdminButton
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("All");
                  }}
                >
                  Clear Filters
                </AdminButton>
              )}
            </div>
          </AdminCard>

          {!data.permissions.canWriteProjectTasks && !data.permissions.canWriteCrmTasks && (
            <div
              style={{
                padding: "0.75rem 1rem",
                borderRadius: "10px",
                background: "#f5f0ff",
                border: "1px solid var(--admin-border)",
                color: "var(--admin-ink)",
                fontSize: "0.84rem",
              }}
            >
              Read-only view: your current role can inspect assigned tasks but cannot modify task
              statuses.
            </div>
          )}

          {/* Project Tasks */}
          <AdminSection
            title={`Project Tasks (${filteredProjectTasks.length}${
              filteredProjectTasks.length !== data.projectTasks.length
                ? ` of ${data.projectTasks.length}`
                : ""
            })`}
          >
            {filteredProjectTasks.length === 0 ? (
              <AdminEmptyState
                title={
                  data.projectTasks.length === 0
                    ? "No project tasks in this scope"
                    : "No project tasks match the current filter"
                }
                description={
                  data.projectTasks.length === 0
                    ? scope === "mine"
                      ? "You have no assigned project tasks. Switch to All Accessible or assign tasks in Project Management."
                      : "No project tasks are currently available for your role."
                    : "Try clearing the search query or changing the status filter."
                }
              />
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Project</th>
                      <th>Assignee</th>
                      <th>Priority</th>
                      <th>Due Date</th>
                      <th>Status</th>
                      <th>Quick Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProjectTasks.map((t) => {
                      const overdue = isProjectTaskOverdue(t);
                      return (
                        <tr
                          key={t.id}
                          style={overdue ? { background: "rgba(254, 242, 242, 0.55)" } : undefined}
                        >
                          <td>
                            <strong style={{ color: "var(--admin-ink)" }}>{t.title}</strong>
                            {t.description && (
                              <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                                {t.description}
                              </div>
                            )}
                          </td>
                          <td>
                            <a
                              href={`/admin/projects?tab=tasks&projectId=${encodeURIComponent(t.projectId)}`}
                              style={{ color: "var(--admin-accent)", fontWeight: 600 }}
                            >
                              {t.projectReferenceCode}
                            </a>{" "}
                            · {t.projectName}
                          </td>
                          <td>{t.assignedUserName ?? "Unassigned"}</td>
                          <td>
                            <AdminStatusBadge
                              tone={
                                t.priority === "Urgent" || t.priority === "High"
                                  ? "warning"
                                  : "default"
                              }
                            >
                              {t.priority}
                            </AdminStatusBadge>
                          </td>
                          <td>
                            {t.dueDate || "—"}
                            {overdue && (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "0.2rem",
                                  marginLeft: "0.4rem",
                                  color: "#b91c1c",
                                  fontWeight: 600,
                                  fontSize: "0.74rem",
                                }}
                              >
                                <AlertTriangle size={12} /> Overdue
                              </span>
                            )}
                          </td>
                          <td>
                            {data.permissions.canWriteProjectTasks ? (
                              <select
                                aria-label={`Status for ${t.title}`}
                                value={t.status}
                                onChange={(e) =>
                                  void handleProjectTaskStatus(t, e.target.value as TaskStatus)
                                }
                                style={{ minHeight: "34px", fontSize: "0.8rem" }}
                              >
                                {TASK_STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <AdminStatusBadge tone={statusTone(t.status)}>
                                {t.status}
                              </AdminStatusBadge>
                            )}
                          </td>
                          <td>
                            {data.permissions.canWriteProjectTasks ? (
                              t.status !== "Done" ? (
                                <AdminButton
                                  type="button"
                                  variant="secondary"
                                  onClick={() => void handleProjectTaskStatus(t, "Done")}
                                  style={{
                                    minHeight: "32px",
                                    padding: "0 0.65rem",
                                    fontSize: "0.78rem",
                                  }}
                                >
                                  <CheckCircle2 size={13} /> Mark Done
                                </AdminButton>
                              ) : (
                                <AdminButton
                                  type="button"
                                  variant="ghost"
                                  onClick={() => void handleProjectTaskStatus(t, "In Progress")}
                                  style={{
                                    minHeight: "32px",
                                    padding: "0 0.65rem",
                                    fontSize: "0.78rem",
                                  }}
                                >
                                  Reopen
                                </AdminButton>
                              )
                            ) : (
                              <span style={{ fontSize: "0.78rem", color: "var(--admin-ink-soft)" }}>
                                Read-only
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </AdminSection>

          {/* CRM Follow-Up Tasks */}
          <AdminSection
            title={`CRM Follow-Up Tasks (${filteredCrmTasks.length}${
              filteredCrmTasks.length !== data.crmTasks.length ? ` of ${data.crmTasks.length}` : ""
            })`}
          >
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "0.65rem" }}>
              <a
                href="/admin/leads?tab=tasks"
                className="btn-secondary"
                style={{ minHeight: "32px", padding: "0 0.7rem", fontSize: "0.78rem" }}
              >
                Open CRM Tasks <ExternalLink size={12} />
              </a>
            </div>
            {filteredCrmTasks.length === 0 ? (
              <AdminEmptyState
                title={
                  data.crmTasks.length === 0
                    ? "No CRM follow-up tasks in this scope"
                    : "No CRM tasks match the current filter"
                }
                description={
                  data.crmTasks.length === 0
                    ? scope === "mine"
                      ? "You have no assigned CRM follow-ups."
                      : "No CRM tasks are currently accessible."
                    : "Try clearing the search query or changing the status filter."
                }
              />
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Type</th>
                      <th>Assignee</th>
                      <th>Priority</th>
                      <th>Due</th>
                      <th>State</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCrmTasks.map((c) => {
                      const isDone = Boolean(c.completedAt);
                      return (
                        <tr key={c.id}>
                          <td>
                            <a
                              href="/admin/leads?tab=tasks"
                              style={{
                                color: "var(--admin-ink)",
                                fontWeight: 700,
                                textDecoration: isDone ? "line-through" : "none",
                              }}
                            >
                              {c.title}
                            </a>
                            {c.description && (
                              <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                                {c.description}
                              </div>
                            )}
                          </td>
                          <td>{c.taskType}</td>
                          <td>{c.assignedUserName ?? "Unassigned"}</td>
                          <td>
                            <AdminStatusBadge
                              tone={
                                c.priority === "Urgent" || c.priority === "High"
                                  ? "warning"
                                  : "default"
                              }
                            >
                              {c.priority}
                            </AdminStatusBadge>
                          </td>
                          <td>
                            {c.dueAt ? c.dueAt.slice(0, 10) : "—"}
                            {c.isOverdue && (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "0.2rem",
                                  marginLeft: "0.4rem",
                                  color: "#b91c1c",
                                  fontWeight: 600,
                                  fontSize: "0.74rem",
                                }}
                              >
                                <AlertTriangle size={12} /> Overdue
                              </span>
                            )}
                          </td>
                          <td>
                            <AdminStatusBadge tone={isDone ? "success" : "warning"}>
                              {isDone ? "Completed" : "Open"}
                            </AdminStatusBadge>
                          </td>
                          <td>
                            <div
                              style={{
                                display: "flex",
                                gap: "0.4rem",
                                alignItems: "center",
                                flexWrap: "wrap",
                              }}
                            >
                              {data.permissions.canWriteCrmTasks ? (
                                <AdminButton
                                  type="button"
                                  variant={isDone ? "ghost" : "secondary"}
                                  onClick={() => void handleToggleCrmTask(c.id, !isDone)}
                                  style={{
                                    minHeight: "32px",
                                    padding: "0 0.65rem",
                                    fontSize: "0.78rem",
                                  }}
                                >
                                  {isDone ? (
                                    <>
                                      <Circle size={13} /> Reopen
                                    </>
                                  ) : (
                                    <>
                                      <ListChecks size={13} /> Complete
                                    </>
                                  )}
                                </AdminButton>
                              ) : (
                                <span
                                  style={{ fontSize: "0.78rem", color: "var(--admin-ink-soft)" }}
                                >
                                  Read-only
                                </span>
                              )}
                              <a
                                href="/admin/leads?tab=tasks"
                                className="btn-ghost"
                                style={{
                                  minHeight: "32px",
                                  padding: "0 0.5rem",
                                  fontSize: "0.76rem",
                                }}
                                title="View in CRM Tasks"
                              >
                                CRM <ExternalLink size={12} />
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </AdminSection>
        </>
      )}

      {loading && !data && (
        <AdminCard>
          <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>Loading tasks…</p>
        </AdminCard>
      )}
    </AdminPage>
  );
}

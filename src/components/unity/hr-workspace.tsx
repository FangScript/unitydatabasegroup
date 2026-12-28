import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  FileText,
  FolderOpen,
  Plus,
  RefreshCw,
  ShieldAlert,
  Users,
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
  ALLOWED_EMPLOYEE_DOC_MIME_TYPES,
  createLeaveRequestFn,
  getHrWorkspaceFn,
  listEmployeeDocumentsFn,
  recordAttendanceFn,
  reviewLeaveRequestFn,
  updateEmployeeProfileFn,
} from "@/lib/hr-admin";

export type HrTab = "employees" | "attendance" | "leave";

type HrWorkspaceData = Awaited<ReturnType<typeof getHrWorkspaceFn>>;
type EmployeeDocumentRow = Awaited<ReturnType<typeof listEmployeeDocumentsFn>>["documents"][number];

const ATTENDANCE_STATUSES = ["Present", "Remote", "Half Day", "Absent", "On Leave"] as const;
const PERSONNEL_STATUSES = ["Onboarding", "Active", "On Leave", "Terminated"] as const;
const LEAVE_CATEGORIES = ["Annual", "Sick", "Parental", "Unpaid", "Other"] as const;
const DOC_CATEGORIES = ["General", "Contract", "ID & Tax", "Certification", "Review"] as const;

function tasksToList(raw: string[] | Record<string, string> | undefined): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  return Object.entries(raw).map(([k, v]) => (v ? `${k}: ${v}` : k));
}

function isForbiddenError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /forbidden|unauthorized/i.test(msg);
}

function statusTone(status: string): "default" | "success" | "warning" | "danger" {
  if (status === "Active" || status === "Approved" || status === "Present" || status === "Remote")
    return "success";
  if (status === "Onboarding" || status === "Pending" || status === "Half Day") return "warning";
  if (status === "Rejected" || status === "Absent" || status === "Terminated") return "danger";
  return "default";
}

export function HrWorkspace({
  activeTab = "employees",
  onTabChange,
}: {
  activeTab?: HrTab;
  onTabChange?: (nextTab: HrTab) => void;
}) {
  const [tab, setTab] = useState<HrTab>(activeTab);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<HrWorkspaceData | null>(null);

  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [employeeDocs, setEmployeeDocs] = useState<EmployeeDocumentRow[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docForm, setDocForm] = useState({
    title: "",
    category: "General",
  });
  const [docFile, setDocFile] = useState<File | null>(null);
  const [submittingDoc, setSubmittingDoc] = useState(false);

  const [profileForm, setProfileForm] = useState({
    status: "Onboarding" as (typeof PERSONNEL_STATUSES)[number],
    manager: "",
    tasks: [] as string[],
    newTask: "",
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [attendanceFilterId, setAttendanceFilterId] = useState<string>("");
  const [attendanceForm, setAttendanceForm] = useState({
    personnelId: "",
    workDate: new Date().toISOString().slice(0, 10),
    status: "Present" as (typeof ATTENDANCE_STATUSES)[number],
    minutesWorked: "480",
    notes: "",
  });
  const [submittingAttendance, setSubmittingAttendance] = useState(false);

  const [leaveForm, setLeaveForm] = useState({
    personnelId: "",
    category: "Annual" as (typeof LEAVE_CATEGORIES)[number],
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    daysRequested: "1",
    reason: "",
  });
  const [submittingLeave, setSubmittingLeave] = useState(false);
  const [reviewingLeaveId, setReviewingLeaveId] = useState<string | null>(null);

  useEffect(() => {
    setTab(activeTab);
  }, [activeTab]);

  const switchTab = (nextTab: HrTab) => {
    setTab(nextTab);
    onTabChange?.(nextTab);
  };

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await getHrWorkspaceFn({});
      setWorkspace(res);
      setForbidden(false);
      if (res.employees.length > 0) {
        const firstId = res.employees[0]!.personnelId;
        setAttendanceForm((prev) => (prev.personnelId ? prev : { ...prev, personnelId: firstId }));
        setLeaveForm((prev) => (prev.personnelId ? prev : { ...prev, personnelId: firstId }));
      }
    } catch (err) {
      if (isForbiddenError(err)) {
        setForbidden(true);
      } else {
        const msg = err instanceof Error ? err.message : "Failed to load HR workspace.";
        setErrorMsg(msg);
        toast.error(msg);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const loadDocuments = useCallback(async (personnelId: string) => {
    setDocsLoading(true);
    try {
      const res = await listEmployeeDocumentsFn({ data: { personnelId } });
      setEmployeeDocs(res.documents);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load employee documents.");
      setEmployeeDocs([]);
    } finally {
      setDocsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedEmployeeId || forbidden) {
      setEmployeeDocs([]);
      return;
    }
    void loadDocuments(selectedEmployeeId);
  }, [selectedEmployeeId, forbidden, loadDocuments]);

  const employees = useMemo(() => workspace?.employees ?? [], [workspace?.employees]);
  const hasEmployees = employees.length > 0;
  const canManage = workspace?.permissions.canManage ?? false;

  const employeeNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const emp of employees) {
      map.set(emp.personnelId, emp.candidateName);
    }
    return map;
  }, [employees]);

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.personnelId === selectedEmployeeId) ?? null,
    [employees, selectedEmployeeId],
  );
  const selectedWorkload = workspace?.workloads.find(
    (workload) => workload.personnelId === selectedEmployeeId,
  );

  useEffect(() => {
    if (!selectedEmployee) return;
    setProfileForm({
      status: (PERSONNEL_STATUSES.includes(
        selectedEmployee.status as (typeof PERSONNEL_STATUSES)[number],
      )
        ? selectedEmployee.status
        : "Onboarding") as (typeof PERSONNEL_STATUSES)[number],
      manager: selectedEmployee.manager ?? "",
      tasks: tasksToList(selectedEmployee.tasks),
      newTask: "",
    });
  }, [selectedEmployee]);

  const visibleAttendance = useMemo(() => {
    const list = workspace?.attendanceRecords ?? [];
    if (!attendanceFilterId) return list;
    return list.filter((row) => row.personnelId === attendanceFilterId);
  }, [workspace?.attendanceRecords, attendanceFilterId]);

  async function handleRecordAttendance(e: React.FormEvent) {
    e.preventDefault();
    if (!hasEmployees || !canManage) return;
    setSubmittingAttendance(true);
    try {
      await recordAttendanceFn({
        data: {
          personnelId: attendanceForm.personnelId,
          workDate: attendanceForm.workDate,
          status: attendanceForm.status,
          minutesWorked: Math.max(
            0,
            Math.min(1440, Math.trunc(Number(attendanceForm.minutesWorked) || 0)),
          ),
          notes: attendanceForm.notes.trim(),
        },
      });
      toast.success("Attendance record saved.");
      setAttendanceForm((f) => ({ ...f, notes: "" }));
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to record attendance.");
    } finally {
      setSubmittingAttendance(false);
    }
  }

  async function handleCreateLeaveRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!hasEmployees || !canManage) return;
    setSubmittingLeave(true);
    try {
      await createLeaveRequestFn({
        data: {
          personnelId: leaveForm.personnelId,
          category: leaveForm.category,
          startDate: leaveForm.startDate,
          endDate: leaveForm.endDate,
          daysRequested: Math.max(1, Math.trunc(Number(leaveForm.daysRequested) || 1)),
          reason: leaveForm.reason.trim(),
        },
      });
      toast.success("Leave request created.");
      setLeaveForm((f) => ({ ...f, reason: "" }));
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create leave request.");
    } finally {
      setSubmittingLeave(false);
    }
  }

  async function handleReviewLeave(id: string, decision: "Approved" | "Rejected") {
    if (!canManage) return;
    setReviewingLeaveId(id);
    try {
      await reviewLeaveRequestFn({ data: { id, decision } });
      toast.success(`Leave request ${decision.toLowerCase()}.`);
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to review leave request.");
    } finally {
      setReviewingLeaveId(null);
    }
  }

  async function handleCreateDocument(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEmployeeId || !hasEmployees || !canManage || !docFile) return;
    const htmlForm = e.currentTarget as HTMLFormElement;
    setSubmittingDoc(true);
    try {
      const form = new FormData();
      form.set("personnelId", selectedEmployeeId);
      form.set("title", docForm.title.trim());
      form.set("category", docForm.category);
      form.set("file", docFile);
      const response = await fetch("/api/hr/documents", { method: "POST", body: form });
      if (!response.ok) throw new Error(await response.text());
      toast.success("Private employee document uploaded.");
      setDocForm({ title: "", category: "General" });
      setDocFile(null);
      htmlForm.reset();
      await loadDocuments(selectedEmployeeId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload employee document.");
    } finally {
      setSubmittingDoc(false);
    }
  }

  async function changeDocument(id: string, action: "archive" | "delete") {
    if (!selectedEmployeeId || !canManage) return;
    if (action === "delete" && !window.confirm("Permanently delete this archived document?"))
      return;
    try {
      const endpoint = `/api/hr/documents/${encodeURIComponent(selectedEmployeeId)}/${encodeURIComponent(id)}`;
      const response = await fetch(action === "archive" ? endpoint + "/archive" : endpoint, {
        method: action === "archive" ? "POST" : "DELETE",
      });
      if (!response.ok) throw new Error(await response.text());
      toast.success(action === "archive" ? "Document archived." : "Document deleted.");
      await loadDocuments(selectedEmployeeId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Document action failed.");
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEmployeeId || !canManage) return;
    setSavingProfile(true);
    try {
      await updateEmployeeProfileFn({
        data: {
          personnelId: selectedEmployeeId,
          status: profileForm.status,
          manager: profileForm.manager.trim(),
          tasks: profileForm.tasks.map((t) => t.trim()).filter(Boolean),
        },
      });
      toast.success("Employee profile & onboarding tasks updated.");
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update employee profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  if (forbidden) {
    return (
      <AdminPage>
        <AdminPageHeader
          eyebrow="HUMAN RESOURCES"
          title="HR & Personnel Workspace"
          description="Employees, attendance tracking, leave management, and personnel documents."
        />
        <AdminCard>
          <AdminEmptyState
            title="Access Restricted"
            description="Your role does not include hr:read permission. Contact a Super Admin or Administrator for HR access."
          />
        </AdminCard>
      </AdminPage>
    );
  }

  const metrics = workspace?.metrics;

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="HUMAN RESOURCES"
        title="HR & Personnel Workspace"
        description="Manage personnel provisioned from finalized hiring cases, daily attendance logs, leave requests, and employee files."
        actions={
          <div className="admin-ui-actions">
            <Link
              to="/admin/$section"
              params={{ section: "recruitment" }}
              className="btn-secondary"
            >
              Recruitment <ArrowUpRight size={15} />
            </Link>
            <AdminButton
              type="button"
              variant="secondary"
              onClick={() => void loadWorkspace()}
              disabled={loading}
            >
              <RefreshCw size={15} /> Refresh
            </AdminButton>
          </div>
        }
      />

      {!canManage && workspace && (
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
            Read-only mode: Recording attendance, submitting or reviewing leave, and attaching
            documents require <strong>hr:manage</strong>.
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

      {/* KPI Cards */}
      <div className="dashboard-stats">
        <article className="stat-card">
          <span>Total Personnel</span>
          <strong>{metrics?.totalPersonnel ?? 0}</strong>
        </article>
        <article className="stat-card">
          <span>Active</span>
          <strong>{metrics?.activePersonnel ?? 0}</strong>
        </article>
        <article className="stat-card">
          <span>Onboarding</span>
          <strong>{metrics?.onboardingPersonnel ?? 0}</strong>
        </article>
        <article className="stat-card">
          <span>Pending Leave</span>
          <strong>{metrics?.pendingLeaveRequests ?? 0}</strong>
        </article>
        <article className="stat-card">
          <span>Attendance Today</span>
          <strong>{metrics?.attendanceRecordsToday ?? 0}</strong>
        </article>
      </div>

      {/* Tabs */}
      <div className="filter-tabs admin-tabs" role="tablist" aria-label="HR sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "employees"}
          className={tab === "employees" ? "active" : ""}
          onClick={() => switchTab("employees")}
        >
          <Users size={15} /> Employees
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "attendance"}
          className={tab === "attendance" ? "active" : ""}
          onClick={() => switchTab("attendance")}
        >
          <CalendarClock size={15} /> Attendance
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "leave"}
          className={tab === "leave" ? "active" : ""}
          onClick={() => switchTab("leave")}
        >
          <CalendarDays size={15} /> Leave Management
        </button>
        <Link to="/admin/$section" params={{ section: "recruitment" }}>
          Recruitment <ArrowUpRight size={14} />
        </Link>
      </div>

      {/* Graceful Empty State when zero personnel profiles exist */}
      {!loading && workspace && !hasEmployees && (
        <AdminCard>
          <AdminEmptyState
            title="No Personnel Profiles Yet"
            description="Personnel profiles are created from finalized hiring cases. Finalize a candidate in Recruitment first before recording attendance, leave requests, or employee documents."
            action={
              <Link
                to="/admin/$section"
                params={{ section: "recruitment" }}
                className="btn-primary"
              >
                Go to Recruitment <ArrowUpRight size={15} />
              </Link>
            }
          />
        </AdminCard>
      )}

      {/* EMPLOYEES TAB */}
      {tab === "employees" && (
        <div style={{ display: "grid", gap: "1rem" }}>
          {selectedEmployee && (
            <AdminCard>
              <div style={{ display: "grid", gap: "1rem" }}>
                <div className="hiring-drawer-head">
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <h2 style={{ margin: 0 }}>{selectedEmployee.candidateName}</h2>
                      <AdminStatusBadge tone={statusTone(selectedEmployee.status)}>
                        {selectedEmployee.status}
                      </AdminStatusBadge>
                    </div>
                    <p className="hiring-drawer-meta">
                      {selectedEmployee.jobTitle} · {selectedEmployee.candidateEmail} · Engagement:{" "}
                      {selectedEmployee.engagement} · Manager: {selectedEmployee.manager || "—"}
                    </p>
                  </div>
                  <AdminButton
                    type="button"
                    variant="ghost"
                    onClick={() => setSelectedEmployeeId(null)}
                  >
                    <X size={16} /> Close
                  </AdminButton>
                </div>

                {selectedWorkload && (
                  <div
                    className="dashboard-stats"
                    aria-label="Employee workload from project records"
                  >
                    <article className="stat-card">
                      <span>Active Projects</span>
                      <strong>{selectedWorkload.activeProjectCount}</strong>
                    </article>
                    <article className="stat-card">
                      <span>Allocated Capacity</span>
                      <strong>{selectedWorkload.activeAllocationPct}%</strong>
                    </article>
                    <article className="stat-card">
                      <span>Open / Completed Tasks</span>
                      <strong>
                        {selectedWorkload.openTaskCount} / {selectedWorkload.completedTaskCount}
                      </strong>
                    </article>
                    <article className="stat-card">
                      <span>Approved Time</span>
                      <strong>{(selectedWorkload.approvedMinutes / 60).toFixed(2)} h</strong>
                    </article>
                  </div>
                )}

                {/* Employee Status, Manager & Onboarding Tasks */}
                <div
                  style={{
                    padding: "0.9rem",
                    borderRadius: "10px",
                    background: "#faf7ff",
                    border: "1px solid var(--admin-border)",
                    display: "grid",
                    gap: "0.75rem",
                  }}
                >
                  <h3 className="admin-ui-section-title" style={{ margin: 0 }}>
                    Employment Status & Onboarding Checklist
                  </h3>
                  {canManage ? (
                    <form onSubmit={handleSaveProfile} style={{ display: "grid", gap: "0.75rem" }}>
                      <div className="crm-form-row-2">
                        <label>
                          Employment Status
                          <select
                            aria-label="Employee status"
                            value={profileForm.status}
                            onChange={(e) =>
                              setProfileForm((f) => ({
                                ...f,
                                status: e.target.value as (typeof PERSONNEL_STATUSES)[number],
                              }))
                            }
                          >
                            {PERSONNEL_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Reporting Manager
                          <input
                            aria-label="Reporting manager"
                            value={profileForm.manager}
                            onChange={(e) =>
                              setProfileForm((f) => ({ ...f, manager: e.target.value }))
                            }
                            placeholder="e.g. Director of Engineering"
                          />
                        </label>
                      </div>

                      <div style={{ display: "grid", gap: "0.45rem" }}>
                        <strong style={{ fontSize: "0.82rem", color: "var(--admin-ink)" }}>
                          Onboarding Tasks ({profileForm.tasks.length})
                        </strong>
                        {profileForm.tasks.length === 0 ? (
                          <p
                            style={{
                              margin: 0,
                              fontSize: "0.82rem",
                              color: "var(--admin-ink-soft)",
                            }}
                          >
                            No onboarding tasks assigned.
                          </p>
                        ) : (
                          <ul
                            style={{
                              margin: 0,
                              padding: 0,
                              listStyle: "none",
                              display: "grid",
                              gap: "0.35rem",
                            }}
                          >
                            {profileForm.tasks.map((task, idx) => (
                              <li
                                key={`${idx}-${task}`}
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  gap: "0.5rem",
                                  padding: "0.4rem 0.65rem",
                                  borderRadius: "8px",
                                  background: "#ffffff",
                                  border: "1px solid var(--admin-border)",
                                  fontSize: "0.84rem",
                                }}
                              >
                                <span>{task}</span>
                                <AdminButton
                                  type="button"
                                  variant="ghost"
                                  onClick={() =>
                                    setProfileForm((f) => ({
                                      ...f,
                                      tasks: f.tasks.filter((_, i) => i !== idx),
                                    }))
                                  }
                                  style={{
                                    minHeight: "28px",
                                    padding: "0 0.5rem",
                                    fontSize: "0.75rem",
                                  }}
                                >
                                  Remove
                                </AdminButton>
                              </li>
                            ))}
                          </ul>
                        )}
                        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                          <input
                            aria-label="New onboarding task"
                            value={profileForm.newTask}
                            onChange={(e) =>
                              setProfileForm((f) => ({ ...f, newTask: e.target.value }))
                            }
                            placeholder="Add onboarding checklist item..."
                            style={{ flex: "1 1 220px" }}
                          />
                          <AdminButton
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              const next = profileForm.newTask.trim();
                              if (!next) return;
                              setProfileForm((f) => ({
                                ...f,
                                tasks: [...f.tasks, next],
                                newTask: "",
                              }));
                            }}
                          >
                            <Plus size={14} /> Add Task
                          </AdminButton>
                        </div>
                      </div>

                      <div className="hiring-form-actions">
                        <AdminButton type="submit" variant="primary" disabled={savingProfile}>
                          {savingProfile ? "Saving Profile..." : "Save Profile"}
                        </AdminButton>
                      </div>
                    </form>
                  ) : (
                    <div style={{ display: "grid", gap: "0.4rem", fontSize: "0.84rem" }}>
                      <div>
                        <strong>Onboarding Tasks:</strong>{" "}
                        {tasksToList(selectedEmployee.tasks).length > 0
                          ? tasksToList(selectedEmployee.tasks).join(" · ")
                          : "None"}
                      </div>
                    </div>
                  )}
                </div>

                <div className="admin-ui-grid-2">
                  <div>
                    <h3 className="admin-ui-section-title">Employee Documents</h3>
                    {docsLoading ? (
                      <p style={{ margin: 0, fontSize: "0.84rem" }}>Loading documents...</p>
                    ) : employeeDocs.length === 0 ? (
                      <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}>
                        No documents uploaded for this employee yet.
                      </p>
                    ) : (
                      <div className="admin-table-wrap table-scroll">
                        <table className="admin-table">
                          <thead>
                            <tr>
                              <th>Title</th>
                              <th>Category</th>
                              <th>File</th>
                              <th>Status</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {employeeDocs.map((doc) => (
                              <tr key={doc.id}>
                                <td>
                                  <strong>{doc.title}</strong>
                                </td>
                                <td>{doc.category}</td>
                                <td>{doc.originalFilename || "Legacy reference"}</td>
                                <td>{doc.archivedAt ? "Archived" : "Active"}</td>
                                <td>
                                  {!doc.archivedAt && doc.sha256 && (
                                    <a
                                      href={`/api/hr/documents/${encodeURIComponent(doc.personnelId)}/${encodeURIComponent(doc.id)}`}
                                    >
                                      Download
                                    </a>
                                  )}
                                  {canManage && !doc.archivedAt && doc.sha256 && (
                                    <AdminButton
                                      type="button"
                                      variant="secondary"
                                      onClick={() => void changeDocument(doc.id, "archive")}
                                    >
                                      Archive
                                    </AdminButton>
                                  )}
                                  {workspace?.permissions.canDeleteDocuments && doc.archivedAt && (
                                    <AdminButton
                                      type="button"
                                      variant="danger"
                                      onClick={() => void changeDocument(doc.id, "delete")}
                                    >
                                      Delete
                                    </AdminButton>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {canManage && (
                    <div>
                      <h3 className="admin-ui-section-title">Upload Private Employee Document</h3>
                      <form onSubmit={handleCreateDocument} className="hiring-action-form">
                        <label>
                          Document Title *
                          <input
                            required
                            disabled={!hasEmployees}
                            value={docForm.title}
                            onChange={(e) => setDocForm((f) => ({ ...f, title: e.target.value }))}
                            placeholder="e.g. Signed NDA & Onboarding Packet"
                          />
                        </label>
                        <label>
                          Category
                          <select
                            disabled={!hasEmployees}
                            value={docForm.category}
                            onChange={(e) =>
                              setDocForm((f) => ({ ...f, category: e.target.value }))
                            }
                          >
                            {DOC_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Private file (maximum 5 MB) *
                          <input
                            type="file"
                            required
                            disabled={!hasEmployees}
                            accept={ALLOWED_EMPLOYEE_DOC_MIME_TYPES.join(",")}
                            onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                          />
                        </label>
                        <div className="hiring-form-actions">
                          <AdminButton
                            type="submit"
                            variant="primary"
                            disabled={!hasEmployees || !docFile || submittingDoc}
                          >
                            <Plus size={14} /> {submittingDoc ? "Uploading..." : "Upload Document"}
                          </AdminButton>
                        </div>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            </AdminCard>
          )}

          <AdminSection title="Personnel Directory">
            {loading && !workspace ? (
              <p style={{ margin: 0 }}>Loading personnel directory...</p>
            ) : !hasEmployees ? (
              <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--admin-ink-soft)" }}>
                0 personnel records found.
              </p>
            ) : (
              <div className="admin-table-wrap table-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Role / Title</th>
                      <th>Engagement</th>
                      <th>Manager</th>
                      <th>Start Date</th>
                      <th>Contract</th>
                      <th>Status</th>
                      <th className="actions-heading">Files</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map((emp) => (
                      <tr key={emp.personnelId}>
                        <td>
                          <strong>{emp.candidateName}</strong>
                          <small style={{ display: "block", color: "var(--admin-ink-soft)" }}>
                            {emp.candidateEmail}
                          </small>
                        </td>
                        <td>{emp.jobTitle}</td>
                        <td>{emp.engagement}</td>
                        <td>{emp.manager || "—"}</td>
                        <td>{emp.startDate || "—"}</td>
                        <td>
                          {emp.contractTitle ? (
                            <span>
                              {emp.contractTitle} ({emp.contractStatus ?? "Linked"})
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>
                          <AdminStatusBadge tone={statusTone(emp.status)}>
                            {emp.status}
                          </AdminStatusBadge>
                        </td>
                        <td className="actions-heading">
                          <AdminButton
                            type="button"
                            variant="secondary"
                            onClick={() => setSelectedEmployeeId(emp.personnelId)}
                          >
                            <FolderOpen size={14} /> Manage &amp; Docs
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

      {/* ATTENDANCE TAB */}
      {tab === "attendance" && (
        <div style={{ display: "grid", gap: "1rem" }}>
          {canManage && (
            <AdminSection title="Log Attendance">
              <form onSubmit={handleRecordAttendance} style={{ display: "grid", gap: "0.85rem" }}>
                <div className="crm-form-row-3">
                  <label>
                    Employee *
                    <select
                      required
                      disabled={!hasEmployees}
                      value={attendanceForm.personnelId}
                      onChange={(e) =>
                        setAttendanceForm((f) => ({ ...f, personnelId: e.target.value }))
                      }
                    >
                      {!hasEmployees ? (
                        <option value="">No personnel available</option>
                      ) : (
                        employees.map((emp) => (
                          <option key={emp.personnelId} value={emp.personnelId}>
                            {emp.candidateName} ({emp.jobTitle})
                          </option>
                        ))
                      )}
                    </select>
                  </label>
                  <label>
                    Work Date *
                    <input
                      type="date"
                      required
                      disabled={!hasEmployees}
                      value={attendanceForm.workDate}
                      onChange={(e) =>
                        setAttendanceForm((f) => ({ ...f, workDate: e.target.value }))
                      }
                    />
                  </label>
                  <label>
                    Status
                    <select
                      disabled={!hasEmployees}
                      value={attendanceForm.status}
                      onChange={(e) =>
                        setAttendanceForm((f) => ({
                          ...f,
                          status: e.target.value as (typeof ATTENDANCE_STATUSES)[number],
                        }))
                      }
                    >
                      {ATTENDANCE_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="crm-form-row-2">
                  <label>
                    Minutes Worked (0–1440)
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      required
                      disabled={!hasEmployees}
                      value={attendanceForm.minutesWorked}
                      onChange={(e) =>
                        setAttendanceForm((f) => ({ ...f, minutesWorked: e.target.value }))
                      }
                    />
                  </label>
                  <label>
                    Notes
                    <input
                      disabled={!hasEmployees}
                      value={attendanceForm.notes}
                      onChange={(e) => setAttendanceForm((f) => ({ ...f, notes: e.target.value }))}
                      placeholder="Optional shift or remote check-in note"
                    />
                  </label>
                </div>

                <div className="hiring-form-actions">
                  <AdminButton
                    type="submit"
                    variant="primary"
                    disabled={!hasEmployees || submittingAttendance}
                  >
                    {submittingAttendance ? "Saving..." : "Save Attendance"}
                  </AdminButton>
                </div>
              </form>
            </AdminSection>
          )}

          <AdminSection title="Attendance Log">
            <div className="hiring-toolbar">
              <div className="hiring-toolbar-controls">
                <label>
                  <span className="sr-only">Filter by employee</span>
                  <select
                    aria-label="Filter attendance by employee"
                    value={attendanceFilterId}
                    onChange={(e) => setAttendanceFilterId(e.target.value)}
                  >
                    <option value="">All Employees</option>
                    {employees.map((emp) => (
                      <option key={emp.personnelId} value={emp.personnelId}>
                        {emp.candidateName}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {visibleAttendance.length === 0 ? (
              <AdminEmptyState
                title="No Attendance Records"
                description="Recorded daily attendance entries appear here once logged."
              />
            ) : (
              <div className="admin-table-wrap table-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Work Date</th>
                      <th>Employee</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th>Hours / Minutes</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleAttendance.map((row) => (
                      <tr key={row.id}>
                        <td>{row.workDate}</td>
                        <td>
                          <strong>{row.employeeName ?? row.personnelId}</strong>
                        </td>
                        <td>{row.jobTitle ?? "—"}</td>
                        <td>
                          <AdminStatusBadge tone={statusTone(row.status)}>
                            {row.status}
                          </AdminStatusBadge>
                        </td>
                        <td>
                          {(row.minutesWorked / 60).toFixed(1)}h ({row.minutesWorked}m)
                        </td>
                        <td>{row.notes || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminSection>
        </div>
      )}

      {/* LEAVE MANAGEMENT TAB */}
      {tab === "leave" && (
        <div style={{ display: "grid", gap: "1rem" }}>
          {canManage && (
            <AdminSection title="Submit Leave Request">
              <form onSubmit={handleCreateLeaveRequest} style={{ display: "grid", gap: "0.85rem" }}>
                <div className="crm-form-row-3">
                  <label>
                    Employee *
                    <select
                      required
                      disabled={!hasEmployees}
                      value={leaveForm.personnelId}
                      onChange={(e) => setLeaveForm((f) => ({ ...f, personnelId: e.target.value }))}
                    >
                      {!hasEmployees ? (
                        <option value="">No personnel available</option>
                      ) : (
                        employees.map((emp) => (
                          <option key={emp.personnelId} value={emp.personnelId}>
                            {emp.candidateName} ({emp.jobTitle})
                          </option>
                        ))
                      )}
                    </select>
                  </label>
                  <label>
                    Category
                    <select
                      disabled={!hasEmployees}
                      value={leaveForm.category}
                      onChange={(e) =>
                        setLeaveForm((f) => ({
                          ...f,
                          category: e.target.value as (typeof LEAVE_CATEGORIES)[number],
                        }))
                      }
                    >
                      {LEAVE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Days Requested *
                    <input
                      type="number"
                      min={1}
                      max={365}
                      required
                      disabled={!hasEmployees}
                      value={leaveForm.daysRequested}
                      onChange={(e) =>
                        setLeaveForm((f) => ({ ...f, daysRequested: e.target.value }))
                      }
                    />
                  </label>
                </div>

                <div className="crm-form-row-3">
                  <label>
                    Start Date *
                    <input
                      type="date"
                      required
                      disabled={!hasEmployees}
                      value={leaveForm.startDate}
                      onChange={(e) => setLeaveForm((f) => ({ ...f, startDate: e.target.value }))}
                    />
                  </label>
                  <label>
                    End Date *
                    <input
                      type="date"
                      required
                      disabled={!hasEmployees}
                      value={leaveForm.endDate}
                      onChange={(e) => setLeaveForm((f) => ({ ...f, endDate: e.target.value }))}
                    />
                  </label>
                  <label>
                    Reason
                    <input
                      disabled={!hasEmployees}
                      value={leaveForm.reason}
                      onChange={(e) => setLeaveForm((f) => ({ ...f, reason: e.target.value }))}
                      placeholder="Optional coverage or leave note"
                    />
                  </label>
                </div>

                <div className="hiring-form-actions">
                  <AdminButton
                    type="submit"
                    variant="primary"
                    disabled={!hasEmployees || submittingLeave}
                  >
                    <FileText size={14} />{" "}
                    {submittingLeave ? "Submitting..." : "Submit Leave Request"}
                  </AdminButton>
                </div>
              </form>
            </AdminSection>
          )}

          <AdminSection title="Leave Requests">
            {!workspace || workspace.leaveRequests.length === 0 ? (
              <AdminEmptyState
                title="No Leave Requests"
                description="Submitted employee leave requests appear here for manager approval."
              />
            ) : (
              <div className="admin-table-wrap table-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Category</th>
                      <th>Dates</th>
                      <th>Days</th>
                      <th>Reason</th>
                      <th>Status</th>
                      {canManage && <th className="actions-heading">Review</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {workspace.leaveRequests.map((lv) => (
                      <tr key={lv.id}>
                        <td>
                          <strong>{employeeNameMap.get(lv.personnelId) ?? lv.personnelId}</strong>
                        </td>
                        <td>{lv.category}</td>
                        <td>
                          {lv.startDate} → {lv.endDate}
                        </td>
                        <td>{lv.daysRequested}</td>
                        <td>{lv.reason || "—"}</td>
                        <td>
                          <AdminStatusBadge tone={statusTone(lv.status)}>
                            {lv.status}
                          </AdminStatusBadge>
                        </td>
                        {canManage && (
                          <td className="actions-heading">
                            {lv.status === "Pending" ? (
                              <div className="table-actions">
                                <AdminButton
                                  type="button"
                                  variant="secondary"
                                  disabled={reviewingLeaveId === lv.id}
                                  onClick={() => void handleReviewLeave(lv.id, "Approved")}
                                >
                                  <CheckCircle2 size={14} /> Approve
                                </AdminButton>
                                <AdminButton
                                  type="button"
                                  variant="danger"
                                  disabled={reviewingLeaveId === lv.id}
                                  onClick={() => void handleReviewLeave(lv.id, "Rejected")}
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
    </AdminPage>
  );
}

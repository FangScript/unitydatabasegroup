import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FolderKanban,
  ListChecks,
  Milestone,
  PackageCheck,
  Plus,
  RefreshCw,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { formatMoneyCents } from "@/lib/crm-types";
import { getAllowedProjectTransitions, PROJECT_STATUSES } from "@/lib/project-workflow";
import {
  addProjectMemberFn,
  approveTimeEntryFn,
  createDeliverableFn,
  createMilestoneFn,
  createProjectFn,
  createProjectTaskFn,
  getProjectDetailFn,
  getProjectsWorkspaceFn,
  logTimeEntryFn,
  removeProjectMemberFn,
  updateDeliverableFn,
  updateMilestoneStatusFn,
  updateProjectDetailsFn,
  updateProjectStatusFn,
  updateProjectTaskFn,
  updateTaskStatusFn,
} from "@/lib/projects-admin";
import {
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminPage,
  AdminPageHeader,
  AdminSection,
  AdminStatusBadge,
} from "./admin-ui";

export type ProjectsTab = "projects" | "kanban" | "tasks" | "milestones" | "time" | "deliverables";

const TASK_STATUSES = ["To Do", "In Progress", "Review", "Blocked", "Done"] as const;
type TaskStatus = (typeof TASK_STATUSES)[number];

const MILESTONE_STATUSES = ["Pending", "In Progress", "Completed"] as const;

const DELIVERABLE_STATUSES = [
  "Draft",
  "Submitted",
  "In Review",
  "Approved",
  "Changes Requested",
] as const;

const PRIORITIES = ["Low", "Medium", "High", "Urgent"] as const;
const HEALTH_OPTIONS = ["On Track", "At Risk", "Critical"] as const;
const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "PKR"] as const;

type WorkspaceData = Awaited<ReturnType<typeof getProjectsWorkspaceFn>>;
type ProjectDetailData = Awaited<ReturnType<typeof getProjectDetailFn>>["detail"];
type TaskRow = WorkspaceData["tasks"][number];

const TABS: Array<{ id: ProjectsTab; label: string; Icon: typeof FolderKanban }> = [
  { id: "projects", label: "Projects", Icon: FolderKanban },
  { id: "kanban", label: "Kanban Board", Icon: FolderKanban },
  { id: "tasks", label: "Tasks", Icon: ListChecks },
  { id: "milestones", label: "Milestones", Icon: Milestone },
  { id: "time", label: "Time Tracking", Icon: Clock },
  { id: "deliverables", label: "Deliverables", Icon: PackageCheck },
];

function isForbiddenError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /forbidden/i.test(msg);
}

function isConflictError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /conflict|version/i.test(msg);
}

function statusTone(status: string): "default" | "success" | "warning" | "danger" {
  if (status === "Completed" || status === "Done" || status === "Approved") return "success";
  if (
    status === "Blocked" ||
    status === "Cancelled" ||
    status === "Rejected" ||
    status === "Changes Requested"
  )
    return "danger";
  if (
    status === "On Hold" ||
    status === "Pending" ||
    status === "Under Review" ||
    status === "Review" ||
    status === "In Review"
  )
    return "warning";
  return "default";
}

function healthTone(health: string): "default" | "success" | "warning" | "danger" {
  if (health === "On Track") return "success";
  if (health === "At Risk") return "warning";
  if (health === "Critical") return "danger";
  return "default";
}

function KanbanColumn({
  status,
  count,
  children,
}: {
  status: TaskStatus;
  count: number;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${status}` });
  return (
    <div
      ref={setNodeRef}
      style={{
        flex: "1 0 245px",
        minWidth: "245px",
        maxWidth: "310px",
        background: isOver ? "#efe7ff" : "#faf7ff",
        border: isOver ? "1.5px dashed #6d28d9" : "1px solid var(--admin-border)",
        borderRadius: "12px",
        padding: "0.75rem",
        display: "flex",
        flexDirection: "column",
        gap: "0.6rem",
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
        <strong style={{ fontSize: "0.85rem", color: "var(--admin-ink)" }}>{status}</strong>
        <AdminStatusBadge tone={statusTone(status)}>{count}</AdminStatusBadge>
      </div>
      <div style={{ display: "grid", gap: "0.55rem", minHeight: "80px" }}>{children}</div>
    </div>
  );
}

function KanbanTaskCard({
  task,
  canWrite,
  onStatusChange,
  onEdit,
}: {
  task: TaskRow;
  canWrite: boolean;
  onStatusChange: (task: TaskRow, nextStatus: TaskStatus) => void;
  onEdit: (task: TaskRow) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `task:${task.id}`,
    disabled: !canWrite,
  });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        opacity: isDragging ? 0.55 : 1,
        background: "#ffffff",
        border: "1px solid var(--admin-border)",
        borderRadius: "10px",
        padding: "0.7rem",
        display: "grid",
        gap: "0.45rem",
        boxShadow: "0 2px 8px rgba(46, 16, 101, 0.04)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "0.4rem",
        }}
      >
        <div
          {...(canWrite ? listeners : {})}
          {...(canWrite ? attributes : {})}
          style={{
            cursor: canWrite ? "grab" : "default",
            fontWeight: 600,
            fontSize: "0.85rem",
            color: "var(--admin-ink)",
            flex: 1,
          }}
        >
          {task.title}
        </div>
        <AdminStatusBadge
          tone={task.priority === "Urgent" || task.priority === "High" ? "warning" : "default"}
        >
          {task.priority}
        </AdminStatusBadge>
      </div>
      <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
        {task.projectReferenceCode} · {task.projectName}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: "0.75rem",
          color: "var(--admin-ink-soft)",
          flexWrap: "wrap",
          gap: "0.35rem",
        }}
      >
        <span>{task.assignedUserName ?? "Unassigned"}</span>
        {task.dueDate && <span>Due {task.dueDate}</span>}
      </div>
      {canWrite && (
        <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", marginTop: "0.15rem" }}>
          <select
            aria-label={`Change status for ${task.title}`}
            value={task.status}
            onChange={(e) => onStatusChange(task, e.target.value as TaskStatus)}
            style={{ minHeight: "32px", fontSize: "0.78rem", padding: "0.25rem 0.5rem" }}
          >
            {TASK_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
          <AdminButton
            type="button"
            variant="ghost"
            onClick={() => onEdit(task)}
            style={{ minHeight: "32px", padding: "0 0.55rem", fontSize: "0.76rem" }}
          >
            Edit
          </AdminButton>
        </div>
      )}
    </div>
  );
}

export function ProjectsWorkspace({
  initialTab = "projects",
  initialProjectId,
  onRouteSync,
}: {
  initialTab?: ProjectsTab | undefined;
  initialProjectId?: string | undefined;
  onRouteSync?: ((next: { tab: ProjectsTab; projectId?: string | undefined }) => void) | undefined;
}) {
  const [tab, setTab] = useState<ProjectsTab>(initialTab);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(initialProjectId ?? "");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);

  const [detailProjectId, setDetailProjectId] = useState<string | null>(null);
  const [projectDetail, setProjectDetail] = useState<ProjectDetailData | null>(null);
  const [editingProjectDetails, setEditingProjectDetails] = useState(false);
  const [projectDetailsForm, setProjectDetailsForm] = useState({
    health: "On Track" as (typeof HEALTH_OPTIONS)[number],
    targetDate: "",
    budgetDollars: "0",
    managerUserId: "",
    description: "",
  });

  // Drag overlay state
  const [activeDragTask, setActiveDragTask] = useState<TaskRow | null>(null);

  // Create Project state
  const [showNewProject, setShowNewProject] = useState(false);
  const [projectForm, setProjectForm] = useState({
    name: "",
    clientId: "",
    proposalId: "",
    contractId: "",
    managerUserId: "",
    serviceDivision: "",
    priority: "Medium" as (typeof PRIORITIES)[number],
    currency: "USD",
    budgetDollars: "",
    startDate: new Date().toISOString().slice(0, 10),
    targetDate: "",
    description: "",
    scope: "",
  });

  // Add Member state
  const [memberForm, setMemberForm] = useState({
    kind: "admin" as "admin" | "personnel",
    adminUserId: "",
    personnelId: "",
    memberRole: "Contributor",
    allocationPct: "100",
  });

  // Create Milestone state
  const [showNewMilestone, setShowNewMilestone] = useState(false);
  const [milestoneForm, setMilestoneForm] = useState({
    projectId: "",
    title: "",
    description: "",
    dueDate: "",
  });

  // Create / Edit Task state
  const [showNewTask, setShowNewTask] = useState(false);
  const [taskForm, setTaskForm] = useState({
    projectId: "",
    milestoneId: "",
    parentTaskId: "",
    title: "",
    description: "",
    priority: "Medium" as (typeof PRIORITIES)[number],
    assignedUserId: "",
    dueDate: "",
    estimatedMinutes: "60",
  });
  const [editingTask, setEditingTask] = useState<TaskRow | null>(null);
  const [editTaskForm, setEditTaskForm] = useState({
    title: "",
    description: "",
    priority: "Medium" as (typeof PRIORITIES)[number],
    assignedUserId: "",
    dueDate: "",
    estimatedMinutes: "0",
    milestoneId: "",
    parentTaskId: "",
    status: "To Do" as TaskStatus,
  });

  // Log Time state
  const [showLogTime, setShowLogTime] = useState(false);
  const [timeForm, setTimeForm] = useState({
    projectId: "",
    taskId: "",
    workDate: new Date().toISOString().slice(0, 10),
    durationMinutes: "60",
    isBillable: true,
    description: "",
  });

  // Create Deliverable state
  const [showNewDeliverable, setShowNewDeliverable] = useState(false);
  const [deliverableForm, setDeliverableForm] = useState({
    projectId: "",
    milestoneId: "",
    title: "",
    versionLabel: "v1.0",
    description: "",
    clientVisible: false,
  });
  const [deliverableFeedbacks, setDeliverableFeedbacks] = useState<Record<string, string>>({});

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Sync inbound route search param changes (e.g. clicking sidebar sub-items)
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setSelectedProjectId(initialProjectId ?? "");
  }, [initialProjectId]);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setForbidden(false);
    setLoadError(null);
    try {
      const data = await getProjectsWorkspaceFn({
        data: {
          ...(statusFilter !== "All" ? { status: statusFilter } : {}),
          ...(selectedProjectId ? { projectId: selectedProjectId } : {}),
        },
      });
      setWorkspace(data);
      const fbMap: Record<string, string> = {};
      for (const d of data.deliverables) {
        fbMap[d.id] = d.feedback ?? "";
      }
      setDeliverableFeedbacks(fbMap);
    } catch (err) {
      if (isForbiddenError(err)) {
        setForbidden(true);
      } else {
        setLoadError(err instanceof Error ? err.message : "Failed to load projects workspace.");
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, selectedProjectId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const loadDetail = useCallback(async (projectId: string) => {
    setDetailProjectId(projectId);
    try {
      const res = await getProjectDetailFn({ data: { projectId } });
      setProjectDetail(res.detail);
      setProjectDetailsForm({
        health: (HEALTH_OPTIONS.includes(
          res.detail.project.health as (typeof HEALTH_OPTIONS)[number],
        )
          ? res.detail.project.health
          : "On Track") as (typeof HEALTH_OPTIONS)[number],
        targetDate: res.detail.project.targetDate ?? "",
        budgetDollars: (Number(res.detail.project.budgetCents ?? 0) / 100).toFixed(2),
        managerUserId: res.detail.project.managerUserId ?? "",
        description: res.detail.project.description ?? "",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load project detail.");
    }
  }, []);

  function switchTab(nextTab: ProjectsTab) {
    setTab(nextTab);
    onRouteSync?.({
      tab: nextTab,
      projectId: selectedProjectId || undefined,
    });
  }

  function handleProjectFilterChange(nextProjectId: string) {
    setSelectedProjectId(nextProjectId);
    onRouteSync?.({
      tab,
      projectId: nextProjectId || undefined,
    });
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

  const personnelNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of workspace?.lookups.personnel ?? []) {
      map.set(
        p.application,
        p.candidateName ? `${p.candidateName} (${p.jobTitle ?? ""})` : p.application,
      );
    }
    return map;
  }, [workspace?.lookups.personnel]);

  const taskProjectMilestones = useMemo(() => {
    const pid = taskForm.projectId || selectedProjectId;
    if (!pid) return [];
    return (workspace?.milestones ?? []).filter((m) => m.projectId === pid);
  }, [workspace?.milestones, taskForm.projectId, selectedProjectId]);

  const taskProjectParents = useMemo(() => {
    const pid = taskForm.projectId || selectedProjectId;
    if (!pid) return [];
    return (workspace?.tasks ?? []).filter((t) => t.projectId === pid);
  }, [workspace?.tasks, taskForm.projectId, selectedProjectId]);

  const taskTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of workspace?.tasks ?? []) {
      map.set(t.id, t.title);
    }
    return map;
  }, [workspace?.tasks]);

  const editTaskMilestones = useMemo(() => {
    if (!editingTask) return [];
    return (workspace?.milestones ?? []).filter((m) => m.projectId === editingTask.projectId);
  }, [workspace?.milestones, editingTask]);

  const editTaskParents = useMemo(() => {
    if (!editingTask) return [];
    return (workspace?.tasks ?? []).filter(
      (t) => t.projectId === editingTask.projectId && t.id !== editingTask.id,
    );
  }, [workspace?.tasks, editingTask]);

  const deliverableMilestones = useMemo(() => {
    const pid = deliverableForm.projectId || selectedProjectId;
    if (!pid) return [];
    return (workspace?.milestones ?? []).filter((m) => m.projectId === pid);
  }, [workspace?.milestones, deliverableForm.projectId, selectedProjectId]);

  const timeProjectTasks = useMemo(() => {
    const pid = timeForm.projectId || selectedProjectId;
    if (!pid) return [];
    return (workspace?.tasks ?? []).filter((t) => t.projectId === pid);
  }, [workspace?.tasks, timeForm.projectId, selectedProjectId]);

  const tasksByStatus = useMemo(() => {
    const grouped: Record<TaskStatus, TaskRow[]> = {
      "To Do": [],
      "In Progress": [],
      Review: [],
      Blocked: [],
      Done: [],
    };
    for (const t of workspace?.tasks ?? []) {
      const key = (TASK_STATUSES as readonly string[]).includes(t.status)
        ? (t.status as TaskStatus)
        : "To Do";
      grouped[key].push(t);
    }
    return grouped;
  }, [workspace?.tasks]);

  async function handleCreateProject(e: FormEvent) {
    e.preventDefault();
    try {
      const budgetDollarsNum = Number(projectForm.budgetDollars || "0");
      const budgetCents = Number.isFinite(budgetDollarsNum)
        ? Math.max(0, Math.round(budgetDollarsNum * 100))
        : 0;
      const res = await createProjectFn({
        data: {
          name: projectForm.name,
          clientId: projectForm.clientId || null,
          proposalId: projectForm.proposalId || null,
          contractId: projectForm.contractId || null,
          managerUserId: projectForm.managerUserId || null,
          serviceDivision: projectForm.serviceDivision,
          priority: projectForm.priority,
          currency: projectForm.currency,
          budgetCents,
          startDate: projectForm.startDate,
          targetDate: projectForm.targetDate,
          description: projectForm.description,
          scope: projectForm.scope,
        },
      });
      toast.success(`Project ${res.project.referenceCode} created.`);
      setShowNewProject(false);
      setProjectForm({
        name: "",
        clientId: "",
        proposalId: "",
        contractId: "",
        managerUserId: "",
        serviceDivision: "",
        priority: "Medium",
        currency: "USD",
        budgetDollars: "",
        startDate: new Date().toISOString().slice(0, 10),
        targetDate: "",
        description: "",
        scope: "",
      });
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create project.");
    }
  }

  async function handleProjectStatusChange(
    projectId: string,
    expectedVersion: number,
    nextStatus: (typeof PROJECT_STATUSES)[number],
  ) {
    try {
      await updateProjectStatusFn({
        data: { id: projectId, expectedVersion, nextStatus },
      });
      toast.success(`Project status updated to ${nextStatus}.`);
      await loadWorkspace();
      if (detailProjectId === projectId) {
        await loadDetail(projectId);
      }
    } catch (err) {
      if (isConflictError(err)) {
        setConflictMessage(
          err instanceof Error ? err.message : "Project version conflict — reload latest data.",
        );
      }
      toast.error(err instanceof Error ? err.message : "Failed to update project status.");
    }
  }

  async function handleSaveProjectDetails(e: FormEvent) {
    e.preventDefault();
    if (!projectDetail) return;
    try {
      const budgetDollarsNum = Number(projectDetailsForm.budgetDollars || "0");
      const budgetCents = Number.isFinite(budgetDollarsNum)
        ? Math.max(0, Math.round(budgetDollarsNum * 100))
        : 0;
      await updateProjectDetailsFn({
        data: {
          id: projectDetail.project.id,
          expectedVersion: projectDetail.project.version,
          health: projectDetailsForm.health,
          targetDate: projectDetailsForm.targetDate,
          budgetCents,
          managerUserId: projectDetailsForm.managerUserId || null,
          description: projectDetailsForm.description,
        },
      });
      toast.success("Project details updated.");
      setEditingProjectDetails(false);
      await Promise.all([loadWorkspace(), loadDetail(projectDetail.project.id)]);
    } catch (err) {
      if (isConflictError(err)) {
        setConflictMessage(
          err instanceof Error ? err.message : "Project version conflict — reload latest data.",
        );
      }
      toast.error(err instanceof Error ? err.message : "Failed to update project details.");
    }
  }

  async function handleRemoveMember(memberId: string) {
    if (!detailProjectId) return;
    try {
      await removeProjectMemberFn({
        data: { projectId: detailProjectId, memberId },
      });
      toast.success("Team member removed from project.");
      await loadDetail(detailProjectId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove project member.");
    }
  }

  async function handleAddMember(e: FormEvent) {
    e.preventDefault();
    if (!detailProjectId) return;
    try {
      await addProjectMemberFn({
        data: {
          projectId: detailProjectId,
          adminUserId: memberForm.kind === "admin" ? memberForm.adminUserId || null : null,
          personnelId: memberForm.kind === "personnel" ? memberForm.personnelId || null : null,
          memberRole: memberForm.memberRole,
          allocationPct: Number(memberForm.allocationPct || "100"),
        },
      });
      toast.success("Team member added to project.");
      setMemberForm((prev) => ({ ...prev, adminUserId: "", personnelId: "" }));
      await loadDetail(detailProjectId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add project member.");
    }
  }

  async function handleCreateMilestone(e: FormEvent) {
    e.preventDefault();
    const projectId = milestoneForm.projectId || selectedProjectId;
    if (!projectId) {
      toast.error("Select a project first.");
      return;
    }
    try {
      await createMilestoneFn({
        data: {
          projectId,
          title: milestoneForm.title,
          description: milestoneForm.description,
          dueDate: milestoneForm.dueDate,
        },
      });
      toast.success("Milestone created.");
      setShowNewMilestone(false);
      setMilestoneForm({ projectId: "", title: "", description: "", dueDate: "" });
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create milestone.");
    }
  }

  async function handleMilestoneStatusChange(
    id: string,
    nextStatus: (typeof MILESTONE_STATUSES)[number],
  ) {
    try {
      await updateMilestoneStatusFn({ data: { id, nextStatus } });
      toast.success(`Milestone marked ${nextStatus}.`);
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update milestone.");
    }
  }

  async function handleCreateTask(e: FormEvent) {
    e.preventDefault();
    const projectId = taskForm.projectId || selectedProjectId;
    if (!projectId) {
      toast.error("Select a project first.");
      return;
    }
    try {
      await createProjectTaskFn({
        data: {
          projectId,
          milestoneId: taskForm.milestoneId || null,
          parentTaskId: taskForm.parentTaskId || null,
          title: taskForm.title,
          description: taskForm.description,
          priority: taskForm.priority,
          assignedUserId: taskForm.assignedUserId || null,
          dueDate: taskForm.dueDate,
          estimatedMinutes: Math.max(0, Number(taskForm.estimatedMinutes || "0")),
        },
      });
      toast.success("Project task created.");
      setShowNewTask(false);
      setTaskForm({
        projectId: "",
        milestoneId: "",
        parentTaskId: "",
        title: "",
        description: "",
        priority: "Medium",
        assignedUserId: "",
        dueDate: "",
        estimatedMinutes: "60",
      });
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create task.");
    }
  }

  async function handleTaskStatusChange(task: TaskRow, nextStatus: TaskStatus) {
    if (task.status === nextStatus) return;
    try {
      await updateTaskStatusFn({
        data: { id: task.id, expectedVersion: task.version, nextStatus },
      });
      toast.success(`Task moved to ${nextStatus}.`);
      await loadWorkspace();
    } catch (err) {
      if (isConflictError(err)) {
        setConflictMessage(
          err instanceof Error ? err.message : "Task version conflict — reload latest data.",
        );
      }
      toast.error(err instanceof Error ? err.message : "Failed to update task status.");
    }
  }

  function openEditTask(task: TaskRow) {
    setEditingTask(task);
    setEditTaskForm({
      title: task.title,
      description: task.description,
      priority: (PRIORITIES.includes(task.priority as (typeof PRIORITIES)[number])
        ? task.priority
        : "Medium") as (typeof PRIORITIES)[number],
      assignedUserId: task.assignedUserId ?? "",
      dueDate: task.dueDate ?? "",
      estimatedMinutes: String(task.estimatedMinutes ?? 0),
      milestoneId: task.milestoneId ?? "",
      parentTaskId: task.parentTaskId ?? "",
      status: (TASK_STATUSES.includes(task.status as TaskStatus)
        ? task.status
        : "To Do") as TaskStatus,
    });
  }

  async function handleSaveEditTask(e: FormEvent) {
    e.preventDefault();
    if (!editingTask) return;
    try {
      await updateProjectTaskFn({
        data: {
          id: editingTask.id,
          expectedVersion: editingTask.version,
          title: editTaskForm.title,
          description: editTaskForm.description,
          priority: editTaskForm.priority,
          assignedUserId: editTaskForm.assignedUserId || null,
          dueDate: editTaskForm.dueDate,
          estimatedMinutes: Math.max(0, Number(editTaskForm.estimatedMinutes || "0")),
          milestoneId: editTaskForm.milestoneId || null,
          parentTaskId: editTaskForm.parentTaskId || null,
          status: editTaskForm.status,
        },
      });
      toast.success("Task updated.");
      setEditingTask(null);
      await loadWorkspace();
    } catch (err) {
      if (isConflictError(err)) {
        setConflictMessage(
          err instanceof Error ? err.message : "Task version conflict — reload latest data.",
        );
      }
      toast.error(err instanceof Error ? err.message : "Failed to update task.");
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const rawId = String(event.active.id);
    if (!rawId.startsWith("task:")) return;
    const taskId = rawId.slice(5);
    const found = workspace?.tasks.find((t) => t.id === taskId) ?? null;
    setActiveDragTask(found);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveDragTask(null);
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (!activeId.startsWith("task:") || !overId.startsWith("col:")) return;
    const taskId = activeId.slice(5);
    const nextStatus = overId.slice(4) as TaskStatus;
    const task = workspace?.tasks.find((t) => t.id === taskId);
    if (task && task.status !== nextStatus) {
      void handleTaskStatusChange(task, nextStatus);
    }
  }

  async function handleLogTime(e: FormEvent) {
    e.preventDefault();
    const projectId = timeForm.projectId || selectedProjectId;
    if (!projectId) {
      toast.error("Select a project first.");
      return;
    }
    try {
      await logTimeEntryFn({
        data: {
          projectId,
          taskId: timeForm.taskId || null,
          workDate: timeForm.workDate,
          durationMinutes: Math.max(1, Number(timeForm.durationMinutes || "1")),
          isBillable: timeForm.isBillable,
          description: timeForm.description,
        },
      });
      toast.success("Time entry logged.");
      setShowLogTime(false);
      setTimeForm({
        projectId: "",
        taskId: "",
        workDate: new Date().toISOString().slice(0, 10),
        durationMinutes: "60",
        isBillable: true,
        description: "",
      });
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to log time entry.");
    }
  }

  async function handleApproveTime(id: string, decision: "Approved" | "Rejected") {
    try {
      await approveTimeEntryFn({ data: { id, decision } });
      toast.success(`Time entry ${decision.toLowerCase()}.`);
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to review time entry.");
    }
  }

  async function handleCreateDeliverable(e: FormEvent) {
    e.preventDefault();
    const projectId = deliverableForm.projectId || selectedProjectId;
    if (!projectId) {
      toast.error("Select a project first.");
      return;
    }
    try {
      await createDeliverableFn({
        data: {
          projectId,
          milestoneId: deliverableForm.milestoneId || null,
          title: deliverableForm.title,
          versionLabel: deliverableForm.versionLabel || "v1.0",
          description: deliverableForm.description,
          clientVisible: deliverableForm.clientVisible,
        },
      });
      toast.success("Deliverable created.");
      setShowNewDeliverable(false);
      setDeliverableForm({
        projectId: "",
        milestoneId: "",
        title: "",
        versionLabel: "v1.0",
        description: "",
        clientVisible: false,
      });
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create deliverable.");
    }
  }

  async function handleUpdateDeliverable(
    id: string,
    patch: {
      status?: (typeof DELIVERABLE_STATUSES)[number];
      clientVisible?: boolean;
      feedback?: string;
    },
  ) {
    try {
      await updateDeliverableFn({ data: { id, ...patch } });
      toast.success("Deliverable updated.");
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update deliverable.");
    }
  }

  if (forbidden) {
    return (
      <AdminPage>
        <AdminPageHeader
          eyebrow="Project Management"
          title="Projects & Delivery"
          description="Projects, Kanban tasks, milestones, time tracking, and client deliverables."
        />
        <AdminCard>
          <AdminEmptyState
            title="Access Restricted"
            description="Your current role does not have permission to view Project Management (requires projects:read)."
          />
        </AdminCard>
      </AdminPage>
    );
  }

  const permissions = workspace?.permissions;

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="Project Management"
        title="Projects & Delivery"
        description="Manage live client engagements, Kanban task delivery, milestones, billable time, and portal deliverables."
        actions={
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <AdminButton type="button" variant="secondary" onClick={() => void loadWorkspace()}>
              <RefreshCw size={15} /> Refresh
            </AdminButton>
            {permissions?.canWrite && (
              <AdminButton type="button" onClick={() => setShowNewProject((v) => !v)}>
                <Plus size={15} /> New Project
              </AdminButton>
            )}
          </div>
        }
      />

      {conflictMessage && (
        <div
          role="alert"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "0.75rem",
            flexWrap: "wrap",
            padding: "0.8rem 1rem",
            borderRadius: "10px",
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#991b1b",
            fontSize: "0.85rem",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
            <AlertTriangle size={16} /> {conflictMessage}
          </span>
          <div style={{ display: "flex", gap: "0.4rem" }}>
            <AdminButton
              type="button"
              variant="secondary"
              onClick={() => {
                setConflictMessage(null);
                void loadWorkspace();
              }}
            >
              Reload Latest
            </AdminButton>
            <AdminButton type="button" variant="ghost" onClick={() => setConflictMessage(null)}>
              Dismiss
            </AdminButton>
          </div>
        </div>
      )}

      {loadError && (
        <AdminCard>
          <AdminEmptyState
            title="Unable to load projects"
            description={loadError}
            action={
              <AdminButton type="button" onClick={() => void loadWorkspace()}>
                Retry
              </AdminButton>
            }
          />
        </AdminCard>
      )}

      {/* Overview Metrics */}
      {workspace && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "0.75rem",
          }}
        >
          <AdminCard>
            <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
              Total Projects
            </div>
            <strong style={{ fontSize: "1.45rem", color: "var(--admin-ink)" }}>
              {workspace.metrics.totalProjects}
            </strong>
          </AdminCard>
          <AdminCard>
            <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>Active</div>
            <strong style={{ fontSize: "1.45rem", color: "var(--admin-ink)" }}>
              {workspace.metrics.activeProjects}
            </strong>
          </AdminCard>
          <AdminCard>
            <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>Completed</div>
            <strong style={{ fontSize: "1.45rem", color: "#047857" }}>
              {workspace.metrics.completedProjects}
            </strong>
          </AdminCard>
          <AdminCard>
            <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>Overdue Tasks</div>
            <strong
              style={{
                fontSize: "1.45rem",
                color: workspace.metrics.overdueTasks > 0 ? "#b91c1c" : "var(--admin-ink)",
              }}
            >
              {workspace.metrics.overdueTasks}
            </strong>
          </AdminCard>
          <AdminCard>
            <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>Total Hours</div>
            <strong style={{ fontSize: "1.45rem", color: "var(--admin-ink)" }}>
              {workspace.metrics.totalHours}h
            </strong>
          </AdminCard>
          <AdminCard>
            <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
              Billable Hours
            </div>
            <strong style={{ fontSize: "1.45rem", color: "var(--admin-accent)" }}>
              {workspace.metrics.billableHours}h
            </strong>
          </AdminCard>
        </div>
      )}

      {/* Filter & Navigation Tabs */}
      <AdminCard>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: "0.85rem",
            flexWrap: "wrap",
            marginBottom: "0.9rem",
          }}
        >
          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
            {TABS.map(({ id, label, Icon }) => (
              <AdminButton
                key={id}
                type="button"
                variant={tab === id ? "primary" : "secondary"}
                onClick={() => switchTab(id)}
              >
                <Icon size={15} /> {label}
              </AdminButton>
            ))}
          </div>
          <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap", alignItems: "flex-end" }}>
            <label style={{ minWidth: "180px" }}>
              Project Scope
              <select
                value={selectedProjectId}
                onChange={(e) => handleProjectFilterChange(e.target.value)}
              >
                <option value="">All Projects</option>
                {(workspace?.projects ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.referenceCode} — {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ minWidth: "150px" }}>
              Project Status
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="All">All Statuses</option>
                {PROJECT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Create Project Drawer */}
        {showNewProject && permissions?.canWrite && (
          <form
            onSubmit={handleCreateProject}
            style={{
              padding: "1rem",
              borderRadius: "10px",
              border: "1px solid var(--admin-border)",
              background: "#faf7ff",
              display: "grid",
              gap: "0.85rem",
              marginBottom: "1rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ color: "var(--admin-ink)" }}>Create New Project</strong>
              <AdminButton type="button" variant="ghost" onClick={() => setShowNewProject(false)}>
                Cancel
              </AdminButton>
            </div>
            <div className="admin-ui-grid-2">
              <label>
                Project Name *
                <input
                  required
                  value={projectForm.name}
                  onChange={(e) => setProjectForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Enterprise Migration Phase 1"
                />
              </label>
              <label>
                Client Organization
                <select
                  value={projectForm.clientId}
                  onChange={(e) => setProjectForm((f) => ({ ...f, clientId: e.target.value }))}
                >
                  <option value="">Internal / No Client</option>
                  {(workspace?.lookups.clients ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Project Manager
                <select
                  value={projectForm.managerUserId}
                  onChange={(e) => setProjectForm((f) => ({ ...f, managerUserId: e.target.value }))}
                >
                  <option value="">Unassigned</option>
                  {(workspace?.lookups.adminUsers ?? []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Service Division
                <input
                  value={projectForm.serviceDivision}
                  onChange={(e) =>
                    setProjectForm((f) => ({ ...f, serviceDivision: e.target.value }))
                  }
                  placeholder="Database Engineering"
                />
              </label>
              <label>
                Priority
                <select
                  value={projectForm.priority}
                  onChange={(e) =>
                    setProjectForm((f) => ({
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
              <div className="crm-form-row-amount">
                <label>
                  Budget (Major Units)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={projectForm.budgetDollars}
                    onChange={(e) =>
                      setProjectForm((f) => ({ ...f, budgetDollars: e.target.value }))
                    }
                    placeholder="15000"
                  />
                </label>
                <label>
                  Currency
                  <select
                    value={projectForm.currency}
                    onChange={(e) => setProjectForm((f) => ({ ...f, currency: e.target.value }))}
                  >
                    {CURRENCIES.map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Start Date
                <input
                  type="date"
                  value={projectForm.startDate}
                  onChange={(e) => setProjectForm((f) => ({ ...f, startDate: e.target.value }))}
                />
              </label>
              <label>
                Target Date
                <input
                  type="date"
                  value={projectForm.targetDate}
                  onChange={(e) => setProjectForm((f) => ({ ...f, targetDate: e.target.value }))}
                />
              </label>
              <label>
                Linked Proposal
                <select
                  value={projectForm.proposalId}
                  onChange={(e) => setProjectForm((f) => ({ ...f, proposalId: e.target.value }))}
                >
                  <option value="">None</option>
                  {(workspace?.lookups.proposals ?? []).map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.referenceCode} — {pr.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Linked Contract
                <select
                  value={projectForm.contractId}
                  onChange={(e) => setProjectForm((f) => ({ ...f, contractId: e.target.value }))}
                >
                  <option value="">None</option>
                  {(workspace?.lookups.contracts ?? []).map((ct) => (
                    <option key={ct.id} value={ct.id}>
                      {ct.title} ({ct.status})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Description
              <textarea
                value={projectForm.description}
                onChange={(e) => setProjectForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="High-level project objectives..."
              />
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              <AdminButton type="submit">Create Project</AdminButton>
            </div>
          </form>
        )}

        {loading && !workspace ? (
          <p style={{ color: "var(--admin-ink-soft)" }}>Loading project workspace…</p>
        ) : null}

        {/* TAB 1: PROJECTS */}
        {tab === "projects" && workspace && (
          <div style={{ display: "grid", gap: "1rem" }}>
            {workspace.projects.length === 0 ? (
              <AdminEmptyState
                title="No projects match this filter"
                description="Create a new project or clear the status filter to view all engagements."
              />
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Ref</th>
                      <th>Project</th>
                      <th>Client</th>
                      <th>Health</th>
                      <th>Priority</th>
                      <th>Budget</th>
                      <th>Target Date</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workspace.projects.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.referenceCode}</strong>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, color: "var(--admin-ink)" }}>{p.name}</div>
                          {p.serviceDivision && (
                            <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                              {p.serviceDivision}
                            </div>
                          )}
                        </td>
                        <td>
                          {p.clientId ? (clientNameById.get(p.clientId) ?? p.clientId) : "Internal"}
                        </td>
                        <td>
                          <AdminStatusBadge tone={healthTone(p.health)}>
                            {p.health}
                          </AdminStatusBadge>
                        </td>
                        <td>
                          <AdminStatusBadge
                            tone={
                              p.priority === "Urgent" || p.priority === "High"
                                ? "warning"
                                : "default"
                            }
                          >
                            {p.priority}
                          </AdminStatusBadge>
                        </td>
                        <td>{formatMoneyCents(p.budgetCents, p.currency)}</td>
                        <td>{p.targetDate || "—"}</td>
                        <td>
                          {permissions?.canManage ? (
                            <select
                              aria-label={`Status for ${p.name}`}
                              value={p.status}
                              onChange={(e) =>
                                void handleProjectStatusChange(
                                  p.id,
                                  p.version,
                                  e.target.value as (typeof PROJECT_STATUSES)[number],
                                )
                              }
                              style={{ minHeight: "34px", fontSize: "0.8rem" }}
                            >
                              {PROJECT_STATUSES.filter(
                                (st) =>
                                  st === p.status ||
                                  getAllowedProjectTransitions(p.status).includes(st),
                              ).map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <AdminStatusBadge tone={statusTone(p.status)}>
                              {p.status}
                            </AdminStatusBadge>
                          )}
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                            <AdminButton
                              type="button"
                              variant="secondary"
                              onClick={() => void loadDetail(p.id)}
                              style={{
                                minHeight: "32px",
                                padding: "0 0.65rem",
                                fontSize: "0.78rem",
                              }}
                            >
                              <Users size={13} /> Team
                            </AdminButton>
                            <AdminButton
                              type="button"
                              variant="ghost"
                              onClick={() => {
                                handleProjectFilterChange(p.id);
                                switchTab("kanban");
                              }}
                              style={{
                                minHeight: "32px",
                                padding: "0 0.65rem",
                                fontSize: "0.78rem",
                              }}
                            >
                              Board
                            </AdminButton>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Project Detail & Members Panel */}
            {detailProjectId && projectDetail && (
              <AdminSection
                title={`Project Team & Summary — ${projectDetail.project.referenceCode}: ${projectDetail.project.name}`}
              >
                <div style={{ display: "grid", gap: "1rem" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "0.5rem",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.5rem",
                        flexWrap: "wrap",
                      }}
                    >
                      <AdminStatusBadge tone={healthTone(projectDetail.project.health)}>
                        {projectDetail.project.health}
                      </AdminStatusBadge>
                      <span style={{ fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}>
                        Manager:{" "}
                        {projectDetail.project.managerUserId
                          ? (userNameById.get(projectDetail.project.managerUserId) ??
                            projectDetail.project.managerUserId)
                          : "Unassigned"}{" "}
                        · Target: {projectDetail.project.targetDate || "—"}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                      {permissions?.canManage && (
                        <AdminButton
                          type="button"
                          variant="secondary"
                          onClick={() => setEditingProjectDetails((v) => !v)}
                        >
                          {editingProjectDetails ? "Cancel Edit" : "Edit Health & Details"}
                        </AdminButton>
                      )}
                      <AdminButton
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setDetailProjectId(null);
                          setProjectDetail(null);
                          setEditingProjectDetails(false);
                        }}
                      >
                        Close Panel
                      </AdminButton>
                    </div>
                  </div>

                  <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--admin-ink-soft)" }}>
                    {projectDetail.project.description || "No project description recorded."}
                  </p>

                  {/* Profitability & Resource Summary */}
                  {projectDetail.financials && (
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
                        <small style={{ display: "block", color: "var(--admin-ink-soft)" }}>
                          Hours (Total / Appr. Billable)
                        </small>
                        <strong>
                          {projectDetail.financials.totalHours}h /{" "}
                          {projectDetail.financials.approvedBillableHours}h
                        </strong>
                      </div>
                      <div>
                        <small style={{ display: "block", color: "var(--admin-ink-soft)" }}>
                          Budget / Remaining ({projectDetail.financials.currency})
                        </small>
                        <strong>
                          {formatMoneyCents(
                            projectDetail.financials.budgetCents,
                            projectDetail.financials.currency,
                          )}{" "}
                          /{" "}
                          {formatMoneyCents(
                            projectDetail.financials.budgetRemainingCents,
                            projectDetail.financials.currency,
                          )}
                        </strong>
                      </div>
                      <div>
                        <small style={{ display: "block", color: "var(--admin-ink-soft)" }}>
                          Invoiced / Collected
                        </small>
                        <strong>
                          {formatMoneyCents(
                            projectDetail.financials.invoicedCents,
                            projectDetail.financials.currency,
                          )}{" "}
                          /{" "}
                          {formatMoneyCents(
                            projectDetail.financials.collectedCents,
                            projectDetail.financials.currency,
                          )}
                        </strong>
                      </div>
                      <div>
                        <small style={{ display: "block", color: "var(--admin-ink-soft)" }}>
                          Approved Expenses
                        </small>
                        <strong>
                          {formatMoneyCents(
                            projectDetail.financials.approvedExpensesCents,
                            projectDetail.financials.currency,
                          )}
                        </strong>
                      </div>
                      <div>
                        <small style={{ display: "block", color: "var(--admin-ink-soft)" }}>
                          Net Cash Margin
                        </small>
                        <strong
                          style={{
                            color:
                              projectDetail.financials.marginCents >= 0 ? "#047857" : "#b91c1c",
                          }}
                        >
                          {formatMoneyCents(
                            projectDetail.financials.marginCents,
                            projectDetail.financials.currency,
                          )}
                        </strong>
                      </div>
                    </div>
                  )}

                  {editingProjectDetails && permissions?.canManage && (
                    <form
                      onSubmit={handleSaveProjectDetails}
                      style={{
                        display: "grid",
                        gap: "0.75rem",
                        padding: "0.9rem",
                        borderRadius: "10px",
                        background: "#ffffff",
                        border: "1px solid var(--admin-border-strong)",
                      }}
                    >
                      <strong style={{ fontSize: "0.86rem", color: "var(--admin-ink)" }}>
                        Update Project Health & Details
                      </strong>
                      <div className="admin-ui-grid-2">
                        <label>
                          Health
                          <select
                            aria-label="Project health"
                            value={projectDetailsForm.health}
                            onChange={(e) =>
                              setProjectDetailsForm((f) => ({
                                ...f,
                                health: e.target.value as (typeof HEALTH_OPTIONS)[number],
                              }))
                            }
                          >
                            {HEALTH_OPTIONS.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Project Manager
                          <select
                            aria-label="Project manager"
                            value={projectDetailsForm.managerUserId}
                            onChange={(e) =>
                              setProjectDetailsForm((f) => ({
                                ...f,
                                managerUserId: e.target.value,
                              }))
                            }
                          >
                            <option value="">Unassigned</option>
                            {(workspace.lookups.adminUsers ?? []).map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({u.role})
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Target Date
                          <input
                            type="date"
                            aria-label="Project target date"
                            value={projectDetailsForm.targetDate}
                            onChange={(e) =>
                              setProjectDetailsForm((f) => ({ ...f, targetDate: e.target.value }))
                            }
                          />
                        </label>
                        <label>
                          Budget ({projectDetail.project.currency})
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label="Project budget"
                            value={projectDetailsForm.budgetDollars}
                            onChange={(e) =>
                              setProjectDetailsForm((f) => ({
                                ...f,
                                budgetDollars: e.target.value,
                              }))
                            }
                          />
                        </label>
                      </div>
                      <label>
                        Description
                        <textarea
                          aria-label="Project description"
                          value={projectDetailsForm.description}
                          onChange={(e) =>
                            setProjectDetailsForm((f) => ({ ...f, description: e.target.value }))
                          }
                        />
                      </label>
                      <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                        <AdminButton
                          type="button"
                          variant="ghost"
                          onClick={() => setEditingProjectDetails(false)}
                        >
                          Cancel
                        </AdminButton>
                        <AdminButton type="submit">Save Project Details</AdminButton>
                      </div>
                    </form>
                  )}

                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Member</th>
                          <th>Role</th>
                          <th>Allocation</th>
                          {permissions?.canManage && <th>Actions</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {projectDetail.members.length === 0 ? (
                          <tr>
                            <td
                              colSpan={permissions?.canManage ? 4 : 3}
                              style={{ color: "var(--admin-ink-soft)" }}
                            >
                              No team members assigned yet.
                            </td>
                          </tr>
                        ) : (
                          projectDetail.members.map((m) => (
                            <tr key={m.id}>
                              <td>
                                {m.adminUserId
                                  ? (userNameById.get(m.adminUserId) ?? m.adminUserId)
                                  : m.personnelId
                                    ? (personnelNameById.get(m.personnelId) ?? m.personnelId)
                                    : "—"}
                              </td>
                              <td>{m.memberRole}</td>
                              <td>{m.allocationPct}%</td>
                              {permissions?.canManage && (
                                <td>
                                  <AdminButton
                                    type="button"
                                    variant="danger"
                                    onClick={() => void handleRemoveMember(m.id)}
                                    style={{
                                      minHeight: "30px",
                                      padding: "0 0.55rem",
                                      fontSize: "0.76rem",
                                    }}
                                  >
                                    Remove
                                  </AdminButton>
                                </td>
                              )}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {permissions?.canManage && (
                    <form
                      onSubmit={handleAddMember}
                      style={{
                        display: "grid",
                        gap: "0.75rem",
                        padding: "0.9rem",
                        borderRadius: "10px",
                        background: "#faf7ff",
                        border: "1px solid var(--admin-border)",
                      }}
                    >
                      <strong style={{ fontSize: "0.86rem", color: "var(--admin-ink)" }}>
                        Add Project Member
                      </strong>
                      <div className="crm-form-row-3">
                        <label>
                          Member Type
                          <select
                            value={memberForm.kind}
                            onChange={(e) =>
                              setMemberForm((f) => ({
                                ...f,
                                kind: e.target.value as "admin" | "personnel",
                              }))
                            }
                          >
                            <option value="admin">Admin Staff User</option>
                            <option value="personnel">HR Personnel</option>
                          </select>
                        </label>
                        {memberForm.kind === "admin" ? (
                          <label>
                            Staff User *
                            <select
                              required
                              value={memberForm.adminUserId}
                              onChange={(e) =>
                                setMemberForm((f) => ({ ...f, adminUserId: e.target.value }))
                              }
                            >
                              <option value="">Select user…</option>
                              {(workspace.lookups.adminUsers ?? []).map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.name} ({u.role})
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          <label>
                            Personnel *
                            <select
                              required
                              value={memberForm.personnelId}
                              onChange={(e) =>
                                setMemberForm((f) => ({ ...f, personnelId: e.target.value }))
                              }
                            >
                              <option value="">Select personnel…</option>
                              {(workspace.lookups.personnel ?? []).map((pers) => (
                                <option key={pers.application} value={pers.application}>
                                  {pers.candidateName ?? pers.application} ({pers.status})
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        <label>
                          Member Role
                          <input
                            value={memberForm.memberRole}
                            onChange={(e) =>
                              setMemberForm((f) => ({ ...f, memberRole: e.target.value }))
                            }
                            placeholder="Contributor"
                          />
                        </label>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          gap: "0.75rem",
                          alignItems: "flex-end",
                          flexWrap: "wrap",
                        }}
                      >
                        <label style={{ width: "140px" }}>
                          Allocation (%)
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={memberForm.allocationPct}
                            onChange={(e) =>
                              setMemberForm((f) => ({ ...f, allocationPct: e.target.value }))
                            }
                          />
                        </label>
                        <AdminButton type="submit">Add Member</AdminButton>
                      </div>
                    </form>
                  )}
                </div>
              </AdminSection>
            )}
          </div>
        )}

        {/* TAB 2: KANBAN BOARD */}
        {tab === "kanban" && workspace && (
          <div style={{ display: "grid", gap: "0.9rem" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.5rem",
              }}
            >
              <span style={{ fontSize: "0.85rem", color: "var(--admin-ink-soft)" }}>
                Drag task cards across columns or use the card status selector.
              </span>
              {permissions?.canWrite && (
                <AdminButton type="button" onClick={() => setShowNewTask((v) => !v)}>
                  <Plus size={15} /> New Task
                </AdminButton>
              )}
            </div>

            {showNewTask && permissions?.canWrite && (
              <TaskCreateForm
                projects={workspace.projects}
                milestones={taskProjectMilestones}
                parentTasks={taskProjectParents}
                users={workspace.lookups.adminUsers}
                selectedProjectId={selectedProjectId}
                taskForm={taskForm}
                setTaskForm={setTaskForm}
                onSubmit={handleCreateTask}
                onCancel={() => setShowNewTask(false)}
              />
            )}

            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              <div className="crm-kanban-board">
                {TASK_STATUSES.map((status) => (
                  <KanbanColumn key={status} status={status} count={tasksByStatus[status].length}>
                    {tasksByStatus[status].map((task) => (
                      <KanbanTaskCard
                        key={task.id}
                        task={task}
                        canWrite={Boolean(permissions?.canWrite)}
                        onStatusChange={(t, next) => void handleTaskStatusChange(t, next)}
                        onEdit={openEditTask}
                      />
                    ))}
                    {tasksByStatus[status].length === 0 && (
                      <div
                        style={{
                          padding: "1rem 0.5rem",
                          textAlign: "center",
                          fontSize: "0.78rem",
                          color: "var(--admin-ink-soft)",
                        }}
                      >
                        No tasks
                      </div>
                    )}
                  </KanbanColumn>
                ))}
              </div>
              <DragOverlay>
                {activeDragTask ? (
                  <div
                    style={{
                      background: "#ffffff",
                      border: "1.5px solid #6d28d9",
                      borderRadius: "10px",
                      padding: "0.7rem",
                      boxShadow: "0 14px 28px rgba(46, 16, 101, 0.18)",
                      width: "240px",
                    }}
                  >
                    <strong style={{ fontSize: "0.85rem", color: "var(--admin-ink)" }}>
                      {activeDragTask.title}
                    </strong>
                    <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                      {activeDragTask.projectReferenceCode}
                    </div>
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          </div>
        )}

        {/* TAB 3: TASKS */}
        {tab === "tasks" && workspace && (
          <div style={{ display: "grid", gap: "0.9rem" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.5rem",
              }}
            >
              <span style={{ fontSize: "0.85rem", color: "var(--admin-ink-soft)" }}>
                {workspace.tasks.length} task(s) in current scope
              </span>
              {permissions?.canWrite && (
                <AdminButton type="button" onClick={() => setShowNewTask((v) => !v)}>
                  <Plus size={15} /> New Task
                </AdminButton>
              )}
            </div>

            {showNewTask && permissions?.canWrite && (
              <TaskCreateForm
                projects={workspace.projects}
                milestones={taskProjectMilestones}
                parentTasks={taskProjectParents}
                users={workspace.lookups.adminUsers}
                selectedProjectId={selectedProjectId}
                taskForm={taskForm}
                setTaskForm={setTaskForm}
                onSubmit={handleCreateTask}
                onCancel={() => setShowNewTask(false)}
              />
            )}

            {workspace.tasks.length === 0 ? (
              <AdminEmptyState
                title="No project tasks yet"
                description="Create a task for a project to track assignments, deadlines, and progress."
              />
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Project</th>
                      <th>Milestone</th>
                      <th>Assignee</th>
                      <th>Priority</th>
                      <th>Due</th>
                      <th>Est / Actual</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workspace.tasks.map((t) => (
                      <tr key={t.id}>
                        <td>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "0.4rem",
                              flexWrap: "wrap",
                            }}
                          >
                            <strong style={{ color: "var(--admin-ink)" }}>{t.title}</strong>
                            {t.parentTaskId && (
                              <AdminStatusBadge tone="default">
                                Subtask of {taskTitleById.get(t.parentTaskId) ?? t.parentTaskId}
                              </AdminStatusBadge>
                            )}
                          </div>
                        </td>
                        <td>
                          {t.projectReferenceCode} · {t.projectName}
                        </td>
                        <td>{t.milestoneTitle ?? "—"}</td>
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
                        <td>{t.dueDate || "—"}</td>
                        <td>
                          {t.estimatedMinutes}m / {t.actualMinutes}m
                        </td>
                        <td>
                          {permissions?.canWrite ? (
                            <select
                              aria-label={`Task status for ${t.title}`}
                              value={t.status}
                              onChange={(e) =>
                                void handleTaskStatusChange(t, e.target.value as TaskStatus)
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
                          {permissions?.canWrite ? (
                            <AdminButton
                              type="button"
                              variant="secondary"
                              onClick={() => openEditTask(t)}
                              style={{
                                minHeight: "32px",
                                padding: "0 0.65rem",
                                fontSize: "0.78rem",
                              }}
                            >
                              Edit
                            </AdminButton>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: MILESTONES */}
        {tab === "milestones" && workspace && (
          <div style={{ display: "grid", gap: "0.9rem" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.5rem",
              }}
            >
              <span style={{ fontSize: "0.85rem", color: "var(--admin-ink-soft)" }}>
                {workspace.milestones.length} milestone(s)
              </span>
              {permissions?.canWrite && (
                <AdminButton type="button" onClick={() => setShowNewMilestone((v) => !v)}>
                  <Plus size={15} /> New Milestone
                </AdminButton>
              )}
            </div>

            {showNewMilestone && permissions?.canWrite && (
              <form
                onSubmit={handleCreateMilestone}
                style={{
                  padding: "1rem",
                  borderRadius: "10px",
                  background: "#faf7ff",
                  border: "1px solid var(--admin-border)",
                  display: "grid",
                  gap: "0.75rem",
                }}
              >
                <div className="admin-ui-grid-2">
                  <label>
                    Project *
                    <select
                      required
                      value={milestoneForm.projectId || selectedProjectId}
                      onChange={(e) =>
                        setMilestoneForm((f) => ({ ...f, projectId: e.target.value }))
                      }
                    >
                      <option value="">Select project…</option>
                      {workspace.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.referenceCode} — {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Milestone Title *
                    <input
                      required
                      value={milestoneForm.title}
                      onChange={(e) => setMilestoneForm((f) => ({ ...f, title: e.target.value }))}
                      placeholder="Architecture Sign-Off"
                    />
                  </label>
                  <label>
                    Due Date
                    <input
                      type="date"
                      value={milestoneForm.dueDate}
                      onChange={(e) => setMilestoneForm((f) => ({ ...f, dueDate: e.target.value }))}
                    />
                  </label>
                </div>
                <label>
                  Description
                  <textarea
                    value={milestoneForm.description}
                    onChange={(e) =>
                      setMilestoneForm((f) => ({ ...f, description: e.target.value }))
                    }
                  />
                </label>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                  <AdminButton
                    type="button"
                    variant="ghost"
                    onClick={() => setShowNewMilestone(false)}
                  >
                    Cancel
                  </AdminButton>
                  <AdminButton type="submit">Create Milestone</AdminButton>
                </div>
              </form>
            )}

            {workspace.milestones.length === 0 ? (
              <AdminEmptyState
                title="No milestones yet"
                description="Add delivery milestones to track major checkpoints across projects."
              />
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Project</th>
                      <th>Milestone</th>
                      <th>Due Date</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workspace.milestones.map((m) => (
                      <tr key={m.id}>
                        <td>
                          {m.projectReferenceCode} · {m.projectName}
                        </td>
                        <td>
                          <strong style={{ color: "var(--admin-ink)" }}>{m.title}</strong>
                          {m.description && (
                            <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
                              {m.description}
                            </div>
                          )}
                        </td>
                        <td>{m.dueDate || "—"}</td>
                        <td>
                          {permissions?.canWrite ? (
                            <select
                              aria-label={`Milestone status for ${m.title}`}
                              value={m.status}
                              onChange={(e) =>
                                void handleMilestoneStatusChange(
                                  m.id,
                                  e.target.value as (typeof MILESTONE_STATUSES)[number],
                                )
                              }
                              style={{ minHeight: "34px", fontSize: "0.8rem" }}
                            >
                              {MILESTONE_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <AdminStatusBadge tone={statusTone(m.status)}>
                              {m.status}
                            </AdminStatusBadge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: TIME TRACKING */}
        {tab === "time" && workspace && (
          <div style={{ display: "grid", gap: "0.9rem" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.5rem",
              }}
            >
              <span style={{ fontSize: "0.85rem", color: "var(--admin-ink-soft)" }}>
                {workspace.timeEntries.length} time log(s)
              </span>
              {permissions?.canLogTime && (
                <AdminButton type="button" onClick={() => setShowLogTime((v) => !v)}>
                  <Plus size={15} /> Log Time
                </AdminButton>
              )}
            </div>

            {showLogTime && permissions?.canLogTime && (
              <form
                onSubmit={handleLogTime}
                style={{
                  padding: "1rem",
                  borderRadius: "10px",
                  background: "#faf7ff",
                  border: "1px solid var(--admin-border)",
                  display: "grid",
                  gap: "0.75rem",
                }}
              >
                <div className="admin-ui-grid-2">
                  <label>
                    Project *
                    <select
                      required
                      value={timeForm.projectId || selectedProjectId}
                      onChange={(e) =>
                        setTimeForm((f) => ({ ...f, projectId: e.target.value, taskId: "" }))
                      }
                    >
                      <option value="">Select project…</option>
                      {workspace.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.referenceCode} — {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Task (Optional)
                    <select
                      value={timeForm.taskId}
                      onChange={(e) => setTimeForm((f) => ({ ...f, taskId: e.target.value }))}
                    >
                      <option value="">General Project Time</option>
                      {timeProjectTasks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Work Date *
                    <input
                      type="date"
                      required
                      value={timeForm.workDate}
                      onChange={(e) => setTimeForm((f) => ({ ...f, workDate: e.target.value }))}
                    />
                  </label>
                  <label>
                    Duration (Minutes) *
                    <input
                      type="number"
                      min="1"
                      max="1440"
                      required
                      value={timeForm.durationMinutes}
                      onChange={(e) =>
                        setTimeForm((f) => ({ ...f, durationMinutes: e.target.value }))
                      }
                    />
                  </label>
                </div>
                <label>
                  <input
                    type="checkbox"
                    checked={timeForm.isBillable}
                    onChange={(e) => setTimeForm((f) => ({ ...f, isBillable: e.target.checked }))}
                  />
                  Billable to client
                </label>
                <label>
                  Work Summary
                  <textarea
                    value={timeForm.description}
                    onChange={(e) => setTimeForm((f) => ({ ...f, description: e.target.value }))}
                    placeholder="What was completed during this session?"
                  />
                </label>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                  <AdminButton type="button" variant="ghost" onClick={() => setShowLogTime(false)}>
                    Cancel
                  </AdminButton>
                  <AdminButton type="submit">Save Time Entry</AdminButton>
                </div>
              </form>
            )}

            {workspace.timeEntries.length === 0 ? (
              <AdminEmptyState
                title="No time entries logged"
                description="Log billable or internal time against projects and tasks."
              />
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Project</th>
                      <th>Task</th>
                      <th>Team Member</th>
                      <th>Duration</th>
                      <th>Billable</th>
                      <th>Status</th>
                      <th>Approval</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workspace.timeEntries.map((te) => (
                      <tr key={te.id}>
                        <td>{te.workDate}</td>
                        <td>
                          {te.projectReferenceCode} · {te.projectName}
                        </td>
                        <td>{te.taskTitle ?? "—"}</td>
                        <td>{te.userName ?? te.userEmail ?? "—"}</td>
                        <td>
                          <strong>{te.durationMinutes}m</strong> (
                          {(te.durationMinutes / 60).toFixed(2)}h)
                        </td>
                        <td>{te.isBillable ? "Billable" : "Non-billable"}</td>
                        <td>
                          <AdminStatusBadge tone={statusTone(te.status)}>
                            {te.status}
                          </AdminStatusBadge>
                        </td>
                        <td>
                          {permissions?.canApproveTime && te.status === "Pending" ? (
                            <div style={{ display: "flex", gap: "0.35rem" }}>
                              <AdminButton
                                type="button"
                                variant="secondary"
                                onClick={() => void handleApproveTime(te.id, "Approved")}
                                style={{
                                  minHeight: "30px",
                                  padding: "0 0.55rem",
                                  fontSize: "0.76rem",
                                }}
                              >
                                <CheckCircle2 size={13} /> Approve
                              </AdminButton>
                              <AdminButton
                                type="button"
                                variant="danger"
                                onClick={() => void handleApproveTime(te.id, "Rejected")}
                                style={{
                                  minHeight: "30px",
                                  padding: "0 0.55rem",
                                  fontSize: "0.76rem",
                                }}
                              >
                                Reject
                              </AdminButton>
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 6: DELIVERABLES */}
        {tab === "deliverables" && workspace && (
          <div style={{ display: "grid", gap: "0.9rem" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.5rem",
              }}
            >
              <span style={{ fontSize: "0.85rem", color: "var(--admin-ink-soft)" }}>
                {workspace.deliverables.length} deliverable(s)
              </span>
              {permissions?.canWrite && (
                <AdminButton type="button" onClick={() => setShowNewDeliverable((v) => !v)}>
                  <Plus size={15} /> New Deliverable
                </AdminButton>
              )}
            </div>

            {showNewDeliverable && permissions?.canWrite && (
              <form
                onSubmit={handleCreateDeliverable}
                style={{
                  padding: "1rem",
                  borderRadius: "10px",
                  background: "#faf7ff",
                  border: "1px solid var(--admin-border)",
                  display: "grid",
                  gap: "0.75rem",
                }}
              >
                <div className="admin-ui-grid-2">
                  <label>
                    Project *
                    <select
                      required
                      value={deliverableForm.projectId || selectedProjectId}
                      onChange={(e) =>
                        setDeliverableForm((f) => ({
                          ...f,
                          projectId: e.target.value,
                          milestoneId: "",
                        }))
                      }
                    >
                      <option value="">Select project…</option>
                      {workspace.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.referenceCode} — {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Milestone (Optional)
                    <select
                      value={deliverableForm.milestoneId}
                      onChange={(e) =>
                        setDeliverableForm((f) => ({ ...f, milestoneId: e.target.value }))
                      }
                    >
                      <option value="">None</option>
                      {deliverableMilestones.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Title *
                    <input
                      required
                      value={deliverableForm.title}
                      onChange={(e) => setDeliverableForm((f) => ({ ...f, title: e.target.value }))}
                      placeholder="Database Schema & Cutover Runbook"
                    />
                  </label>
                  <label>
                    Version Label
                    <input
                      value={deliverableForm.versionLabel}
                      onChange={(e) =>
                        setDeliverableForm((f) => ({ ...f, versionLabel: e.target.value }))
                      }
                      placeholder="v1.0"
                    />
                  </label>
                </div>
                <label>
                  <input
                    type="checkbox"
                    checked={deliverableForm.clientVisible}
                    onChange={(e) =>
                      setDeliverableForm((f) => ({ ...f, clientVisible: e.target.checked }))
                    }
                  />
                  Visible in Client Portal
                </label>
                <label>
                  Description
                  <textarea
                    value={deliverableForm.description}
                    onChange={(e) =>
                      setDeliverableForm((f) => ({ ...f, description: e.target.value }))
                    }
                  />
                </label>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                  <AdminButton
                    type="button"
                    variant="ghost"
                    onClick={() => setShowNewDeliverable(false)}
                  >
                    Cancel
                  </AdminButton>
                  <AdminButton type="submit">Create Deliverable</AdminButton>
                </div>
              </form>
            )}

            {workspace.deliverables.length === 0 ? (
              <AdminEmptyState
                title="No deliverables yet"
                description="Track project artifacts and control Client Portal visibility."
              />
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Project</th>
                      <th>Deliverable</th>
                      <th>Milestone</th>
                      <th>Portal Visibility</th>
                      <th>Status</th>
                      <th>Feedback</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workspace.deliverables.map((d) => (
                      <tr key={d.id}>
                        <td>
                          {d.projectReferenceCode} · {d.projectName}
                        </td>
                        <td>
                          <strong style={{ color: "var(--admin-ink)" }}>{d.title}</strong>{" "}
                          <span style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                            ({d.versionLabel})
                          </span>
                        </td>
                        <td>{d.milestoneTitle ?? "—"}</td>
                        <td>
                          {permissions?.canManage ? (
                            <AdminButton
                              type="button"
                              variant={d.clientVisible ? "primary" : "secondary"}
                              onClick={() =>
                                void handleUpdateDeliverable(d.id, {
                                  clientVisible: !d.clientVisible,
                                })
                              }
                              style={{
                                minHeight: "32px",
                                padding: "0 0.65rem",
                                fontSize: "0.78rem",
                              }}
                            >
                              {d.clientVisible ? (
                                <>
                                  <Eye size={13} /> Client Visible
                                </>
                              ) : (
                                <>
                                  <EyeOff size={13} /> Internal Only
                                </>
                              )}
                            </AdminButton>
                          ) : (
                            <AdminStatusBadge tone={d.clientVisible ? "success" : "default"}>
                              {d.clientVisible ? "Client Visible" : "Internal"}
                            </AdminStatusBadge>
                          )}
                        </td>
                        <td>
                          {permissions?.canManage ? (
                            <select
                              aria-label={`Deliverable status for ${d.title}`}
                              value={d.status}
                              onChange={(e) =>
                                void handleUpdateDeliverable(d.id, {
                                  status: e.target.value as (typeof DELIVERABLE_STATUSES)[number],
                                })
                              }
                              style={{ minHeight: "34px", fontSize: "0.8rem" }}
                            >
                              {DELIVERABLE_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <AdminStatusBadge tone={statusTone(d.status)}>
                              {d.status}
                            </AdminStatusBadge>
                          )}
                        </td>
                        <td>
                          {permissions?.canManage ? (
                            <div style={{ display: "flex", gap: "0.35rem", alignItems: "center" }}>
                              <input
                                aria-label={`Feedback for ${d.title}`}
                                value={deliverableFeedbacks[d.id] ?? ""}
                                onChange={(e) =>
                                  setDeliverableFeedbacks((prev) => ({
                                    ...prev,
                                    [d.id]: e.target.value,
                                  }))
                                }
                                placeholder="Reviewer notes…"
                                style={{ minHeight: "34px", fontSize: "0.8rem", minWidth: "150px" }}
                              />
                              <AdminButton
                                type="button"
                                variant="secondary"
                                onClick={() =>
                                  void handleUpdateDeliverable(d.id, {
                                    feedback: deliverableFeedbacks[d.id] ?? "",
                                  })
                                }
                                style={{
                                  minHeight: "34px",
                                  padding: "0 0.6rem",
                                  fontSize: "0.78rem",
                                }}
                              >
                                Save
                              </AdminButton>
                            </div>
                          ) : (
                            <span>{d.feedback || "—"}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </AdminCard>

      {/* Edit Task Panel */}
      {editingTask && permissions?.canWrite && (
        <AdminSection title={`Edit Task — ${editingTask.title}`}>
          <form onSubmit={handleSaveEditTask} style={{ display: "grid", gap: "0.8rem" }}>
            <div className="admin-ui-grid-2">
              <label>
                Title *
                <input
                  required
                  value={editTaskForm.title}
                  onChange={(e) => setEditTaskForm((f) => ({ ...f, title: e.target.value }))}
                />
              </label>
              <label>
                Status
                <select
                  value={editTaskForm.status}
                  onChange={(e) =>
                    setEditTaskForm((f) => ({ ...f, status: e.target.value as TaskStatus }))
                  }
                >
                  {TASK_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Priority
                <select
                  value={editTaskForm.priority}
                  onChange={(e) =>
                    setEditTaskForm((f) => ({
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
              <label>
                Assignee
                <select
                  value={editTaskForm.assignedUserId}
                  onChange={(e) =>
                    setEditTaskForm((f) => ({ ...f, assignedUserId: e.target.value }))
                  }
                >
                  <option value="">Unassigned</option>
                  {(workspace?.lookups.adminUsers ?? []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Milestone
                <select
                  value={editTaskForm.milestoneId}
                  onChange={(e) => setEditTaskForm((f) => ({ ...f, milestoneId: e.target.value }))}
                >
                  <option value="">None</option>
                  {editTaskMilestones.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Parent Task (Subtask)
                <select
                  value={editTaskForm.parentTaskId}
                  onChange={(e) => setEditTaskForm((f) => ({ ...f, parentTaskId: e.target.value }))}
                >
                  <option value="">None (Top-level task)</option>
                  {editTaskParents.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Due Date
                <input
                  type="date"
                  value={editTaskForm.dueDate}
                  onChange={(e) => setEditTaskForm((f) => ({ ...f, dueDate: e.target.value }))}
                />
              </label>
              <label>
                Estimated Minutes
                <input
                  type="number"
                  min="0"
                  value={editTaskForm.estimatedMinutes}
                  onChange={(e) =>
                    setEditTaskForm((f) => ({ ...f, estimatedMinutes: e.target.value }))
                  }
                />
              </label>
            </div>
            <label>
              Description
              <textarea
                value={editTaskForm.description}
                onChange={(e) => setEditTaskForm((f) => ({ ...f, description: e.target.value }))}
              />
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              <AdminButton type="button" variant="ghost" onClick={() => setEditingTask(null)}>
                Cancel
              </AdminButton>
              <AdminButton type="submit">Save Task Changes</AdminButton>
            </div>
          </form>
        </AdminSection>
      )}
    </AdminPage>
  );
}

function TaskCreateForm({
  projects,
  milestones,
  parentTasks,
  users,
  selectedProjectId,
  taskForm,
  setTaskForm,
  onSubmit,
  onCancel,
}: {
  projects: WorkspaceData["projects"];
  milestones: WorkspaceData["milestones"];
  parentTasks: WorkspaceData["tasks"];
  users: WorkspaceData["lookups"]["adminUsers"];
  selectedProjectId: string;
  taskForm: {
    projectId: string;
    milestoneId: string;
    parentTaskId: string;
    title: string;
    description: string;
    priority: (typeof PRIORITIES)[number];
    assignedUserId: string;
    dueDate: string;
    estimatedMinutes: string;
  };
  setTaskForm: React.Dispatch<
    React.SetStateAction<{
      projectId: string;
      milestoneId: string;
      parentTaskId: string;
      title: string;
      description: string;
      priority: (typeof PRIORITIES)[number];
      assignedUserId: string;
      dueDate: string;
      estimatedMinutes: string;
    }>
  >;
  onSubmit: (e: FormEvent) => void;
  onCancel: () => void;
}) {
  return (
    <form
      onSubmit={onSubmit}
      style={{
        padding: "1rem",
        borderRadius: "10px",
        background: "#faf7ff",
        border: "1px solid var(--admin-border)",
        display: "grid",
        gap: "0.75rem",
      }}
    >
      <div className="admin-ui-grid-2">
        <label>
          Project *
          <select
            required
            value={taskForm.projectId || selectedProjectId}
            onChange={(e) =>
              setTaskForm((f) => ({
                ...f,
                projectId: e.target.value,
                milestoneId: "",
                parentTaskId: "",
              }))
            }
          >
            <option value="">Select project…</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.referenceCode} — {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Task Title *
          <input
            required
            value={taskForm.title}
            onChange={(e) => setTaskForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="Configure database replication"
          />
        </label>
        <label>
          Milestone
          <select
            value={taskForm.milestoneId}
            onChange={(e) => setTaskForm((f) => ({ ...f, milestoneId: e.target.value }))}
          >
            <option value="">None</option>
            {milestones.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Parent Task (Optional Subtask)
          <select
            value={taskForm.parentTaskId}
            onChange={(e) => setTaskForm((f) => ({ ...f, parentTaskId: e.target.value }))}
          >
            <option value="">None (Top-level task)</option>
            {parentTasks.map((pt) => (
              <option key={pt.id} value={pt.id}>
                {pt.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Assignee
          <select
            value={taskForm.assignedUserId}
            onChange={(e) => setTaskForm((f) => ({ ...f, assignedUserId: e.target.value }))}
          >
            <option value="">Unassigned</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select
            value={taskForm.priority}
            onChange={(e) =>
              setTaskForm((f) => ({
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
        <label>
          Due Date
          <input
            type="date"
            value={taskForm.dueDate}
            onChange={(e) => setTaskForm((f) => ({ ...f, dueDate: e.target.value }))}
          />
        </label>
        <label>
          Estimated Minutes
          <input
            type="number"
            min="0"
            value={taskForm.estimatedMinutes}
            onChange={(e) => setTaskForm((f) => ({ ...f, estimatedMinutes: e.target.value }))}
          />
        </label>
      </div>
      <label>
        Description
        <textarea
          value={taskForm.description}
          onChange={(e) => setTaskForm((f) => ({ ...f, description: e.target.value }))}
        />
      </label>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
        <AdminButton type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </AdminButton>
        <AdminButton type="submit">Create Task</AdminButton>
      </div>
    </form>
  );
}

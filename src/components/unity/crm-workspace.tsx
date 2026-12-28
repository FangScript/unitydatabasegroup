import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "@tanstack/react-router";
import * as Dialog from "@radix-ui/react-dialog";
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
  Archive,
  BarChart3,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  GitMerge,
  Kanban,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Search,
  Settings,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  addCrmLeadNoteFn,
  archiveOpportunityFn,
  bulkUpdateLeadsFn,
  convertLeadToClientFn,
  createClientFn,
  createContactFn,
  createCrmActivityFn,
  createCrmTaskFn,
  createLeadFn,
  createOpportunityFromLeadFn,
  createOrganizationFn,
  exportFilteredLeadsCsvFn,
  exportOpportunitiesCsvFn,
  findDuplicateLeadsFn,
  getClientDetailFn,
  getCrmOverviewFn,
  getCrmReportsFn,
  getCrmSettingsFn,
  listActivitiesPageFn,
  listClientsPageFn,
  listContactsPageFn,
  listLeadsPageFn,
  listOpportunitiesPageFn,
  listOrganizationsPageFn,
  listPipelineOpportunitiesFn,
  mergeDuplicateLeadsFn,
  saveCrmSettingsFn,
  toggleTaskCompleteFn,
  transitionOpportunityStageFn,
  updateClientFn,
  updateContactFn,
  updateLeadFn,
  updateOpportunityFn,
  updateOrganizationFn,
} from "@/lib/crm-admin";
import {
  CRM_ACTIVITY_TYPES,
  CRM_CURRENCIES,
  CRM_DIVISIONS,
  CRM_ENTITY_TYPES,
  CRM_LEAD_PRIORITIES,
  CRM_LEAD_STATUSES,
  CRM_PIPELINE_STAGES,
  CRM_TASK_TYPES,
  DEFAULT_CRM_SETTINGS,
  computeWeightedPipelineCents,
  formatMoneyCents,
  type CrmClientDto,
  type CrmContactDto,
  type CrmCurrency,
  type CrmLeadDto,
  type CrmLeadPriority,
  type CrmLeadStatus,
  type CrmOpportunityDto,
  type CrmOrganizationDto,
  type CrmReportsData,
  type CrmSettingsConfig,
  type CrmTaskDto,
  type CrmUnifiedActivityDto,
  type PaginatedResult,
} from "@/lib/crm-types";
import {
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminPage,
  AdminPageHeader,
  AdminSection,
  AdminStatusBadge,
} from "./admin-ui";
import { ProposalsManager } from "./proposals-manager";

export type CrmTab =
  | "overview"
  | "inbox"
  | "pipeline"
  | "opportunities"
  | "companies"
  | "tasks"
  | "clients"
  | "reports"
  | "settings"
  | "proposals";

type OverviewState = Awaited<ReturnType<typeof getCrmOverviewFn>>;
type DuplicateGroup = Awaited<ReturnType<typeof findDuplicateLeadsFn>>["groups"][number];
type ClientDetailState = Awaited<ReturnType<typeof getClientDetailFn>>;

const ALL_TABS: ReadonlySet<string> = new Set<CrmTab>([
  "overview",
  "inbox",
  "pipeline",
  "opportunities",
  "companies",
  "tasks",
  "clients",
  "reports",
  "settings",
  "proposals",
]);

function normalizeCrmTab(val?: string | null): CrmTab | null {
  if (!val) return null;
  if (val === "organizations" || val === "contacts") return "companies";
  if (val === "activities") return "tasks";
  return ALL_TABS.has(val) ? (val as CrmTab) : null;
}

function readUrlSearchParam(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return new URLSearchParams(window.location.search).get(key);
  } catch {
    return null;
  }
}

function writeUrlSearchParams(
  tab: CrmTab,
  opportunityId?: string | null,
  clientId?: string | null,
) {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    if (opportunityId) url.searchParams.set("opportunityId", opportunityId);
    else url.searchParams.delete("opportunityId");
    if (clientId) url.searchParams.set("clientId", clientId);
    else url.searchParams.delete("clientId");
    window.history.replaceState({}, "", url.toString());
  } catch {
    // ignore history errors in non-browser contexts
  }
}

function downloadCsvFile(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function isConflictError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /concurrent .* conflict|expected v\d+|reload before/i.test(msg);
}

function PaginationBar({
  page,
  totalPages,
  total,
  pageSize,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
}) {
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "0.75rem",
        flexWrap: "wrap",
        marginTop: "0.85rem",
        fontSize: "0.82rem",
        color: "var(--admin-ink-soft)",
      }}
    >
      <span>
        Showing <strong>{start}</strong>–<strong>{end}</strong> of <strong>{total}</strong>
      </span>
      <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
        <AdminButton
          type="button"
          variant="secondary"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft size={14} /> Prev
        </AdminButton>
        <span>
          Page {page} of {Math.max(1, totalPages)}
        </span>
        <AdminButton
          type="button"
          variant="secondary"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          Next <ChevronRight size={14} />
        </AdminButton>
      </div>
    </div>
  );
}

function ConflictBanner({
  message,
  onReload,
  onDismiss,
}: {
  message: string;
  onReload: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      role="alert"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "0.75rem",
        flexWrap: "wrap",
        padding: "0.75rem 1rem",
        borderRadius: "10px",
        background: "#fef2f2",
        border: "1px solid #fecaca",
        color: "#991b1b",
        fontSize: "0.85rem",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
        <AlertTriangle size={16} />
        <span>{message}</span>
      </div>
      <div style={{ display: "flex", gap: "0.5rem" }}>
        <AdminButton type="button" variant="secondary" onClick={onReload}>
          <RefreshCw size={13} /> Reload Latest
        </AdminButton>
        <AdminButton type="button" variant="ghost" onClick={onDismiss}>
          Dismiss
        </AdminButton>
      </div>
    </div>
  );
}

function KanbanStageColumn({
  stage,
  children,
  count,
  totalValueLabel,
}: {
  stage: string;
  children: ReactNode;
  count: number;
  totalValueLabel: string | null;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <div
      ref={setNodeRef}
      data-stage-column={stage}
      style={{
        minWidth: "255px",
        flex: "0 0 255px",
        background: isOver ? "#ede9fe" : "#f8f5fc",
        border: isOver ? "2px solid #6d28d9" : "1px solid var(--admin-border)",
        borderRadius: "10px",
        padding: "0.7rem",
        display: "grid",
        gap: "0.55rem",
        alignContent: "start",
        transition: "background 120ms ease, border-color 120ms ease",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <strong style={{ fontSize: "0.82rem", color: "#2e1065", display: "block" }}>
            {stage}
          </strong>
          {totalValueLabel && (
            <span style={{ fontSize: "0.72rem", color: "var(--admin-ink-soft)" }}>
              {totalValueLabel}
            </span>
          )}
        </div>
        <AdminStatusBadge>{count}</AdminStatusBadge>
      </div>
      {children}
    </div>
  );
}

function KanbanOpportunityCard({
  opp,
  canViewValues,
  canManageOpportunities,
  onSelect,
  onStageChange,
}: {
  opp: CrmOpportunityDto;
  canViewValues: boolean;
  canManageOpportunities: boolean;
  onSelect: (opp: CrmOpportunityDto) => void;
  onStageChange: (oppId: string, toStage: string, version: number) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: opp.id,
    disabled: !canManageOpportunities,
    data: { opp },
  });

  const style = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.55 : 1,
    background: "#ffffff",
    border:
      opp.isCloseDateOverdue || opp.overdueTaskCount > 0
        ? "1px solid #fca5a5"
        : "1px solid var(--admin-border)",
    borderRadius: "8px",
    padding: "0.65rem",
    display: "grid",
    gap: "0.4rem",
    fontSize: "0.8rem",
  };

  return (
    <div ref={setNodeRef} style={style}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "0.35rem",
        }}
      >
        <button
          type="button"
          className="btn-ghost"
          onClick={() => onSelect(opp)}
          style={{
            padding: 0,
            textAlign: "left",
            fontWeight: 700,
            color: "#1e1233",
            background: "transparent",
          }}
        >
          {opp.title}
        </button>
        {canManageOpportunities && (
          <button
            type="button"
            aria-label={`Drag ${opp.title}`}
            title="Drag to move stage"
            className="btn-ghost"
            style={{ cursor: "grab", padding: "0.15rem 0.3rem", fontSize: "0.72rem" }}
            {...listeners}
            {...attributes}
          >
            ⋮⋮
          </button>
        )}
      </div>

      <span style={{ color: "var(--admin-ink-soft)" }}>
        {opp.organizationName || opp.leadName || opp.serviceDivision || "General"}
      </span>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <strong style={{ color: canViewValues ? "#5b21b6" : "var(--admin-ink-soft)" }}>
          {canViewValues ? formatMoneyCents(opp.valueCents, opp.currency) : "Restricted"}
        </strong>
        <span style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
          {opp.probability}%
        </span>
      </div>

      {(opp.expectedCloseDate || opp.overdueTaskCount > 0 || opp.isCloseDateOverdue) && (
        <div style={{ display: "flex", gap: "0.3rem", flexWrap: "wrap", alignItems: "center" }}>
          {opp.expectedCloseDate && (
            <AdminStatusBadge tone={opp.isCloseDateOverdue ? "danger" : "default"}>
              Close: {opp.expectedCloseDate}
            </AdminStatusBadge>
          )}
          {opp.overdueTaskCount > 0 && (
            <AdminStatusBadge tone="danger">{opp.overdueTaskCount} Overdue</AdminStatusBadge>
          )}
        </div>
      )}

      {canManageOpportunities && (
        <select
          aria-label={`Stage for ${opp.title}`}
          value={opp.stage}
          onChange={(e) => onStageChange(opp.id, e.target.value, opp.version)}
        >
          {CRM_PIPELINE_STAGES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

export function CrmWorkspace({
  inboxSlot: _inboxSlot,
  proposalsSlot,
  initialTab,
  initialOpportunityId,
  initialClientId,
}: {
  inboxSlot?: ReactNode;
  proposalsSlot?: ReactNode;
  initialTab?: string | undefined;
  initialOpportunityId?: string | undefined;
  initialClientId?: string | undefined;
}) {
  const router = useRouter({ warn: false });
  const [tab, setTab] = useState<CrmTab>(() => {
    const normalizedProp = normalizeCrmTab(initialTab);
    if (normalizedProp) return normalizedProp;
    const param = normalizeCrmTab(readUrlSearchParam("tab"));
    return param ?? "overview";
  });
  const [selectedProposalOppId, setSelectedProposalOppId] = useState<string | null>(
    () => initialOpportunityId ?? readUrlSearchParam("opportunityId"),
  );
  const [selectedProposalClientId, setSelectedProposalClientId] = useState<string | null>(
    () => initialClientId ?? readUrlSearchParam("clientId"),
  );
  const [proposalPrefillSeq, setProposalPrefillSeq] = useState(0);

  const [overview, setOverview] = useState<OverviewState | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);

  // Lead Inbox paginated state
  const [leadsPage, setLeadsPage] = useState<PaginatedResult<CrmLeadDto> | null>(null);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadQuery, setLeadQuery] = useState("");
  const [leadStatus, setLeadStatus] = useState("All");
  const [leadPriority, setLeadPriority] = useState("All");
  const [leadDivision, setLeadDivision] = useState("All");
  const [leadAssignee, setLeadAssignee] = useState("All");
  const [leadDateFrom, setLeadDateFrom] = useState("");
  const [leadDateTo, setLeadDateTo] = useState("");
  const [leadTag, setLeadTag] = useState("");
  const [leadIncludeArchived, setLeadIncludeArchived] = useState(false);
  const [leadPageNum, setLeadPageNum] = useState(1);
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [bulkStatusVal, setBulkStatusVal] = useState<CrmLeadStatus>("Contacted");
  const [bulkAssigneeVal, setBulkAssigneeVal] = useState<string>("");
  const [bulkTagVal, setBulkTagVal] = useState("");

  // Create Lead modal
  const [createLeadOpen, setCreateLeadOpen] = useState(false);
  const [newLeadForm, setNewLeadForm] = useState({
    name: "",
    email: "",
    company: "",
    phoneOrRole: "",
    serviceDivision: CRM_DIVISIONS[0] as string,
    serviceInterest: "",
    priority: "Medium" as CrmLeadPriority,
    budgetDollars: "",
    currency: "USD" as CrmCurrency,
    tags: "",
    message: "",
  });

  // Active Lead Drawer
  const [activeLead, setActiveLead] = useState<CrmLeadDto | null>(null);
  const [leadEditForm, setLeadEditForm] = useState({
    name: "",
    company: "",
    email: "",
    phoneOrRole: "",
    serviceInterest: "",
    serviceDivision: "",
    status: "New" as CrmLeadStatus,
    priority: "Medium" as CrmLeadPriority,
    assignedUserId: "",
    jobTitle: "",
    country: "",
    website: "",
    budgetDollars: "",
    currency: "USD" as CrmCurrency,
    tagsText: "",
    nextFollowUpAt: "",
    message: "",
  });
  const [leadNoteInput, setLeadNoteInput] = useState("");
  const [leadTimeline, setLeadTimeline] = useState<CrmUnifiedActivityDto[]>([]);

  // Duplicate merge modal
  const [mergeOpen, setMergeOpen] = useState(false);
  const [dupGroups, setDupGroups] = useState<DuplicateGroup[]>([]);
  const [dupLoading, setDupLoading] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [mergeSourceId, setMergeSourceId] = useState("");

  // Pipeline state
  const [pipelineOpps, setPipelineOpps] = useState<CrmOpportunityDto[]>([]);
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [pipelineQuery, setPipelineQuery] = useState("");
  const [pipelineDivision, setPipelineDivision] = useState("All");
  const [pipelineOwner, setPipelineOwner] = useState("All");
  const [activeDragOpp, setActiveDragOpp] = useState<CrmOpportunityDto | null>(null);

  // Opportunities paginated state
  const [oppsPage, setOppsPage] = useState<PaginatedResult<CrmOpportunityDto> | null>(null);
  const [oppsLoading, setOppsLoading] = useState(false);
  const [oppQuery, setOppQuery] = useState("");
  const [oppStage, setOppStage] = useState("All");
  const [oppDivision, setOppDivision] = useState("All");
  const [oppOverdueOnly, setOppOverdueOnly] = useState(false);
  const [oppPageNum, setOppPageNum] = useState(1);

  // Opportunity detail drawer
  const [activeOpp, setActiveOpp] = useState<CrmOpportunityDto | null>(null);
  const [oppEditForm, setOppEditForm] = useState({
    title: "",
    stage: "Qualified",
    serviceDivision: "",
    valueDollars: "",
    currency: "USD" as CrmCurrency,
    probability: 25,
    expectedCloseDate: "",
    organizationId: "",
    contactId: "",
    clientId: "",
    ownerUserId: "",
    lostReason: "",
  });

  // Companies & Contacts state
  const [orgsPage, setOrgsPage] = useState<PaginatedResult<CrmOrganizationDto> | null>(null);
  const [orgQuery, setOrgQuery] = useState("");
  const [orgPageNum, setOrgPageNum] = useState(1);
  const [contactsPage, setContactsPage] = useState<PaginatedResult<CrmContactDto> | null>(null);
  const [contactQuery, setContactQuery] = useState("");
  const [contactPageNum, setContactPageNum] = useState(1);
  const [orgName, setOrgName] = useState("");
  const [orgIndustry, setOrgIndustry] = useState("");
  const [orgWebsite, setOrgWebsite] = useState("");
  const [orgCountry, setOrgCountry] = useState("United States");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactJobTitle, setContactJobTitle] = useState("");
  const [contactOrgId, setContactOrgId] = useState("");
  const [editingOrg, setEditingOrg] = useState<CrmOrganizationDto | null>(null);
  const [orgEditForm, setOrgEditForm] = useState({
    legalName: "",
    website: "",
    industry: "",
    companySize: "",
    country: "",
    address: "",
    notes: "",
  });
  const [editingContact, setEditingContact] = useState<CrmContactDto | null>(null);
  const [contactEditForm, setContactEditForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    jobTitle: "",
    preferredChannel: "Email",
    organizationId: "",
    notes: "",
  });

  // Activities & Tasks state
  const [tasksPage, setTasksPage] = useState<PaginatedResult<CrmTaskDto> | null>(null);
  const [activitiesPage, setActivitiesPage] =
    useState<PaginatedResult<CrmUnifiedActivityDto> | null>(null);
  const [taskFilter, setTaskFilter] = useState<"all" | "open" | "overdue" | "completed">("all");
  const [taskPageNum, setTaskPageNum] = useState(1);
  const [activityPageNum, setActivityPageNum] = useState(1);
  const [activityEntityType, setActivityEntityType] = useState("All");
  const [activityTypeFilter, setActivityTypeFilter] = useState("All");
  const [activityQuery, setActivityQuery] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskType, setTaskType] = useState<string>("Follow-up");
  const [taskDue, setTaskDue] = useState("");
  const [logActForm, setLogActForm] = useState({
    entityType: "lead" as (typeof CRM_ENTITY_TYPES)[number],
    entityId: "",
    activityType: "call" as (typeof CRM_ACTIVITY_TYPES)[number],
    summary: "",
  });

  // Clients state
  const [clientsPage, setClientsPage] = useState<PaginatedResult<CrmClientDto> | null>(null);
  const [clientQuery, setClientQuery] = useState("");
  const [clientPageNum, setClientPageNum] = useState(1);
  const [createClientOpen, setCreateClientOpen] = useState(false);
  const [newClientForm, setNewClientForm] = useState({
    companyName: "",
    contactName: "",
    email: "",
    phone: "",
    website: "",
    industry: "",
    country: "United States",
    address: "",
    organizationId: "",
    notes: "",
  });
  const [activeClientDetail, setActiveClientDetail] = useState<ClientDetailState | null>(null);
  const [clientEditForm, setClientEditForm] = useState({
    companyName: "",
    contactName: "",
    email: "",
    phone: "",
    website: "",
    industry: "",
    country: "",
    address: "",
    status: "Active",
    organizationId: "",
    notes: "",
  });

  // Reports state
  const [reports, setReports] = useState<CrmReportsData | null>(null);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportFilters, setReportFilters] = useState({
    dateFrom: "",
    dateTo: "",
    currency: "All",
    serviceDivision: "All",
    ownerUserId: "All",
  });

  // Settings state
  const [crmSettings, setCrmSettings] = useState<CrmSettingsConfig>(DEFAULT_CRM_SETTINGS);
  const [newDivisionInput, setNewDivisionInput] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const switchTab = useCallback(
    (nextTab: CrmTab, opportunityId?: string | null, clientId?: string | null) => {
      setTab(nextTab);
      const nextOpp =
        opportunityId !== undefined
          ? opportunityId
          : nextTab === "proposals"
            ? selectedProposalOppId
            : null;
      const nextClient =
        clientId !== undefined
          ? clientId
          : nextTab === "proposals"
            ? selectedProposalClientId
            : null;

      if (opportunityId !== undefined) {
        setSelectedProposalOppId(opportunityId);
      }
      if (clientId !== undefined) {
        setSelectedProposalClientId(clientId);
      }
      if (nextTab === "proposals" && (opportunityId !== undefined || clientId !== undefined)) {
        setProposalPrefillSeq((seq) => seq + 1);
      }
      if (router && typeof router.navigate === "function") {
        void router
          .navigate({
            to: "/admin/$section",
            params: { section: "leads" },
            search: {
              tab: nextTab,
              ...(nextOpp ? { opportunityId: nextOpp } : {}),
              ...(nextClient ? { clientId: nextClient } : {}),
            },
            replace: true,
          })
          .catch(() => {
            writeUrlSearchParams(nextTab, nextOpp, nextClient);
          });
      } else {
        writeUrlSearchParams(nextTab, nextOpp, nextClient);
      }
    },
    [router, selectedProposalOppId, selectedProposalClientId],
  );

  useEffect(() => {
    const normalized = normalizeCrmTab(initialTab);
    if (normalized) {
      setTab(normalized);
    }
    if (initialOpportunityId !== undefined) {
      setSelectedProposalOppId(initialOpportunityId || null);
      setProposalPrefillSeq((seq) => seq + 1);
    }
    if (initialClientId !== undefined) {
      setSelectedProposalClientId(initialClientId || null);
      setProposalPrefillSeq((seq) => seq + 1);
    }
  }, [initialTab, initialOpportunityId, initialClientId]);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await getCrmOverviewFn();
      setOverview(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load CRM overview.");
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const loadLeads = useCallback(async () => {
    setLeadsLoading(true);
    try {
      const res = await listLeadsPageFn({
        data: {
          page: leadPageNum,
          pageSize: 20,
          ...(leadQuery.trim() ? { query: leadQuery.trim() } : {}),
          ...(leadStatus !== "All" ? { status: leadStatus } : {}),
          ...(leadPriority !== "All" ? { priority: leadPriority } : {}),
          ...(leadDivision !== "All" ? { serviceDivision: leadDivision } : {}),
          ...(leadAssignee !== "All" ? { assignedUserId: leadAssignee } : {}),
          ...(leadTag.trim() ? { tag: leadTag.trim() } : {}),
          ...(leadDateFrom ? { dateFrom: leadDateFrom } : {}),
          ...(leadDateTo ? { dateTo: leadDateTo } : {}),
          includeArchived: leadIncludeArchived,
        },
      });
      setLeadsPage(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load leads.");
    } finally {
      setLeadsLoading(false);
    }
  }, [
    leadPageNum,
    leadQuery,
    leadStatus,
    leadPriority,
    leadDivision,
    leadAssignee,
    leadTag,
    leadDateFrom,
    leadDateTo,
    leadIncludeArchived,
  ]);

  const loadPipeline = useCallback(async () => {
    setPipelineLoading(true);
    try {
      const res = await listPipelineOpportunitiesFn({
        data: {
          ...(pipelineQuery.trim() ? { query: pipelineQuery.trim() } : {}),
          ...(pipelineDivision !== "All" ? { serviceDivision: pipelineDivision } : {}),
          ...(pipelineOwner !== "All" ? { ownerUserId: pipelineOwner } : {}),
        },
      });
      setPipelineOpps(res.items);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load sales pipeline.");
    } finally {
      setPipelineLoading(false);
    }
  }, [pipelineQuery, pipelineDivision, pipelineOwner]);

  const loadOpportunities = useCallback(async () => {
    setOppsLoading(true);
    try {
      const res = await listOpportunitiesPageFn({
        data: {
          page: oppPageNum,
          pageSize: 20,
          ...(oppQuery.trim() ? { query: oppQuery.trim() } : {}),
          ...(oppStage !== "All" ? { stage: oppStage } : {}),
          ...(oppDivision !== "All" ? { serviceDivision: oppDivision } : {}),
          overdueOnly: oppOverdueOnly,
        },
      });
      setOppsPage(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load opportunities.");
    } finally {
      setOppsLoading(false);
    }
  }, [oppPageNum, oppQuery, oppStage, oppDivision, oppOverdueOnly]);

  const loadCompanies = useCallback(async () => {
    try {
      const [orgsRes, contactsRes] = await Promise.all([
        listOrganizationsPageFn({
          data: {
            page: orgPageNum,
            pageSize: 15,
            ...(orgQuery.trim() ? { query: orgQuery.trim() } : {}),
          },
        }),
        listContactsPageFn({
          data: {
            page: contactPageNum,
            pageSize: 15,
            ...(contactQuery.trim() ? { query: contactQuery.trim() } : {}),
          },
        }),
      ]);
      setOrgsPage(orgsRes);
      setContactsPage(contactsRes);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load companies & contacts.");
    }
  }, [orgPageNum, orgQuery, contactPageNum, contactQuery]);

  const loadActivitiesAndTasks = useCallback(async () => {
    try {
      const res = await listActivitiesPageFn({
        data: {
          page: activityPageNum,
          pageSize: 20,
          ...(activityEntityType !== "All" ? { entityType: activityEntityType } : {}),
          ...(activityTypeFilter !== "All" ? { activityType: activityTypeFilter } : {}),
          ...(activityQuery.trim() ? { query: activityQuery.trim() } : {}),
          taskFilter,
          taskPage: taskPageNum,
        },
      });
      setActivitiesPage(res.activities);
      setTasksPage(res.tasks);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load activities & follow-ups.");
    }
  }, [
    activityPageNum,
    activityEntityType,
    activityTypeFilter,
    activityQuery,
    taskFilter,
    taskPageNum,
  ]);

  const loadClients = useCallback(async () => {
    try {
      const res = await listClientsPageFn({
        data: {
          page: clientPageNum,
          pageSize: 20,
          ...(clientQuery.trim() ? { query: clientQuery.trim() } : {}),
        },
      });
      setClientsPage(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load clients.");
    }
  }, [clientPageNum, clientQuery]);

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    try {
      const res = await getCrmReportsFn({
        data: {
          ...(reportFilters.dateFrom ? { dateFrom: reportFilters.dateFrom } : {}),
          ...(reportFilters.dateTo ? { dateTo: reportFilters.dateTo } : {}),
          ...(reportFilters.currency !== "All" ? { currency: reportFilters.currency } : {}),
          ...(reportFilters.serviceDivision !== "All"
            ? { serviceDivision: reportFilters.serviceDivision }
            : {}),
          ...(reportFilters.ownerUserId !== "All"
            ? { ownerUserId: reportFilters.ownerUserId }
            : {}),
        },
      });
      setReports(res.reports);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load CRM reports.");
    } finally {
      setReportsLoading(false);
    }
  }, [reportFilters]);

  const loadSettings = useCallback(async () => {
    try {
      const res = await getCrmSettingsFn();
      setCrmSettings(res.settings);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load CRM settings.");
    }
  }, []);

  useEffect(() => {
    void loadOverview();
    void loadSettings();
  }, [loadOverview, loadSettings]);

  useEffect(() => {
    if (tab === "inbox") void loadLeads();
    else if (tab === "pipeline") void loadPipeline();
    else if (tab === "opportunities") void loadOpportunities();
    else if (tab === "companies") void loadCompanies();
    else if (tab === "tasks") void loadActivitiesAndTasks();
    else if (tab === "clients") void loadClients();
    else if (tab === "reports") void loadReports();
  }, [
    tab,
    loadLeads,
    loadPipeline,
    loadOpportunities,
    loadCompanies,
    loadActivitiesAndTasks,
    loadClients,
    loadReports,
  ]);

  const permissions = overview?.permissions;
  const assignees = overview?.assignees ?? [];

  async function openLeadDrawer(lead: CrmLeadDto) {
    setActiveLead(lead);
    setLeadEditForm({
      name: lead.name,
      company: lead.company,
      email: lead.email,
      phoneOrRole: lead.phoneOrRole,
      serviceInterest: lead.serviceInterest,
      serviceDivision: lead.serviceDivision,
      status: (CRM_LEAD_STATUSES.includes(lead.status as CrmLeadStatus)
        ? lead.status
        : "New") as CrmLeadStatus,
      priority: (CRM_LEAD_PRIORITIES.includes(lead.priority as CrmLeadPriority)
        ? lead.priority
        : "Medium") as CrmLeadPriority,
      assignedUserId: lead.assignedUserId ?? "",
      jobTitle: lead.jobTitle,
      country: lead.country,
      website: lead.website,
      budgetDollars:
        typeof lead.estimatedBudgetCents === "number"
          ? String(Math.round(lead.estimatedBudgetCents / 100))
          : "",
      currency: (CRM_CURRENCIES.includes(lead.currency as CrmCurrency)
        ? lead.currency
        : "USD") as CrmCurrency,
      tagsText: lead.tags.join(", "),
      nextFollowUpAt: lead.nextFollowUpAt ? lead.nextFollowUpAt.slice(0, 16) : "",
      message: lead.message,
    });
    try {
      const res = await listActivitiesPageFn({
        data: { entityType: "lead", entityId: lead.id, page: 1, pageSize: 25 },
      });
      setLeadTimeline(res.activities.items);
    } catch {
      setLeadTimeline([]);
    }
  }

  async function handleCreateLead(e: React.FormEvent) {
    e.preventDefault();
    try {
      const budgetDollars = Number(newLeadForm.budgetDollars);
      const estimatedBudgetCents =
        newLeadForm.budgetDollars.trim() && Number.isFinite(budgetDollars) && budgetDollars >= 0
          ? Math.round(budgetDollars * 100)
          : null;
      const tags = newLeadForm.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      await createLeadFn({
        data: {
          name: newLeadForm.name,
          email: newLeadForm.email,
          company: newLeadForm.company,
          phoneOrRole: newLeadForm.phoneOrRole,
          serviceDivision: newLeadForm.serviceDivision,
          serviceInterest: newLeadForm.serviceInterest,
          priority: newLeadForm.priority,
          ...(estimatedBudgetCents !== null ? { estimatedBudgetCents } : {}),
          currency: newLeadForm.currency,
          tags,
          message: newLeadForm.message,
        },
      });
      setCreateLeadOpen(false);
      setNewLeadForm({
        name: "",
        email: "",
        company: "",
        phoneOrRole: "",
        serviceDivision: crmSettings.divisions[0] || CRM_DIVISIONS[0],
        serviceInterest: "",
        priority: "Medium",
        budgetDollars: "",
        currency: crmSettings.defaultCurrency,
        tags: "",
        message: "",
      });
      toast.success("Lead created.");
      await Promise.all([loadLeads(), loadOverview()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create lead.");
    }
  }

  async function handleSaveLead(e: React.FormEvent) {
    e.preventDefault();
    if (!activeLead) return;
    try {
      const budgetNum = Number(leadEditForm.budgetDollars);
      const estimatedBudgetCents =
        permissions?.canViewValues &&
        leadEditForm.budgetDollars.trim() &&
        Number.isFinite(budgetNum) &&
        budgetNum >= 0
          ? Math.round(budgetNum * 100)
          : permissions?.canViewValues
            ? null
            : undefined;

      const tags = leadEditForm.tagsText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await updateLeadFn({
        data: {
          leadId: activeLead.id,
          expectedVersion: activeLead.version,
          name: leadEditForm.name,
          company: leadEditForm.company,
          email: leadEditForm.email,
          phoneOrRole: leadEditForm.phoneOrRole,
          serviceInterest: leadEditForm.serviceInterest,
          serviceDivision: leadEditForm.serviceDivision,
          status: leadEditForm.status,
          priority: leadEditForm.priority,
          ...(permissions?.canAssign
            ? { assignedUserId: leadEditForm.assignedUserId || null }
            : {}),
          jobTitle: leadEditForm.jobTitle,
          country: leadEditForm.country,
          website: leadEditForm.website,
          ...(estimatedBudgetCents !== undefined ? { estimatedBudgetCents } : {}),
          currency: leadEditForm.currency,
          tags,
          nextFollowUpAt: leadEditForm.nextFollowUpAt
            ? new Date(leadEditForm.nextFollowUpAt).toISOString()
            : null,
          message: leadEditForm.message,
        },
      });
      setActiveLead(res.lead);
      toast.success("Lead updated.");
      await Promise.all([loadLeads(), loadOverview()]);
    } catch (err) {
      if (isConflictError(err)) {
        setConflictBanner(err instanceof Error ? err.message : "Concurrent lead conflict.");
      }
      toast.error(err instanceof Error ? err.message : "Failed to update lead.");
    }
  }

  async function handleAddLeadNote(e: React.FormEvent) {
    e.preventDefault();
    if (!activeLead || !leadNoteInput.trim()) return;
    try {
      await addCrmLeadNoteFn({ data: { leadId: activeLead.id, note: leadNoteInput.trim() } });
      setLeadNoteInput("");
      toast.success("Internal note added.");
      const res = await listActivitiesPageFn({
        data: { entityType: "lead", entityId: activeLead.id, page: 1, pageSize: 25 },
      });
      setLeadTimeline(res.activities.items);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add note.");
    }
  }

  async function handleBulkAction(
    action: "status" | "assign" | "archive" | "unarchive" | "add_tag",
  ) {
    if (selectedLeadIds.length === 0) return;
    if (action === "add_tag" && !bulkTagVal.trim()) {
      toast.error("Enter a tag name first.");
      return;
    }
    try {
      const res = await bulkUpdateLeadsFn({
        data: {
          leadIds: selectedLeadIds,
          action,
          ...(action === "status" ? { status: bulkStatusVal } : {}),
          ...(action === "assign" ? { assignedUserId: bulkAssigneeVal || null } : {}),
          ...(action === "add_tag" ? { tag: bulkTagVal.trim() } : {}),
        },
      });
      toast.success(`Updated ${res.updatedCount} lead(s).`);
      setSelectedLeadIds([]);
      setBulkTagVal("");
      await Promise.all([loadLeads(), loadOverview()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk update failed.");
    }
  }

  async function openDuplicateCheck(leadId?: string) {
    setMergeOpen(true);
    setDupLoading(true);
    try {
      const res = await findDuplicateLeadsFn({ data: leadId ? { leadId } : { limit: 20 } });
      setDupGroups(res.groups);
      if (res.groups[0]) {
        setMergeTargetId(res.groups[0].lead.id);
        setMergeSourceId(res.groups[0].candidates[0]?.id ?? "");
      } else {
        setMergeTargetId("");
        setMergeSourceId("");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to scan duplicates.");
    } finally {
      setDupLoading(false);
    }
  }

  async function handleMergeDuplicates(e: React.FormEvent) {
    e.preventDefault();
    if (!mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId) return;
    try {
      const res = await mergeDuplicateLeadsFn({
        data: { sourceLeadId: mergeSourceId, targetLeadId: mergeTargetId },
      });
      toast.success(
        `Merged ${res.archivedSourceLead.id} into ${res.targetLead.id}. Source lead archived.`,
      );
      setMergeOpen(false);
      setActiveLead(null);
      await Promise.all([loadLeads(), loadOverview()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Merge failed.");
    }
  }

  async function handleQualifyLead(lead: CrmLeadDto) {
    try {
      await createOpportunityFromLeadFn({
        data: {
          leadId: lead.id,
          title: `${lead.company || lead.name} Opportunity`,
          serviceDivision: lead.serviceDivision || crmSettings.divisions[0] || CRM_DIVISIONS[0],
          ...(typeof lead.estimatedBudgetCents === "number"
            ? { valueCents: lead.estimatedBudgetCents }
            : {}),
          currency: (CRM_CURRENCIES.includes(lead.currency as CrmCurrency)
            ? lead.currency
            : crmSettings.defaultCurrency) as CrmCurrency,
        },
      });
      toast.success("Lead qualified and opportunity created.");
      setActiveLead(null);
      await Promise.all([loadOverview(), loadPipeline()]);
      switchTab("pipeline");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to qualify lead.");
    }
  }

  async function handleConvertClient(leadId: string) {
    try {
      const res = await convertLeadToClientFn({ data: { leadId } });
      toast.success(
        res.alreadyConverted
          ? `Already linked to client "${res.client.companyName}".`
          : `Converted to client "${res.client.companyName}".`,
      );
      await Promise.all([loadOverview(), loadLeads(), loadClients()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Client conversion failed.");
    }
  }

  async function handleMoveStage(opportunityId: string, toStage: string, expectedVersion: number) {
    try {
      setConflictBanner(null);
      await transitionOpportunityStageFn({
        data: {
          opportunityId,
          toStage: toStage as (typeof CRM_PIPELINE_STAGES)[number],
          expectedVersion,
        },
      });
      toast.success(`Moved opportunity to ${toStage}.`);
      await Promise.all([loadPipeline(), loadOpportunities(), loadOverview()]);
    } catch (err) {
      if (isConflictError(err)) {
        setConflictBanner(
          err instanceof Error
            ? err.message
            : "Concurrent stage conflict detected. Reload pipeline before retrying.",
        );
      }
      toast.error(err instanceof Error ? err.message : "Stage transition failed.");
      await loadPipeline();
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const opp = (event.active.data.current as { opp?: CrmOpportunityDto } | undefined)?.opp;
    setActiveDragOpp(opp ?? null);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveDragOpp(null);
    const opp = (event.active.data.current as { opp?: CrmOpportunityDto } | undefined)?.opp;
    const overId = event.over?.id ? String(event.over.id) : null;
    if (!opp || !overId) return;
    if ((CRM_PIPELINE_STAGES as readonly string[]).includes(overId) && overId !== opp.stage) {
      void handleMoveStage(opp.id, overId, opp.version);
    }
  }

  function openOpportunityDrawer(opp: CrmOpportunityDto) {
    setActiveOpp(opp);
    setOppEditForm({
      title: opp.title,
      stage: opp.stage,
      serviceDivision: opp.serviceDivision,
      valueDollars:
        typeof opp.valueCents === "number" ? String(Math.round(opp.valueCents / 100)) : "",
      currency: (CRM_CURRENCIES.includes(opp.currency as CrmCurrency)
        ? opp.currency
        : "USD") as CrmCurrency,
      probability: opp.probability,
      expectedCloseDate: opp.expectedCloseDate,
      organizationId: opp.organizationId ?? "",
      contactId: opp.contactId ?? "",
      clientId: opp.clientId ?? "",
      ownerUserId: opp.ownerUserId ?? "",
      lostReason: opp.lostReason,
    });
  }

  async function handleSaveOpportunity(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOpp) return;
    try {
      setConflictBanner(null);
      const valNum = Number(oppEditForm.valueDollars);
      const valueCents =
        permissions?.canViewValues &&
        oppEditForm.valueDollars.trim() &&
        Number.isFinite(valNum) &&
        valNum >= 0
          ? Math.round(valNum * 100)
          : permissions?.canViewValues
            ? null
            : undefined;

      await updateOpportunityFn({
        data: {
          opportunityId: activeOpp.id,
          expectedVersion: activeOpp.version,
          title: oppEditForm.title,
          stage: oppEditForm.stage as (typeof CRM_PIPELINE_STAGES)[number],
          serviceDivision: oppEditForm.serviceDivision,
          ...(valueCents !== undefined ? { valueCents } : {}),
          currency: oppEditForm.currency,
          probability: Number(oppEditForm.probability),
          expectedCloseDate: oppEditForm.expectedCloseDate,
          organizationId: oppEditForm.organizationId || null,
          contactId: oppEditForm.contactId || null,
          clientId: oppEditForm.clientId || null,
          ...(permissions?.canAssign ? { ownerUserId: oppEditForm.ownerUserId || null } : {}),
          lostReason: oppEditForm.lostReason,
        },
      });
      toast.success("Opportunity saved.");
      setActiveOpp(null);
      await Promise.all([loadOpportunities(), loadPipeline(), loadOverview()]);
    } catch (err) {
      if (isConflictError(err)) {
        setConflictBanner(err instanceof Error ? err.message : "Concurrent opportunity conflict.");
      }
      toast.error(err instanceof Error ? err.message : "Failed to save opportunity.");
    }
  }

  async function openClientDrawer(clientId: string) {
    try {
      const detail = await getClientDetailFn({ data: { clientId } });
      setActiveClientDetail(detail);
      setClientEditForm({
        companyName: detail.client.companyName,
        contactName: detail.client.contactName,
        email: detail.client.email,
        phone: detail.client.phone,
        website: detail.client.website,
        industry: detail.client.industry,
        country: detail.client.country,
        address: detail.client.address,
        status: detail.client.status,
        organizationId: detail.client.organizationId ?? "",
        notes: detail.client.notes,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load client details.");
    }
  }

  async function handleSaveClient(e: React.FormEvent) {
    e.preventDefault();
    if (!activeClientDetail) return;
    try {
      setConflictBanner(null);
      await updateClientFn({
        data: {
          clientId: activeClientDetail.client.id,
          expectedVersion: activeClientDetail.client.version,
          companyName: clientEditForm.companyName,
          contactName: clientEditForm.contactName,
          email: clientEditForm.email,
          phone: clientEditForm.phone,
          website: clientEditForm.website,
          industry: clientEditForm.industry,
          country: clientEditForm.country,
          address: clientEditForm.address,
          status: clientEditForm.status,
          organizationId: clientEditForm.organizationId || null,
          notes: clientEditForm.notes,
        },
      });
      toast.success("Client updated.");
      await Promise.all([
        openClientDrawer(activeClientDetail.client.id),
        loadClients(),
        loadOverview(),
      ]);
    } catch (err) {
      if (isConflictError(err)) {
        setConflictBanner(err instanceof Error ? err.message : "Concurrent client conflict.");
      }
      toast.error(err instanceof Error ? err.message : "Failed to update client.");
    }
  }

  async function handleCreateClientSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createClientFn({
        data: {
          ...newClientForm,
          organizationId: newClientForm.organizationId || null,
        },
      });
      setCreateClientOpen(false);
      setNewClientForm({
        companyName: "",
        contactName: "",
        email: "",
        phone: "",
        website: "",
        industry: "",
        country: "United States",
        address: "",
        organizationId: "",
        notes: "",
      });
      toast.success("Client created.");
      await Promise.all([loadClients(), loadOverview()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create client.");
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await saveCrmSettingsFn({ data: crmSettings });
      setCrmSettings(res.settings);
      toast.success("CRM settings saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save CRM settings.");
    } finally {
      setSavingSettings(false);
    }
  }

  const tabs: Array<{ id: CrmTab; label: string; Icon: typeof LayoutDashboard }> = useMemo(
    () => [
      { id: "overview", label: "Overview", Icon: LayoutDashboard },
      { id: "inbox", label: "Lead Inbox", Icon: Users },
      { id: "pipeline", label: "Sales Pipeline", Icon: Kanban },
      { id: "opportunities", label: "Opportunities", Icon: Briefcase },
      { id: "companies", label: "Companies & Contacts", Icon: Building2 },
      { id: "tasks", label: "Activities & Follow-ups", Icon: Clock },
      { id: "clients", label: "Clients", Icon: UserCheck },
      { id: "proposals", label: "Proposals", Icon: FileText },
      { id: "reports", label: "Reports", Icon: BarChart3 },
      { id: "settings", label: "Settings", Icon: Settings },
    ],
    [],
  );

  const m = overview?.metrics;
  const divisionsList =
    crmSettings.divisions.length > 0 ? crmSettings.divisions : [...CRM_DIVISIONS];

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="Sales & Communication → Enterprise CRM"
        title="CRM & Sales Pipeline"
        description="Scale-safe PostgreSQL CRM for inquiries, opportunities, companies, contacts, follow-ups, clients, proposals, and revenue reporting."
        actions={
          <AdminButton
            type="button"
            variant="secondary"
            onClick={() => {
              void loadOverview();
              if (tab === "inbox") void loadLeads();
              if (tab === "pipeline") void loadPipeline();
              if (tab === "opportunities") void loadOpportunities();
              if (tab === "companies") void loadCompanies();
              if (tab === "tasks") void loadActivitiesAndTasks();
              if (tab === "clients") void loadClients();
              if (tab === "reports") void loadReports();
            }}
          >
            <RefreshCw size={14} /> Refresh
          </AdminButton>
        }
      />

      {conflictBanner && (
        <ConflictBanner
          message={conflictBanner}
          onReload={() => {
            setConflictBanner(null);
            if (tab === "pipeline") void loadPipeline();
            if (tab === "opportunities") void loadOpportunities();
            if (tab === "inbox") void loadLeads();
            if (tab === "clients") void loadClients();
            void loadOverview();
          }}
          onDismiss={() => setConflictBanner(null)}
        />
      )}

      <div
        className="filter-tabs"
        role="tablist"
        aria-label="CRM workspace views"
        style={{ flexWrap: "wrap" }}
      >
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? "active" : ""}
            onClick={() => switchTab(id)}
            style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {/* ========================= 1. OVERVIEW ========================= */}
      {tab === "overview" && (
        <>
          {loadingOverview || !overview || !m ? (
            <AdminCard>
              <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>Loading CRM overview…</p>
            </AdminCard>
          ) : (
            <div style={{ display: "grid", gap: "1rem" }}>
              <div
                className="admin-ui-grid-2"
                style={{ gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))" }}
              >
                {[
                  ["Total Leads", m.totalLeads],
                  ["New Inquiries", m.newLeads],
                  ["Qualified Leads", m.qualifiedLeads],
                  ["Active Opportunities", m.activeOpportunities],
                  ["Unassigned Leads", m.unassignedLeads],
                  ["Overdue Follow-ups", m.overdueTasks],
                  ["Won Deals", m.wonDeals],
                  ["Clients", m.clients],
                ].map(([label, val]) => (
                  <AdminCard key={String(label)}>
                    <div style={{ fontSize: "0.78rem", color: "var(--admin-ink-soft)" }}>
                      {label}
                    </div>
                    <div style={{ fontSize: "1.6rem", fontWeight: 700, color: "#2e1065" }}>
                      {val}
                    </div>
                  </AdminCard>
                ))}
              </div>

              <div className="admin-ui-grid-2">
                <AdminSection title="Forecasted Open Pipeline vs. Closed Won">
                  {!permissions?.canViewValues ? (
                    <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}>
                      Deal monetary totals are masked for your role.
                    </p>
                  ) : (
                    <div style={{ display: "grid", gap: "0.75rem" }}>
                      <div>
                        <strong style={{ fontSize: "0.8rem", color: "#5b21b6" }}>
                          Open Pipeline (Forecast Only)
                        </strong>
                        {Object.keys(m.pipelineByCurrency).length === 0 ? (
                          <p
                            style={{
                              margin: "0.2rem 0 0",
                              fontSize: "0.82rem",
                              color: "var(--admin-ink-soft)",
                            }}
                          >
                            No active pipeline value recorded.
                          </p>
                        ) : (
                          Object.entries(m.pipelineByCurrency).map(([cur, cents]) => (
                            <div
                              key={cur}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                fontSize: "0.88rem",
                              }}
                            >
                              <span>{cur}</span>
                              <strong>{formatMoneyCents(cents, cur)}</strong>
                            </div>
                          ))
                        )}
                      </div>
                      <div
                        style={{
                          borderTop: "1px solid var(--admin-border)",
                          paddingTop: "0.55rem",
                        }}
                      >
                        <strong style={{ fontSize: "0.8rem", color: "#15803d" }}>
                          Closed Won (Recognized)
                        </strong>
                        {Object.keys(m.wonByCurrency).length === 0 ? (
                          <p
                            style={{
                              margin: "0.2rem 0 0",
                              fontSize: "0.82rem",
                              color: "var(--admin-ink-soft)",
                            }}
                          >
                            No closed-won deals yet.
                          </p>
                        ) : (
                          Object.entries(m.wonByCurrency).map(([cur, cents]) => (
                            <div
                              key={cur}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                fontSize: "0.88rem",
                              }}
                            >
                              <span>{cur}</span>
                              <strong>{formatMoneyCents(cents, cur)}</strong>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </AdminSection>

                <AdminSection title="Leads by Source">
                  {Object.keys(m.bySource).length === 0 ? (
                    <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}>
                      No inquiries recorded yet.
                    </p>
                  ) : (
                    <div style={{ display: "grid", gap: "0.4rem" }}>
                      {Object.entries(m.bySource).map(([src, count]) => (
                        <div
                          key={src}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: "0.88rem",
                          }}
                        >
                          <span>{src}</span>
                          <strong>{count}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </AdminSection>
              </div>

              <AdminSection title="Recent CRM Activity">
                {(overview.recentActivities ?? []).length === 0 ? (
                  <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}>
                    No recent activity recorded.
                  </p>
                ) : (
                  <div style={{ display: "grid", gap: "0.4rem" }}>
                    {(overview.recentActivities ?? []).map((act) => (
                      <div
                        key={act.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: "0.75rem",
                          flexWrap: "wrap",
                          padding: "0.5rem 0.7rem",
                          border: "1px solid var(--admin-border)",
                          borderRadius: "8px",
                          fontSize: "0.83rem",
                        }}
                      >
                        <div>
                          <AdminStatusBadge>{act.entityType}</AdminStatusBadge>{" "}
                          <AdminStatusBadge>{act.activityType}</AdminStatusBadge>{" "}
                          <span>{act.summary}</span>
                        </div>
                        <span style={{ color: "var(--admin-ink-soft)", fontSize: "0.76rem" }}>
                          {new Date(act.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
            </div>
          )}
        </>
      )}

      {/* ========================= 2. LEAD INBOX ========================= */}
      {tab === "inbox" && (
        <div style={{ display: "grid", gap: "1rem" }}>
          <AdminSection title="Lead Inbox (Paginated PostgreSQL)">
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: "0.55rem",
                marginBottom: "0.85rem",
              }}
            >
              <label style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                <Search size={14} />
                <input
                  aria-label="Search leads"
                  placeholder="Search name, email, company…"
                  value={leadQuery}
                  onChange={(e) => {
                    setLeadPageNum(1);
                    setLeadQuery(e.target.value);
                  }}
                />
              </label>
              <select
                aria-label="Filter leads by status"
                value={leadStatus}
                onChange={(e) => {
                  setLeadPageNum(1);
                  setLeadStatus(e.target.value);
                }}
              >
                <option value="All">All Statuses</option>
                {CRM_LEAD_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter leads by priority"
                value={leadPriority}
                onChange={(e) => {
                  setLeadPageNum(1);
                  setLeadPriority(e.target.value);
                }}
              >
                <option value="All">All Priorities</option>
                {CRM_LEAD_PRIORITIES.map((pr) => (
                  <option key={pr} value={pr}>
                    {pr}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter leads by division"
                value={leadDivision}
                onChange={(e) => {
                  setLeadPageNum(1);
                  setLeadDivision(e.target.value);
                }}
              >
                <option value="All">All Divisions</option>
                {divisionsList.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter leads by owner"
                value={leadAssignee}
                onChange={(e) => {
                  setLeadPageNum(1);
                  setLeadAssignee(e.target.value);
                }}
              >
                <option value="All">All Owners</option>
                <option value="__unassigned__">Unassigned</option>
                {assignees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Lead date from"
                value={leadDateFrom}
                onChange={(e) => {
                  setLeadPageNum(1);
                  setLeadDateFrom(e.target.value);
                }}
              />
              <input
                type="date"
                aria-label="Lead date to"
                value={leadDateTo}
                onChange={(e) => {
                  setLeadPageNum(1);
                  setLeadDateTo(e.target.value);
                }}
              />
              <input
                aria-label="Filter leads by tag"
                placeholder="Filter by tag…"
                value={leadTag}
                onChange={(e) => {
                  setLeadPageNum(1);
                  setLeadTag(e.target.value);
                }}
              />
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  fontSize: "0.82rem",
                }}
              >
                <input
                  type="checkbox"
                  checked={leadIncludeArchived}
                  onChange={(e) => {
                    setLeadPageNum(1);
                    setLeadIncludeArchived(e.target.checked);
                  }}
                />
                Show Archived
              </label>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.5rem",
                flexWrap: "wrap",
                marginBottom: "0.85rem",
              }}
            >
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                {permissions?.canWrite && (
                  <AdminButton type="button" onClick={() => setCreateLeadOpen(true)}>
                    <Plus size={14} /> New Lead
                  </AdminButton>
                )}
                {permissions?.canWrite && (
                  <AdminButton
                    type="button"
                    variant="secondary"
                    onClick={() => void openDuplicateCheck()}
                  >
                    <GitMerge size={14} /> Check Duplicates
                  </AdminButton>
                )}
              </div>
              {permissions?.canExport && (
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={async () => {
                    try {
                      const res = await exportFilteredLeadsCsvFn({
                        data: {
                          ...(leadQuery.trim() ? { query: leadQuery.trim() } : {}),
                          ...(leadStatus !== "All" ? { status: leadStatus } : {}),
                          ...(leadPriority !== "All" ? { priority: leadPriority } : {}),
                          ...(leadDivision !== "All" ? { serviceDivision: leadDivision } : {}),
                          ...(leadAssignee !== "All" ? { assignedUserId: leadAssignee } : {}),
                          ...(leadTag.trim() ? { tag: leadTag.trim() } : {}),
                          ...(leadDateFrom ? { dateFrom: leadDateFrom } : {}),
                          ...(leadDateTo ? { dateTo: leadDateTo } : {}),
                          includeArchived: leadIncludeArchived,
                        },
                      });
                      downloadCsvFile(
                        `unity-leads-${new Date().toISOString().slice(0, 10)}.csv`,
                        res.csv,
                      );
                      toast.success(`Exported ${res.rowCount} leads to CSV.`);
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : "Export failed.");
                    }
                  }}
                >
                  <Download size={14} /> Export CSV
                </AdminButton>
              )}
            </div>

            {permissions?.canWrite && selectedLeadIds.length > 0 && (
              <div
                style={{
                  display: "flex",
                  gap: "0.5rem",
                  flexWrap: "wrap",
                  alignItems: "center",
                  padding: "0.65rem 0.8rem",
                  background: "#f3ebfb",
                  border: "1px solid #d8b4fe",
                  borderRadius: "8px",
                  marginBottom: "0.85rem",
                  fontSize: "0.82rem",
                }}
              >
                <strong>{selectedLeadIds.length} selected</strong>
                <select
                  aria-label="Bulk status"
                  value={bulkStatusVal}
                  onChange={(e) => setBulkStatusVal(e.target.value as CrmLeadStatus)}
                >
                  {CRM_LEAD_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={() => void handleBulkAction("status")}
                >
                  Apply Status
                </AdminButton>
                {permissions.canAssign && (
                  <>
                    <select
                      aria-label="Bulk assign owner"
                      value={bulkAssigneeVal}
                      onChange={(e) => setBulkAssigneeVal(e.target.value)}
                    >
                      <option value="">Unassigned</option>
                      {assignees.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                    <AdminButton
                      type="button"
                      variant="secondary"
                      onClick={() => void handleBulkAction("assign")}
                    >
                      Assign
                    </AdminButton>
                  </>
                )}
                <input
                  placeholder="Tag name"
                  value={bulkTagVal}
                  onChange={(e) => setBulkTagVal(e.target.value)}
                  style={{ width: "120px" }}
                />
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={() => void handleBulkAction("add_tag")}
                >
                  Add Tag
                </AdminButton>
                <AdminButton
                  type="button"
                  variant="danger"
                  onClick={() =>
                    void handleBulkAction(leadIncludeArchived ? "unarchive" : "archive")
                  }
                >
                  <Archive size={13} /> {leadIncludeArchived ? "Restore" : "Archive"}
                </AdminButton>
              </div>
            )}

            {leadsLoading || !leadsPage ? (
              <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>Loading leads…</p>
            ) : leadsPage.items.length === 0 ? (
              <AdminEmptyState
                title="No leads match your filters"
                description="Adjust filters or create a new lead inquiry."
              />
            ) : (
              <>
                <div className="admin-table-wrap">
                  <table
                    className="admin-table"
                    style={{ width: "100%", borderCollapse: "collapse" }}
                  >
                    <thead>
                      <tr>
                        {permissions?.canWrite && (
                          <th style={{ width: "32px" }}>
                            <input
                              type="checkbox"
                              aria-label="Select all leads on page"
                              checked={
                                leadsPage.items.length > 0 &&
                                leadsPage.items.every((l) => selectedLeadIds.includes(l.id))
                              }
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedLeadIds(leadsPage.items.map((l) => l.id));
                                } else {
                                  setSelectedLeadIds([]);
                                }
                              }}
                            />
                          </th>
                        )}
                        <th>Lead</th>
                        <th>Division / Interest</th>
                        <th>Status</th>
                        <th>Priority</th>
                        <th>Owner</th>
                        <th>Budget</th>
                        <th>Source</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {leadsPage.items.map((lead) => (
                        <tr key={lead.id} style={{ opacity: lead.archivedAt ? 0.6 : 1 }}>
                          {permissions?.canWrite && (
                            <td>
                              <input
                                type="checkbox"
                                aria-label={`Select ${lead.name}`}
                                checked={selectedLeadIds.includes(lead.id)}
                                onChange={(e) => {
                                  setSelectedLeadIds((prev) =>
                                    e.target.checked
                                      ? [...prev, lead.id]
                                      : prev.filter((id) => id !== lead.id),
                                  );
                                }}
                              />
                            </td>
                          )}
                          <td>
                            <button
                              type="button"
                              className="btn-ghost"
                              onClick={() => void openLeadDrawer(lead)}
                              style={{ padding: 0, textAlign: "left", fontWeight: 600 }}
                            >
                              {lead.name}
                            </button>
                            <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
                              {lead.email}
                              {lead.company ? ` · ${lead.company}` : ""}
                            </div>
                            {lead.tags.length > 0 && (
                              <div
                                style={{
                                  display: "flex",
                                  gap: "0.25rem",
                                  flexWrap: "wrap",
                                  marginTop: "0.2rem",
                                }}
                              >
                                {lead.tags.map((tag) => (
                                  <AdminStatusBadge key={tag}>{tag}</AdminStatusBadge>
                                ))}
                              </div>
                            )}
                          </td>
                          <td style={{ fontSize: "0.82rem" }}>
                            <div>{lead.serviceDivision || "—"}</div>
                            <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                              {lead.serviceInterest}
                            </div>
                          </td>
                          <td>
                            <AdminStatusBadge
                              tone={
                                lead.status === "Won"
                                  ? "success"
                                  : lead.status === "Lost"
                                    ? "danger"
                                    : "default"
                              }
                            >
                              {lead.status}
                            </AdminStatusBadge>
                          </td>
                          <td>
                            <AdminStatusBadge
                              tone={
                                lead.priority === "Urgent" || lead.priority === "High"
                                  ? "warning"
                                  : "default"
                              }
                            >
                              {lead.priority}
                            </AdminStatusBadge>
                          </td>
                          <td style={{ fontSize: "0.82rem" }}>
                            {lead.assignedUserName || "Unassigned"}
                          </td>
                          <td style={{ fontSize: "0.82rem" }}>
                            {permissions?.canViewValues
                              ? formatMoneyCents(lead.estimatedBudgetCents, lead.currency)
                              : "Restricted"}
                          </td>
                          <td style={{ fontSize: "0.8rem", color: "var(--admin-ink-soft)" }}>
                            {lead.source}
                          </td>
                          <td>
                            <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
                              <AdminButton
                                type="button"
                                variant="secondary"
                                onClick={() => void openLeadDrawer(lead)}
                              >
                                Details
                              </AdminButton>
                              {permissions?.canManageOpportunities && !lead.archivedAt && (
                                <AdminButton
                                  type="button"
                                  variant="secondary"
                                  onClick={() => void handleQualifyLead(lead)}
                                >
                                  <Briefcase size={13} /> Qualify
                                </AdminButton>
                              )}
                              {permissions?.canConvertClient && !lead.archivedAt && (
                                <AdminButton
                                  type="button"
                                  variant="secondary"
                                  onClick={() => void handleConvertClient(lead.id)}
                                >
                                  <UserCheck size={13} />{" "}
                                  {lead.convertedClientId ? "Client Linked" : "Convert"}
                                </AdminButton>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <PaginationBar
                  page={leadsPage.page}
                  totalPages={leadsPage.totalPages}
                  total={leadsPage.total}
                  pageSize={leadsPage.pageSize}
                  onPageChange={setLeadPageNum}
                />
              </>
            )}
          </AdminSection>
        </div>
      )}

      {/* ========================= 3. SALES PIPELINE ========================= */}
      {tab === "pipeline" && (
        <div style={{ display: "grid", gap: "0.85rem" }}>
          <AdminCard>
            <div
              style={{
                display: "flex",
                gap: "0.55rem",
                flexWrap: "wrap",
                alignItems: "center",
              }}
            >
              <label style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                <Search size={14} />
                <input
                  aria-label="Filter pipeline opportunities"
                  placeholder="Search deals…"
                  value={pipelineQuery}
                  onChange={(e) => setPipelineQuery(e.target.value)}
                />
              </label>
              <select
                aria-label="Filter pipeline by division"
                value={pipelineDivision}
                onChange={(e) => setPipelineDivision(e.target.value)}
              >
                <option value="All">All Divisions</option>
                {divisionsList.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter pipeline by owner"
                value={pipelineOwner}
                onChange={(e) => setPipelineOwner(e.target.value)}
              >
                <option value="All">All Owners</option>
                {assignees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
          </AdminCard>

          {pipelineLoading ? (
            <AdminCard>
              <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>Loading sales pipeline…</p>
            </AdminCard>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              <div className="crm-kanban-board">
                {CRM_PIPELINE_STAGES.map((stage) => {
                  const items = pipelineOpps.filter((o) => o.stage === stage);
                  const totalUsdCents = items.reduce(
                    (acc, o) => acc + (typeof o.valueCents === "number" ? o.valueCents : 0),
                    0,
                  );
                  const totalLabel = permissions?.canViewValues
                    ? formatMoneyCents(totalUsdCents, crmSettings.defaultCurrency)
                    : null;

                  return (
                    <KanbanStageColumn
                      key={stage}
                      stage={stage}
                      count={items.length}
                      totalValueLabel={totalLabel}
                    >
                      {items.length === 0 ? (
                        <p
                          style={{
                            margin: 0,
                            fontSize: "0.76rem",
                            color: "var(--admin-ink-soft)",
                          }}
                        >
                          No deals
                        </p>
                      ) : (
                        items.map((opp) => (
                          <KanbanOpportunityCard
                            key={opp.id}
                            opp={opp}
                            canViewValues={Boolean(permissions?.canViewValues)}
                            canManageOpportunities={Boolean(permissions?.canManageOpportunities)}
                            onSelect={openOpportunityDrawer}
                            onStageChange={(id, toStage, ver) =>
                              void handleMoveStage(id, toStage, ver)
                            }
                          />
                        ))
                      )}
                    </KanbanStageColumn>
                  );
                })}
              </div>

              <DragOverlay>
                {activeDragOpp ? (
                  <div
                    style={{
                      background: "#ffffff",
                      border: "2px solid #6d28d9",
                      borderRadius: "8px",
                      padding: "0.65rem",
                      width: "240px",
                      boxShadow: "0 12px 24px rgba(17, 24, 39, 0.16)",
                      fontSize: "0.8rem",
                    }}
                  >
                    <strong>{activeDragOpp.title}</strong>
                    <div style={{ color: "var(--admin-ink-soft)", marginTop: "0.2rem" }}>
                      {permissions?.canViewValues
                        ? formatMoneyCents(activeDragOpp.valueCents, activeDragOpp.currency)
                        : "Restricted"}
                    </div>
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          )}
        </div>
      )}

      {/* ========================= 4. OPPORTUNITIES ========================= */}
      {tab === "opportunities" && (
        <AdminSection title="Opportunities">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: "0.55rem",
              marginBottom: "0.85rem",
            }}
          >
            <label style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <Search size={14} />
              <input
                aria-label="Search opportunities"
                placeholder="Search opportunities…"
                value={oppQuery}
                onChange={(e) => {
                  setOppPageNum(1);
                  setOppQuery(e.target.value);
                }}
              />
            </label>
            <select
              aria-label="Filter opportunities by stage"
              value={oppStage}
              onChange={(e) => {
                setOppPageNum(1);
                setOppStage(e.target.value);
              }}
            >
              <option value="All">All Stages</option>
              {CRM_PIPELINE_STAGES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter opportunities by division"
              value={oppDivision}
              onChange={(e) => {
                setOppPageNum(1);
                setOppDivision(e.target.value);
              }}
            >
              <option value="All">All Divisions</option>
              {divisionsList.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                fontSize: "0.82rem",
              }}
            >
              <input
                type="checkbox"
                checked={oppOverdueOnly}
                onChange={(e) => {
                  setOppPageNum(1);
                  setOppOverdueOnly(e.target.checked);
                }}
              />
              Overdue Close Date
            </label>
            {permissions?.canExport && (
              <AdminButton
                type="button"
                variant="secondary"
                onClick={async () => {
                  try {
                    const res = await exportOpportunitiesCsvFn({
                      data: {
                        ...(oppQuery.trim() ? { query: oppQuery.trim() } : {}),
                        ...(oppStage !== "All" ? { stage: oppStage } : {}),
                        ...(oppDivision !== "All" ? { serviceDivision: oppDivision } : {}),
                        overdueOnly: oppOverdueOnly,
                      },
                    });
                    downloadCsvFile(
                      `unity-opportunities-${new Date().toISOString().slice(0, 10)}.csv`,
                      res.csv,
                    );
                    toast.success(`Exported ${res.rowCount} opportunities to CSV.`);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Export failed.");
                  }
                }}
              >
                <FileSpreadsheet size={14} /> Export CSV
              </AdminButton>
            )}
          </div>

          {oppsLoading || !oppsPage ? (
            <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>Loading opportunities…</p>
          ) : oppsPage.items.length === 0 ? (
            <AdminEmptyState
              title="No opportunities found"
              description="Qualify a lead from Lead Inbox to create a pipeline opportunity."
            />
          ) : (
            <>
              <div className="admin-table-wrap">
                <table
                  className="admin-table"
                  style={{ width: "100%", borderCollapse: "collapse" }}
                >
                  <thead>
                    <tr>
                      <th>Opportunity</th>
                      <th>Stage</th>
                      <th>Value</th>
                      <th>Weighted</th>
                      <th>Close Date</th>
                      <th>Owner</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {oppsPage.items.map((opp) => (
                      <tr key={opp.id}>
                        <td>
                          <strong>{opp.title}</strong>
                          <div style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
                            {opp.serviceDivision || "General"}
                            {opp.organizationName ? ` · ${opp.organizationName}` : ""}
                          </div>
                        </td>
                        <td>
                          <AdminStatusBadge
                            tone={
                              opp.stage === "Closed Won"
                                ? "success"
                                : opp.stage === "Closed Lost"
                                  ? "danger"
                                  : "default"
                            }
                          >
                            {opp.stage}
                          </AdminStatusBadge>
                        </td>
                        <td>
                          {permissions?.canViewValues
                            ? formatMoneyCents(opp.valueCents, opp.currency)
                            : "Restricted"}
                        </td>
                        <td>
                          {permissions?.canViewValues
                            ? formatMoneyCents(
                                computeWeightedPipelineCents(opp.valueCents, opp.probability),
                                opp.currency,
                              )
                            : "Restricted"}{" "}
                          <span style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                            ({opp.probability}%)
                          </span>
                        </td>
                        <td>
                          {opp.expectedCloseDate ? (
                            <AdminStatusBadge tone={opp.isCloseDateOverdue ? "danger" : "default"}>
                              {opp.expectedCloseDate}
                            </AdminStatusBadge>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td style={{ fontSize: "0.82rem" }}>{opp.ownerName || "Unassigned"}</td>
                        <td>
                          <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
                            <AdminButton
                              type="button"
                              variant="secondary"
                              onClick={() => openOpportunityDrawer(opp)}
                            >
                              Edit
                            </AdminButton>
                            {permissions?.canWriteProposals && (
                              <AdminButton
                                type="button"
                                variant="secondary"
                                onClick={() => switchTab("proposals", opp.id, opp.clientId ?? null)}
                              >
                                <FileText size={13} /> Proposal
                              </AdminButton>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                page={oppsPage.page}
                totalPages={oppsPage.totalPages}
                total={oppsPage.total}
                pageSize={oppsPage.pageSize}
                onPageChange={setOppPageNum}
              />
            </>
          )}
        </AdminSection>
      )}

      {/* ========================= 5. COMPANIES & CONTACTS ========================= */}
      {tab === "companies" && (
        <div className="admin-ui-grid-2">
          <AdminSection title={`Organizations (${orgsPage?.total ?? 0})`}>
            <div style={{ display: "flex", gap: "0.5rem", marginBottom: "0.75rem" }}>
              <input
                placeholder="Search organizations…"
                value={orgQuery}
                onChange={(e) => {
                  setOrgPageNum(1);
                  setOrgQuery(e.target.value);
                }}
              />
            </div>
            {permissions?.canWrite && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!orgName.trim()) return;
                  try {
                    await createOrganizationFn({
                      data: {
                        legalName: orgName.trim(),
                        industry: orgIndustry.trim(),
                        website: orgWebsite.trim(),
                        country: orgCountry.trim(),
                      },
                    });
                    setOrgName("");
                    setOrgIndustry("");
                    setOrgWebsite("");
                    toast.success("Organization created.");
                    await Promise.all([loadCompanies(), loadOverview()]);
                  } catch (err) {
                    toast.error(
                      err instanceof Error ? err.message : "Failed to create organization.",
                    );
                  }
                }}
                style={{ display: "grid", gap: "0.45rem", marginBottom: "0.85rem" }}
              >
                <input
                  placeholder="Organization legal name"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                />
                <div className="crm-form-row-2">
                  <input
                    placeholder="Industry"
                    value={orgIndustry}
                    onChange={(e) => setOrgIndustry(e.target.value)}
                  />
                  <input
                    placeholder="Country"
                    value={orgCountry}
                    onChange={(e) => setOrgCountry(e.target.value)}
                  />
                </div>
                <input
                  placeholder="Website (https://...)"
                  value={orgWebsite}
                  onChange={(e) => setOrgWebsite(e.target.value)}
                />
                <AdminButton type="submit">
                  <Plus size={14} /> Add Organization
                </AdminButton>
              </form>
            )}

            <div style={{ display: "grid", gap: "0.45rem" }}>
              {(orgsPage?.items ?? []).map((o) => (
                <div
                  key={o.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "0.5rem",
                    padding: "0.55rem 0.7rem",
                    border: "1px solid var(--admin-border)",
                    borderRadius: "8px",
                    fontSize: "0.84rem",
                  }}
                >
                  <div style={{ minWidth: 0, flex: "1 1 180px" }}>
                    <strong>{o.legalName}</strong>
                    <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                      {o.industry || "General"} · {o.country} · {o.contactCount ?? 0} contacts ·{" "}
                      {o.opportunityCount ?? 0} deals
                    </div>
                  </div>
                  {permissions?.canWrite && (
                    <div style={{ display: "flex", gap: "0.25rem", flexShrink: 0 }}>
                      <AdminButton
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setEditingOrg(o);
                          setOrgEditForm({
                            legalName: o.legalName,
                            website: o.website,
                            industry: o.industry,
                            companySize: o.companySize,
                            country: o.country,
                            address: o.address,
                            notes: o.notes,
                          });
                        }}
                      >
                        Edit
                      </AdminButton>
                      <AdminButton
                        type="button"
                        variant="ghost"
                        onClick={async () => {
                          try {
                            await updateOrganizationFn({
                              data: {
                                organizationId: o.id,
                                expectedVersion: o.version,
                                archived: true,
                              },
                            });
                            toast.success("Organization archived.");
                            await loadCompanies();
                          } catch (err) {
                            if (isConflictError(err)) {
                              setConflictBanner(
                                err instanceof Error
                                  ? err.message
                                  : "Concurrent organization conflict.",
                              );
                            }
                            toast.error(err instanceof Error ? err.message : "Failed to archive.");
                          }
                        }}
                      >
                        Archive
                      </AdminButton>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {orgsPage && (
              <PaginationBar
                page={orgsPage.page}
                totalPages={orgsPage.totalPages}
                total={orgsPage.total}
                pageSize={orgsPage.pageSize}
                onPageChange={setOrgPageNum}
              />
            )}
          </AdminSection>

          <AdminSection title={`Contacts (${contactsPage?.total ?? 0})`}>
            <div style={{ display: "flex", gap: "0.5rem", marginBottom: "0.75rem" }}>
              <input
                placeholder="Search contacts…"
                value={contactQuery}
                onChange={(e) => {
                  setContactPageNum(1);
                  setContactQuery(e.target.value);
                }}
              />
            </div>
            {permissions?.canWrite && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!contactName.trim()) return;
                  try {
                    await createContactFn({
                      data: {
                        fullName: contactName.trim(),
                        email: contactEmail.trim(),
                        phone: contactPhone.trim(),
                        jobTitle: contactJobTitle.trim(),
                        ...(contactOrgId ? { organizationId: contactOrgId } : {}),
                      },
                    });
                    setContactName("");
                    setContactEmail("");
                    setContactPhone("");
                    setContactJobTitle("");
                    toast.success("Contact created.");
                    await Promise.all([loadCompanies(), loadOverview()]);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Failed to create contact.");
                  }
                }}
                style={{ display: "grid", gap: "0.45rem", marginBottom: "0.85rem" }}
              >
                <input
                  placeholder="Contact full name"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                />
                <div className="crm-form-row-2">
                  <input
                    placeholder="Email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                  />
                  <input
                    placeholder="Phone"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                  />
                </div>
                <div className="crm-form-row-2">
                  <input
                    placeholder="Job title"
                    value={contactJobTitle}
                    onChange={(e) => setContactJobTitle(e.target.value)}
                  />
                  <select value={contactOrgId} onChange={(e) => setContactOrgId(e.target.value)}>
                    <option value="">No organization</option>
                    {(orgsPage?.items ?? []).map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.legalName}
                      </option>
                    ))}
                  </select>
                </div>
                <AdminButton type="submit">
                  <Plus size={14} /> Add Contact
                </AdminButton>
              </form>
            )}

            <div style={{ display: "grid", gap: "0.45rem" }}>
              {(contactsPage?.items ?? []).map((c) => (
                <div
                  key={c.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "0.5rem",
                    padding: "0.55rem 0.7rem",
                    border: "1px solid var(--admin-border)",
                    borderRadius: "8px",
                    fontSize: "0.84rem",
                  }}
                >
                  <div style={{ minWidth: 0, flex: "1 1 180px" }}>
                    <strong>{c.fullName}</strong>
                    <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                      {c.jobTitle ? `${c.jobTitle} · ` : ""}
                      {c.email || c.phone || "No contact info"}
                      {c.organizationName ? ` · ${c.organizationName}` : ""}
                    </div>
                  </div>
                  {permissions?.canWrite && (
                    <div style={{ display: "flex", gap: "0.25rem", flexShrink: 0 }}>
                      <AdminButton
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setEditingContact(c);
                          setContactEditForm({
                            fullName: c.fullName,
                            email: c.email,
                            phone: c.phone,
                            jobTitle: c.jobTitle,
                            preferredChannel: c.preferredChannel || "Email",
                            organizationId: c.organizationId ?? "",
                            notes: c.notes,
                          });
                        }}
                      >
                        Edit
                      </AdminButton>
                      <AdminButton
                        type="button"
                        variant="ghost"
                        onClick={async () => {
                          try {
                            await updateContactFn({
                              data: {
                                contactId: c.id,
                                expectedVersion: c.version,
                                archived: true,
                              },
                            });
                            toast.success("Contact archived.");
                            await loadCompanies();
                          } catch (err) {
                            if (isConflictError(err)) {
                              setConflictBanner(
                                err instanceof Error ? err.message : "Concurrent contact conflict.",
                              );
                            }
                            toast.error(err instanceof Error ? err.message : "Failed to archive.");
                          }
                        }}
                      >
                        Archive
                      </AdminButton>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {contactsPage && (
              <PaginationBar
                page={contactsPage.page}
                totalPages={contactsPage.totalPages}
                total={contactsPage.total}
                pageSize={contactsPage.pageSize}
                onPageChange={setContactPageNum}
              />
            )}
          </AdminSection>
        </div>
      )}

      {/* ========================= 6. ACTIVITIES & FOLLOW-UPS ========================= */}
      {tab === "tasks" && (
        <div style={{ display: "grid", gap: "1rem" }}>
          {permissions?.canWrite && (
            <div className="admin-ui-grid-2">
              <AdminSection title="Schedule Follow-up Task">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!taskTitle.trim()) return;
                    try {
                      await createCrmTaskFn({
                        data: {
                          title: taskTitle.trim(),
                          taskType,
                          ...(taskDue ? { dueAt: new Date(taskDue).toISOString() } : {}),
                        },
                      });
                      setTaskTitle("");
                      setTaskDue("");
                      toast.success("Follow-up task scheduled.");
                      await Promise.all([loadActivitiesAndTasks(), loadOverview()]);
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : "Failed to create task.");
                    }
                  }}
                  style={{ display: "grid", gap: "0.5rem" }}
                >
                  <input
                    placeholder="Follow-up task title"
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                  />
                  <div className="crm-form-row-2">
                    <select value={taskType} onChange={(e) => setTaskType(e.target.value)}>
                      {CRM_TASK_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <input
                      type="datetime-local"
                      value={taskDue}
                      onChange={(e) => setTaskDue(e.target.value)}
                    />
                  </div>
                  <AdminButton type="submit">
                    <Plus size={14} /> Schedule Task
                  </AdminButton>
                </form>
              </AdminSection>

              <AdminSection title="Log CRM Activity">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!logActForm.entityId.trim() || !logActForm.summary.trim()) return;
                    try {
                      await createCrmActivityFn({ data: logActForm });
                      setLogActForm((prev) => ({ ...prev, summary: "" }));
                      toast.success("Activity logged.");
                      await loadActivitiesAndTasks();
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : "Failed to log activity.");
                    }
                  }}
                  style={{ display: "grid", gap: "0.5rem" }}
                >
                  <div className="crm-form-row-3">
                    <select
                      value={logActForm.entityType}
                      onChange={(e) =>
                        setLogActForm((prev) => ({
                          ...prev,
                          entityType: e.target.value as (typeof CRM_ENTITY_TYPES)[number],
                        }))
                      }
                    >
                      {CRM_ENTITY_TYPES.map((et) => (
                        <option key={et} value={et}>
                          {et}
                        </option>
                      ))}
                    </select>
                    <select
                      value={logActForm.activityType}
                      onChange={(e) =>
                        setLogActForm((prev) => ({
                          ...prev,
                          activityType: e.target.value as (typeof CRM_ACTIVITY_TYPES)[number],
                        }))
                      }
                    >
                      {CRM_ACTIVITY_TYPES.map((at) => (
                        <option key={at} value={at}>
                          {at}
                        </option>
                      ))}
                    </select>
                    <input
                      placeholder="Entity ID (lead-... / opp-...)"
                      value={logActForm.entityId}
                      onChange={(e) =>
                        setLogActForm((prev) => ({ ...prev, entityId: e.target.value }))
                      }
                    />
                  </div>
                  <input
                    placeholder="Activity summary…"
                    value={logActForm.summary}
                    onChange={(e) =>
                      setLogActForm((prev) => ({ ...prev, summary: e.target.value }))
                    }
                  />
                  <AdminButton type="submit">
                    <Plus size={14} /> Log Activity
                  </AdminButton>
                </form>
              </AdminSection>
            </div>
          )}

          <AdminSection title={`Follow-up Tasks (${tasksPage?.total ?? 0})`}>
            <div className="filter-tabs" style={{ marginBottom: "0.75rem" }}>
              {(["all", "open", "overdue", "completed"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  className={taskFilter === f ? "active" : ""}
                  onClick={() => {
                    setTaskPageNum(1);
                    setTaskFilter(f);
                  }}
                >
                  {f[0]!.toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
            <div style={{ display: "grid", gap: "0.45rem" }}>
              {(tasksPage?.items ?? []).map((t) => (
                <div
                  key={t.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "0.55rem 0.75rem",
                    border: "1px solid var(--admin-border)",
                    borderRadius: "8px",
                    fontSize: "0.84rem",
                  }}
                >
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={!permissions?.canWrite}
                    style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}
                    onClick={async () => {
                      try {
                        await toggleTaskCompleteFn({
                          data: { taskId: t.id, completed: !t.completedAt },
                        });
                        await Promise.all([loadActivitiesAndTasks(), loadOverview()]);
                      } catch (err) {
                        toast.error(
                          err instanceof Error ? err.message : "Failed to update task status.",
                        );
                      }
                    }}
                  >
                    {t.completedAt ? (
                      <CheckCircle2 size={15} style={{ color: "#15803d" }} />
                    ) : (
                      <Circle size={15} />
                    )}
                    <span style={{ textDecoration: t.completedAt ? "line-through" : "none" }}>
                      {t.title}
                    </span>
                  </button>
                  <div style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
                    {t.dueAt && (
                      <span style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                        Due {new Date(t.dueAt).toLocaleDateString()}
                      </span>
                    )}
                    {t.isOverdue && <AdminStatusBadge tone="danger">Overdue</AdminStatusBadge>}
                    <AdminStatusBadge>{t.taskType}</AdminStatusBadge>
                  </div>
                </div>
              ))}
            </div>
            {tasksPage && (
              <PaginationBar
                page={tasksPage.page}
                totalPages={tasksPage.totalPages}
                total={tasksPage.total}
                pageSize={tasksPage.pageSize}
                onPageChange={setTaskPageNum}
              />
            )}
          </AdminSection>

          <AdminSection title={`Unified Activity Timeline (${activitiesPage?.total ?? 0})`}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: "0.5rem",
                marginBottom: "0.75rem",
              }}
            >
              <input
                placeholder="Search timeline…"
                value={activityQuery}
                onChange={(e) => {
                  setActivityPageNum(1);
                  setActivityQuery(e.target.value);
                }}
              />
              <select
                value={activityEntityType}
                onChange={(e) => {
                  setActivityPageNum(1);
                  setActivityEntityType(e.target.value);
                }}
              >
                <option value="All">All Entities</option>
                {CRM_ENTITY_TYPES.map((et) => (
                  <option key={et} value={et}>
                    {et}
                  </option>
                ))}
              </select>
              <select
                value={activityTypeFilter}
                onChange={(e) => {
                  setActivityPageNum(1);
                  setActivityTypeFilter(e.target.value);
                }}
              >
                <option value="All">All Activity Types</option>
                {CRM_ACTIVITY_TYPES.map((at) => (
                  <option key={at} value={at}>
                    {at}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: "grid", gap: "0.45rem" }}>
              {(activitiesPage?.items ?? []).map((act) => (
                <div
                  key={`${act.sourceTable}-${act.id}`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "0.75rem",
                    flexWrap: "wrap",
                    padding: "0.55rem 0.75rem",
                    border: "1px solid var(--admin-border)",
                    borderRadius: "8px",
                    fontSize: "0.84rem",
                  }}
                >
                  <div>
                    <AdminStatusBadge>{act.entityType}</AdminStatusBadge>{" "}
                    <AdminStatusBadge tone={act.activityType === "merge" ? "warning" : "default"}>
                      {act.activityType}
                    </AdminStatusBadge>{" "}
                    <span>{act.summary}</span>
                    <div style={{ fontSize: "0.74rem", color: "var(--admin-ink-soft)" }}>
                      ID: {act.entityId}
                      {act.actorName ? ` · By ${act.actorName}` : ""}
                    </div>
                  </div>
                  <span style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
                    {new Date(act.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
            {activitiesPage && (
              <PaginationBar
                page={activitiesPage.page}
                totalPages={activitiesPage.totalPages}
                total={activitiesPage.total}
                pageSize={activitiesPage.pageSize}
                onPageChange={setActivityPageNum}
              />
            )}
          </AdminSection>
        </div>
      )}

      {/* ========================= 7. CLIENTS ========================= */}
      {tab === "clients" && (
        <AdminSection title={`Clients (${clientsPage?.total ?? 0})`}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: "0.5rem",
              flexWrap: "wrap",
              marginBottom: "0.85rem",
            }}
          >
            <input
              placeholder="Search clients by company, contact, email, industry…"
              value={clientQuery}
              onChange={(e) => {
                setClientPageNum(1);
                setClientQuery(e.target.value);
              }}
              style={{ flex: "1 1 220px", maxWidth: "360px", minWidth: 0 }}
            />
            {permissions?.canConvertClient && (
              <AdminButton type="button" onClick={() => setCreateClientOpen(true)}>
                <Plus size={14} /> New Client
              </AdminButton>
            )}
          </div>

          {!clientsPage ? (
            <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>Loading clients…</p>
          ) : clientsPage.items.length === 0 ? (
            <AdminEmptyState
              title="No clients yet"
              description="Convert a qualified lead from Lead Inbox or create a client profile directly."
            />
          ) : (
            <>
              <div className="admin-table-wrap">
                <table
                  className="admin-table"
                  style={{ width: "100%", borderCollapse: "collapse" }}
                >
                  <thead>
                    <tr>
                      <th>Company</th>
                      <th>Primary Contact</th>
                      <th>Industry / Phone</th>
                      <th>Linked Records</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientsPage.items.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <strong>{c.companyName}</strong>
                          <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                            {c.website || c.country}
                          </div>
                        </td>
                        <td style={{ fontSize: "0.82rem" }}>
                          <div>{c.contactName || "—"}</div>
                          <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                            {c.email}
                          </div>
                        </td>
                        <td style={{ fontSize: "0.82rem" }}>
                          <div>{c.industry || "—"}</div>
                          <div style={{ fontSize: "0.75rem", color: "var(--admin-ink-soft)" }}>
                            {c.phone || "—"}
                          </div>
                        </td>
                        <td style={{ fontSize: "0.78rem" }}>
                          {c.opportunityCount ?? 0} deals · {c.proposalCount ?? 0} proposals ·{" "}
                          {c.contractCount ?? 0} contracts
                        </td>
                        <td>
                          <AdminStatusBadge tone={c.status === "Active" ? "success" : "default"}>
                            {c.status}
                          </AdminStatusBadge>
                        </td>
                        <td>
                          <AdminButton
                            type="button"
                            variant="secondary"
                            onClick={() => void openClientDrawer(c.id)}
                          >
                            Manage
                          </AdminButton>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                page={clientsPage.page}
                totalPages={clientsPage.totalPages}
                total={clientsPage.total}
                pageSize={clientsPage.pageSize}
                onPageChange={setClientPageNum}
              />
            </>
          )}
        </AdminSection>
      )}

      {/* ========================= 8. PROPOSALS TAB ========================= */}
      {tab === "proposals" && (
        <div style={{ minWidth: 0 }}>
          {proposalsSlot ?? (
            <ProposalsManager
              initialOpportunityId={selectedProposalOppId ?? ""}
              initialClientId={selectedProposalClientId ?? ""}
              initialCreateOpen={Boolean(selectedProposalOppId || selectedProposalClientId)}
              prefillTrigger={proposalPrefillSeq}
            />
          )}
        </div>
      )}

      {/* ========================= 9. REPORTS ========================= */}
      {tab === "reports" && (
        <div style={{ display: "grid", gap: "1rem" }}>
          <AdminSection title="Pipeline & Revenue Reports (SQL Aggregated)">
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: "0.55rem",
                marginBottom: "1rem",
              }}
            >
              <input
                type="date"
                aria-label="Report date from"
                value={reportFilters.dateFrom}
                onChange={(e) =>
                  setReportFilters((prev) => ({ ...prev, dateFrom: e.target.value }))
                }
              />
              <input
                type="date"
                aria-label="Report date to"
                value={reportFilters.dateTo}
                onChange={(e) => setReportFilters((prev) => ({ ...prev, dateTo: e.target.value }))}
              />
              <select
                aria-label="Report currency"
                value={reportFilters.currency}
                onChange={(e) =>
                  setReportFilters((prev) => ({ ...prev, currency: e.target.value }))
                }
              >
                <option value="All">All Currencies</option>
                {CRM_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                aria-label="Report division"
                value={reportFilters.serviceDivision}
                onChange={(e) =>
                  setReportFilters((prev) => ({ ...prev, serviceDivision: e.target.value }))
                }
              >
                <option value="All">All Divisions</option>
                {divisionsList.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                aria-label="Report owner"
                value={reportFilters.ownerUserId}
                onChange={(e) =>
                  setReportFilters((prev) => ({ ...prev, ownerUserId: e.target.value }))
                }
              >
                <option value="All">All Owners</option>
                {assignees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>

            {reportsLoading || !reports ? (
              <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>Running SQL aggregations…</p>
            ) : (
              <div style={{ display: "grid", gap: "1rem" }}>
                <div className="admin-ui-grid-2">
                  <AdminCard>
                    <h3 style={{ marginTop: 0, fontSize: "0.95rem", color: "#5b21b6" }}>
                      Forecasted / Weighted Pipeline (Open Deals Only)
                    </h3>
                    <p
                      style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)", marginTop: 0 }}
                    >
                      Forecast Only — Excluded from Closed Won / Recognized Revenue.
                    </p>
                    {!permissions?.canViewValues ? (
                      <p style={{ margin: 0, fontSize: "0.84rem" }}>
                        Restricted (requires crm:view_values).
                      </p>
                    ) : Object.keys(reports.forecastedPipelineByCurrency).length === 0 ? (
                      <p style={{ margin: 0, fontSize: "0.84rem" }}>No open pipeline deals.</p>
                    ) : (
                      <div style={{ display: "grid", gap: "0.4rem" }}>
                        {Object.entries(reports.forecastedPipelineByCurrency).map(
                          ([cur, stats]) => (
                            <div
                              key={cur}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                fontSize: "0.85rem",
                              }}
                            >
                              <span>
                                <strong>{cur}</strong> ({stats.dealCount} open)
                              </span>
                              <span>
                                Raw: {formatMoneyCents(stats.rawPipelineCents, cur)} · Weighted:{" "}
                                <strong>
                                  {formatMoneyCents(stats.weightedForecastCents, cur)}
                                </strong>
                              </span>
                            </div>
                          ),
                        )}
                      </div>
                    )}
                  </AdminCard>

                  <AdminCard>
                    <h3 style={{ marginTop: 0, fontSize: "0.95rem", color: "#15803d" }}>
                      Closed Won / Recognized Revenue
                    </h3>
                    <p
                      style={{ fontSize: "0.76rem", color: "var(--admin-ink-soft)", marginTop: 0 }}
                    >
                      Includes only deals in stage &ldquo;Closed Won&rdquo;. Never includes open
                      pipeline.
                    </p>
                    {!permissions?.canViewValues ? (
                      <p style={{ margin: 0, fontSize: "0.84rem" }}>
                        Restricted (requires crm:view_values).
                      </p>
                    ) : Object.keys(reports.closedWonByCurrency).length === 0 ? (
                      <p style={{ margin: 0, fontSize: "0.84rem" }}>No Closed Won deals yet.</p>
                    ) : (
                      <div style={{ display: "grid", gap: "0.4rem" }}>
                        {Object.entries(reports.closedWonByCurrency).map(([cur, stats]) => (
                          <div
                            key={cur}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              fontSize: "0.85rem",
                            }}
                          >
                            <span>
                              <strong>{cur}</strong> ({stats.dealCount} won)
                            </span>
                            <strong>{formatMoneyCents(stats.recognizedRevenueCents, cur)}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </AdminCard>
                </div>

                <div className="admin-ui-grid-2">
                  <AdminCard>
                    <h3 style={{ marginTop: 0, fontSize: "0.92rem" }}>By Stage</h3>
                    <div className="admin-table-wrap">
                      <table className="admin-table" style={{ width: "100%" }}>
                        <thead>
                          <tr>
                            <th>Stage</th>
                            <th>Deals</th>
                            <th>Raw</th>
                            <th>Weighted</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reports.byStage.map((r) => (
                            <tr key={r.stage}>
                              <td>{r.stage}</td>
                              <td>{r.dealCount}</td>
                              <td>
                                {permissions?.canViewValues
                                  ? formatMoneyCents(r.rawValueCents, crmSettings.defaultCurrency)
                                  : "—"}
                              </td>
                              <td>
                                {permissions?.canViewValues
                                  ? formatMoneyCents(
                                      r.weightedValueCents,
                                      crmSettings.defaultCurrency,
                                    )
                                  : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </AdminCard>

                  <AdminCard>
                    <h3 style={{ marginTop: 0, fontSize: "0.92rem" }}>Leads by Source</h3>
                    <div className="admin-table-wrap">
                      <table className="admin-table" style={{ width: "100%" }}>
                        <thead>
                          <tr>
                            <th>Source</th>
                            <th>Leads</th>
                            <th>Qualified</th>
                            <th>Won</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reports.bySource.map((r) => (
                            <tr key={r.source}>
                              <td>{r.source}</td>
                              <td>{r.leadCount}</td>
                              <td>{r.qualifiedCount}</td>
                              <td>{r.wonCount}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </AdminCard>
                </div>

                <div className="admin-ui-grid-2">
                  <AdminCard>
                    <h3 style={{ marginTop: 0, fontSize: "0.92rem" }}>By Owner</h3>
                    <div className="admin-table-wrap">
                      <table className="admin-table" style={{ width: "100%" }}>
                        <thead>
                          <tr>
                            <th>Owner</th>
                            <th>Opps</th>
                            <th>Won</th>
                            <th>Forecast (Weighted)</th>
                            <th>Closed Won</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reports.byOwner.map((r) => (
                            <tr key={r.ownerUserId ?? "unassigned"}>
                              <td>{r.ownerName}</td>
                              <td>{r.oppCount}</td>
                              <td>{r.wonCount}</td>
                              <td>
                                {permissions?.canViewValues
                                  ? formatMoneyCents(
                                      r.weightedForecastCents,
                                      crmSettings.defaultCurrency,
                                    )
                                  : "—"}
                              </td>
                              <td>
                                {permissions?.canViewValues
                                  ? formatMoneyCents(r.closedWonCents, crmSettings.defaultCurrency)
                                  : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </AdminCard>

                  <AdminCard>
                    <h3 style={{ marginTop: 0, fontSize: "0.92rem" }}>By Month</h3>
                    <div className="admin-table-wrap">
                      <table className="admin-table" style={{ width: "100%" }}>
                        <thead>
                          <tr>
                            <th>Month</th>
                            <th>Leads</th>
                            <th>Opps</th>
                            <th>Won</th>
                            <th>Forecast Open</th>
                            <th>Closed Won</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reports.byMonth.map((r) => (
                            <tr key={r.month}>
                              <td>{r.month}</td>
                              <td>{r.leadsCreated}</td>
                              <td>{r.oppsCreated}</td>
                              <td>{r.closedWonCount}</td>
                              <td>
                                {permissions?.canViewValues
                                  ? formatMoneyCents(
                                      r.forecastedOpenCents,
                                      crmSettings.defaultCurrency,
                                    )
                                  : "—"}
                              </td>
                              <td>
                                {permissions?.canViewValues
                                  ? formatMoneyCents(r.closedWonCents, crmSettings.defaultCurrency)
                                  : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </AdminCard>
                </div>
              </div>
            )}
          </AdminSection>
        </div>
      )}

      {/* ========================= 10. SETTINGS ========================= */}
      {tab === "settings" && (
        <AdminSection title="CRM Settings">
          <form onSubmit={handleSaveSettings} style={{ display: "grid", gap: "1rem" }}>
            <div className="admin-ui-grid-2">
              <AdminCard>
                <h3 style={{ marginTop: 0, fontSize: "0.92rem" }}>Service Divisions</h3>
                <div style={{ display: "flex", gap: "0.45rem", marginBottom: "0.6rem" }}>
                  <input
                    placeholder="Add division…"
                    value={newDivisionInput}
                    disabled={!permissions?.canManageSettings}
                    onChange={(e) => setNewDivisionInput(e.target.value)}
                  />
                  <AdminButton
                    type="button"
                    variant="secondary"
                    disabled={!permissions?.canManageSettings}
                    onClick={() => {
                      const val = newDivisionInput.trim();
                      if (!val) return;
                      setCrmSettings((prev) => ({
                        ...prev,
                        divisions: Array.from(new Set([...prev.divisions, val])),
                      }));
                      setNewDivisionInput("");
                    }}
                  >
                    Add
                  </AdminButton>
                </div>
                <div style={{ display: "grid", gap: "0.35rem" }}>
                  {crmSettings.divisions.map((div) => (
                    <div
                      key={div}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "0.35rem 0.6rem",
                        border: "1px solid var(--admin-border)",
                        borderRadius: "6px",
                        fontSize: "0.82rem",
                      }}
                    >
                      <span>{div}</span>
                      {permissions?.canManageSettings && crmSettings.divisions.length > 1 && (
                        <button
                          type="button"
                          className="btn-ghost"
                          aria-label={`Remove ${div}`}
                          onClick={() =>
                            setCrmSettings((prev) => ({
                              ...prev,
                              divisions: prev.divisions.filter((d) => d !== div),
                            }))
                          }
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </AdminCard>

              <AdminCard>
                <h3 style={{ marginTop: 0, fontSize: "0.92rem" }}>Currencies & SLA Thresholds</h3>
                <div style={{ display: "grid", gap: "0.65rem", fontSize: "0.84rem" }}>
                  <label style={{ display: "grid", gap: "0.25rem" }}>
                    <span>Default Currency</span>
                    <select
                      disabled={!permissions?.canManageSettings}
                      value={crmSettings.defaultCurrency}
                      onChange={(e) =>
                        setCrmSettings((prev) => ({
                          ...prev,
                          defaultCurrency: e.target.value as CrmCurrency,
                        }))
                      }
                    >
                      {CRM_CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label style={{ display: "grid", gap: "0.25rem" }}>
                    <span>Lead First-Response SLA (hours)</span>
                    <input
                      type="number"
                      min={1}
                      max={720}
                      disabled={!permissions?.canManageSettings}
                      value={crmSettings.slaLeadResponseHours}
                      onChange={(e) =>
                        setCrmSettings((prev) => ({
                          ...prev,
                          slaLeadResponseHours: Number(e.target.value) || 24,
                        }))
                      }
                    />
                  </label>

                  <label style={{ display: "grid", gap: "0.25rem" }}>
                    <span>Task Overdue Grace Window (hours)</span>
                    <input
                      type="number"
                      min={0}
                      max={168}
                      disabled={!permissions?.canManageSettings}
                      value={crmSettings.slaTaskOverdueGraceHours}
                      onChange={(e) =>
                        setCrmSettings((prev) => ({
                          ...prev,
                          slaTaskOverdueGraceHours: Number(e.target.value) || 0,
                        }))
                      }
                    />
                  </label>
                </div>
              </AdminCard>
            </div>

            <AdminCard>
              <h3 style={{ marginTop: 0, fontSize: "0.92rem" }}>Default Stage Probabilities (%)</h3>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: "0.6rem",
                }}
              >
                {CRM_PIPELINE_STAGES.map((stage) => (
                  <label
                    key={stage}
                    style={{ display: "grid", gap: "0.25rem", fontSize: "0.82rem" }}
                  >
                    <span>{stage}</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={!permissions?.canManageSettings}
                      value={crmSettings.stageProbabilities[stage] ?? 0}
                      onChange={(e) =>
                        setCrmSettings((prev) => ({
                          ...prev,
                          stageProbabilities: {
                            ...prev.stageProbabilities,
                            [stage]: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                          },
                        }))
                      }
                    />
                  </label>
                ))}
              </div>
            </AdminCard>

            {permissions?.canManageSettings ? (
              <div>
                <AdminButton type="submit" disabled={savingSettings}>
                  {savingSettings ? "Saving…" : "Save CRM Settings"}
                </AdminButton>
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--admin-ink-soft)" }}>
                Read-only view. Editing CRM settings requires Administrator permissions
                (`crm:settings`).
              </p>
            )}
          </form>
        </AdminSection>
      )}

      {/* ========================= MODALS & DRAWERS ========================= */}

      {/* Create Lead Modal */}
      <Dialog.Root open={createLeadOpen} onOpenChange={setCreateLeadOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="admin-dialog-overlay" />
          <Dialog.Content className="admin-dialog-content" style={{ maxWidth: "560px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <Dialog.Title style={{ margin: 0 }}>Create CRM Lead</Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" className="btn-ghost" aria-label="Close">
                  <X size={16} />
                </button>
              </Dialog.Close>
            </div>
            <form
              onSubmit={handleCreateLead}
              style={{ display: "grid", gap: "0.65rem", marginTop: "0.85rem" }}
            >
              <div className="crm-form-row-2">
                <input
                  required
                  placeholder="Contact Name *"
                  value={newLeadForm.name}
                  onChange={(e) => setNewLeadForm((p) => ({ ...p, name: e.target.value }))}
                />
                <input
                  required
                  type="email"
                  placeholder="Email *"
                  value={newLeadForm.email}
                  onChange={(e) => setNewLeadForm((p) => ({ ...p, email: e.target.value }))}
                />
              </div>
              <div className="crm-form-row-2">
                <input
                  placeholder="Company"
                  value={newLeadForm.company}
                  onChange={(e) => setNewLeadForm((p) => ({ ...p, company: e.target.value }))}
                />
                <input
                  placeholder="Phone / Role"
                  value={newLeadForm.phoneOrRole}
                  onChange={(e) => setNewLeadForm((p) => ({ ...p, phoneOrRole: e.target.value }))}
                />
              </div>
              <div className="crm-form-row-2">
                <select
                  value={newLeadForm.serviceDivision}
                  onChange={(e) =>
                    setNewLeadForm((p) => ({ ...p, serviceDivision: e.target.value }))
                  }
                >
                  {divisionsList.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={newLeadForm.priority}
                  onChange={(e) =>
                    setNewLeadForm((p) => ({ ...p, priority: e.target.value as CrmLeadPriority }))
                  }
                >
                  {CRM_LEAD_PRIORITIES.map((pr) => (
                    <option key={pr} value={pr}>
                      {pr}
                    </option>
                  ))}
                </select>
              </div>
              <div className="crm-form-row-amount">
                <input
                  type="number"
                  min={0}
                  placeholder="Estimated budget (USD)"
                  value={newLeadForm.budgetDollars}
                  onChange={(e) => setNewLeadForm((p) => ({ ...p, budgetDollars: e.target.value }))}
                />
                <select
                  value={newLeadForm.currency}
                  onChange={(e) =>
                    setNewLeadForm((p) => ({ ...p, currency: e.target.value as CrmCurrency }))
                  }
                >
                  {CRM_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <input
                placeholder="Tags (comma-separated)"
                value={newLeadForm.tags}
                onChange={(e) => setNewLeadForm((p) => ({ ...p, tags: e.target.value }))}
              />
              <textarea
                rows={3}
                placeholder="Inquiry details / notes"
                value={newLeadForm.message}
                onChange={(e) => setNewLeadForm((p) => ({ ...p, message: e.target.value }))}
              />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                <Dialog.Close asChild>
                  <AdminButton type="button" variant="secondary">
                    Cancel
                  </AdminButton>
                </Dialog.Close>
                <AdminButton type="submit">Create Lead</AdminButton>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Lead Detail & Qualification Drawer */}
      <Dialog.Root open={Boolean(activeLead)} onOpenChange={(o) => !o && setActiveLead(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="admin-dialog-overlay" />
          <Dialog.Content
            className="admin-dialog-content"
            style={{ maxWidth: "680px", maxHeight: "90vh", overflowY: "auto" }}
          >
            {activeLead && (
              <>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "0.5rem",
                  }}
                >
                  <div>
                    <Dialog.Title style={{ margin: 0 }}>{activeLead.name}</Dialog.Title>
                    <Dialog.Description
                      style={{
                        margin: "0.15rem 0 0",
                        fontSize: "0.8rem",
                        color: "var(--admin-ink-soft)",
                      }}
                    >
                      {activeLead.id} · v{activeLead.version} · {activeLead.source}
                    </Dialog.Description>
                  </div>
                  <Dialog.Close asChild>
                    <button type="button" className="btn-ghost" aria-label="Close">
                      <X size={16} />
                    </button>
                  </Dialog.Close>
                </div>

                <div
                  style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap", margin: "0.75rem 0" }}
                >
                  {permissions?.canManageOpportunities && (
                    <AdminButton
                      type="button"
                      variant="secondary"
                      onClick={() => void handleQualifyLead(activeLead)}
                    >
                      <Briefcase size={13} /> Qualify to Opportunity
                    </AdminButton>
                  )}
                  {permissions?.canConvertClient && (
                    <AdminButton
                      type="button"
                      variant="secondary"
                      onClick={() => void handleConvertClient(activeLead.id)}
                    >
                      <UserCheck size={13} /> Convert to Client
                    </AdminButton>
                  )}
                  {permissions?.canWrite && (
                    <AdminButton
                      type="button"
                      variant="secondary"
                      onClick={() => void openDuplicateCheck(activeLead.id)}
                    >
                      <GitMerge size={13} /> Find Duplicates
                    </AdminButton>
                  )}
                </div>

                <form onSubmit={handleSaveLead} style={{ display: "grid", gap: "0.55rem" }}>
                  <div className="crm-form-row-2">
                    <input
                      disabled={!permissions?.canWrite}
                      value={leadEditForm.name}
                      onChange={(e) => setLeadEditForm((p) => ({ ...p, name: e.target.value }))}
                      placeholder="Name"
                    />
                    <input
                      disabled={!permissions?.canWrite}
                      value={leadEditForm.email}
                      onChange={(e) => setLeadEditForm((p) => ({ ...p, email: e.target.value }))}
                      placeholder="Email"
                    />
                  </div>
                  <div className="crm-form-row-2">
                    <input
                      disabled={!permissions?.canWrite}
                      value={leadEditForm.company}
                      onChange={(e) => setLeadEditForm((p) => ({ ...p, company: e.target.value }))}
                      placeholder="Company"
                    />
                    <input
                      disabled={!permissions?.canWrite}
                      value={leadEditForm.phoneOrRole}
                      onChange={(e) =>
                        setLeadEditForm((p) => ({ ...p, phoneOrRole: e.target.value }))
                      }
                      placeholder="Phone / Role"
                    />
                  </div>
                  <div className="crm-form-row-3">
                    <select
                      disabled={!permissions?.canWrite}
                      value={leadEditForm.status}
                      onChange={(e) =>
                        setLeadEditForm((p) => ({ ...p, status: e.target.value as CrmLeadStatus }))
                      }
                    >
                      {CRM_LEAD_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <select
                      disabled={!permissions?.canWrite}
                      value={leadEditForm.priority}
                      onChange={(e) =>
                        setLeadEditForm((p) => ({
                          ...p,
                          priority: e.target.value as CrmLeadPriority,
                        }))
                      }
                    >
                      {CRM_LEAD_PRIORITIES.map((pr) => (
                        <option key={pr} value={pr}>
                          {pr}
                        </option>
                      ))}
                    </select>
                    <select
                      disabled={!permissions?.canAssign}
                      value={leadEditForm.assignedUserId}
                      onChange={(e) =>
                        setLeadEditForm((p) => ({ ...p, assignedUserId: e.target.value }))
                      }
                    >
                      <option value="">Unassigned</option>
                      {assignees.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="crm-form-row-2">
                    <select
                      disabled={!permissions?.canWrite}
                      value={leadEditForm.serviceDivision}
                      onChange={(e) =>
                        setLeadEditForm((p) => ({ ...p, serviceDivision: e.target.value }))
                      }
                    >
                      <option value="">Select Division</option>
                      {divisionsList.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                    <input
                      disabled={!permissions?.canWrite}
                      value={leadEditForm.tagsText}
                      onChange={(e) => setLeadEditForm((p) => ({ ...p, tagsText: e.target.value }))}
                      placeholder="Tags (comma-separated)"
                    />
                  </div>
                  {permissions?.canViewValues && (
                    <div className="crm-form-row-amount">
                      <input
                        disabled={!permissions?.canWrite}
                        type="number"
                        min={0}
                        placeholder="Budget (whole currency)"
                        value={leadEditForm.budgetDollars}
                        onChange={(e) =>
                          setLeadEditForm((p) => ({ ...p, budgetDollars: e.target.value }))
                        }
                      />
                      <select
                        disabled={!permissions?.canWrite}
                        value={leadEditForm.currency}
                        onChange={(e) =>
                          setLeadEditForm((p) => ({
                            ...p,
                            currency: e.target.value as CrmCurrency,
                          }))
                        }
                      >
                        {CRM_CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <textarea
                    rows={3}
                    disabled={!permissions?.canWrite}
                    value={leadEditForm.message}
                    onChange={(e) => setLeadEditForm((p) => ({ ...p, message: e.target.value }))}
                  />
                  {permissions?.canWrite && (
                    <div style={{ display: "flex", justifyContent: "flex-end" }}>
                      <AdminButton type="submit">Save Lead Changes</AdminButton>
                    </div>
                  )}
                </form>

                <hr style={{ margin: "1rem 0", borderColor: "var(--admin-border)" }} />

                {permissions?.canWrite && (
                  <form
                    onSubmit={handleAddLeadNote}
                    style={{ display: "flex", gap: "0.5rem", marginBottom: "0.75rem" }}
                  >
                    <input
                      placeholder="Add internal note…"
                      value={leadNoteInput}
                      onChange={(e) => setLeadNoteInput(e.target.value)}
                    />
                    <AdminButton type="submit" variant="secondary">
                      Add Note
                    </AdminButton>
                  </form>
                )}

                <h4 style={{ margin: "0 0 0.5rem", fontSize: "0.86rem" }}>Activity Timeline</h4>
                <div style={{ display: "grid", gap: "0.4rem" }}>
                  {leadTimeline.length === 0 ? (
                    <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--admin-ink-soft)" }}>
                      No timeline events yet.
                    </p>
                  ) : (
                    leadTimeline.map((ev) => (
                      <div
                        key={`${ev.sourceTable}-${ev.id}`}
                        style={{
                          padding: "0.45rem 0.65rem",
                          border: "1px solid var(--admin-border)",
                          borderRadius: "6px",
                          fontSize: "0.8rem",
                        }}
                      >
                        <AdminStatusBadge>{ev.activityType}</AdminStatusBadge> {ev.summary}
                        <div style={{ fontSize: "0.72rem", color: "var(--admin-ink-soft)" }}>
                          {new Date(ev.createdAt).toLocaleString()}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Duplicate Lead Merge Modal */}
      <Dialog.Root open={mergeOpen} onOpenChange={setMergeOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="admin-dialog-overlay" />
          <Dialog.Content className="admin-dialog-content" style={{ maxWidth: "600px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <Dialog.Title style={{ margin: 0 }}>Duplicate Lead Merge</Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" className="btn-ghost" aria-label="Close">
                  <X size={16} />
                </button>
              </Dialog.Close>
            </div>
            {dupLoading ? (
              <p style={{ color: "var(--admin-ink-soft)" }}>Scanning for duplicates…</p>
            ) : dupGroups.length === 0 ? (
              <p style={{ color: "var(--admin-ink-soft)" }}>No duplicate active leads detected.</p>
            ) : (
              <form
                onSubmit={handleMergeDuplicates}
                style={{ display: "grid", gap: "0.75rem", marginTop: "0.75rem" }}
              >
                {dupGroups.map((g) => {
                  const allInGroup = [g.lead, ...g.candidates];
                  return (
                    <div
                      key={g.lead.id}
                      style={{
                        padding: "0.65rem",
                        border: "1px solid var(--admin-border)",
                        borderRadius: "8px",
                        fontSize: "0.82rem",
                      }}
                    >
                      <strong>{g.matchReason}</strong>
                      <div style={{ display: "grid", gap: "0.3rem", marginTop: "0.4rem" }}>
                        {allInGroup.map((item) => (
                          <div key={item.id}>
                            <code>{item.id}</code> — {item.name} ({item.email}) · {item.status}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
                <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.83rem" }}>
                  <span>Target Lead ID (Keep)</span>
                  <input
                    required
                    value={mergeTargetId}
                    onChange={(e) => setMergeTargetId(e.target.value)}
                  />
                </label>
                <label style={{ display: "grid", gap: "0.25rem", fontSize: "0.83rem" }}>
                  <span>Source Lead ID (Merge & Archive)</span>
                  <input
                    required
                    value={mergeSourceId}
                    onChange={(e) => setMergeSourceId(e.target.value)}
                  />
                </label>
                <p style={{ margin: 0, fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
                  Transactional merge locks both rows (`FOR UPDATE`), re-parents events,
                  opportunities, contacts, tasks, contracts, clients, email threads, and chatbot
                  leads, merges tags/notes, and soft-archives the source lead.
                </p>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                  <Dialog.Close asChild>
                    <AdminButton type="button" variant="secondary">
                      Cancel
                    </AdminButton>
                  </Dialog.Close>
                  <AdminButton type="submit" variant="danger">
                    <GitMerge size={14} /> Merge Leads
                  </AdminButton>
                </div>
              </form>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Opportunity Detail & Edit Drawer */}
      <Dialog.Root open={Boolean(activeOpp)} onOpenChange={(o) => !o && setActiveOpp(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="admin-dialog-overlay" />
          <Dialog.Content
            className="admin-dialog-content"
            style={{ maxWidth: "600px", maxHeight: "90vh", overflowY: "auto" }}
          >
            {activeOpp && (
              <>
                <div
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                >
                  <div>
                    <Dialog.Title style={{ margin: 0 }}>{activeOpp.title}</Dialog.Title>
                    <Dialog.Description
                      style={{
                        margin: "0.15rem 0 0",
                        fontSize: "0.8rem",
                        color: "var(--admin-ink-soft)",
                      }}
                    >
                      {activeOpp.id} · v{activeOpp.version}
                    </Dialog.Description>
                  </div>
                  <Dialog.Close asChild>
                    <button type="button" className="btn-ghost" aria-label="Close">
                      <X size={16} />
                    </button>
                  </Dialog.Close>
                </div>

                {permissions?.canWriteProposals && (
                  <div style={{ margin: "0.75rem 0" }}>
                    <AdminButton
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        const oppId = activeOpp.id;
                        const clientId = activeOpp.clientId ?? null;
                        setActiveOpp(null);
                        switchTab("proposals", oppId, clientId);
                      }}
                    >
                      <FileText size={14} /> Create Proposal for This Opportunity
                    </AdminButton>
                  </div>
                )}

                <form onSubmit={handleSaveOpportunity} style={{ display: "grid", gap: "0.6rem" }}>
                  <input
                    required
                    disabled={!permissions?.canManageOpportunities}
                    value={oppEditForm.title}
                    onChange={(e) => setOppEditForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Opportunity Title"
                  />
                  <div className="crm-form-row-2">
                    <select
                      disabled={!permissions?.canManageOpportunities}
                      value={oppEditForm.stage}
                      onChange={(e) => setOppEditForm((p) => ({ ...p, stage: e.target.value }))}
                    >
                      {CRM_PIPELINE_STAGES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <select
                      disabled={!permissions?.canManageOpportunities}
                      value={oppEditForm.serviceDivision}
                      onChange={(e) =>
                        setOppEditForm((p) => ({ ...p, serviceDivision: e.target.value }))
                      }
                    >
                      <option value="">Select Division</option>
                      {divisionsList.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  {permissions?.canViewValues && (
                    <div className="crm-form-row-3">
                      <input
                        disabled={!permissions?.canManageOpportunities}
                        type="number"
                        min={0}
                        placeholder="Deal value (whole currency)"
                        value={oppEditForm.valueDollars}
                        onChange={(e) =>
                          setOppEditForm((p) => ({ ...p, valueDollars: e.target.value }))
                        }
                      />
                      <select
                        disabled={!permissions?.canManageOpportunities}
                        value={oppEditForm.currency}
                        onChange={(e) =>
                          setOppEditForm((p) => ({
                            ...p,
                            currency: e.target.value as CrmCurrency,
                          }))
                        }
                      >
                        {CRM_CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <input
                        disabled={!permissions?.canManageOpportunities}
                        type="number"
                        min={0}
                        max={100}
                        placeholder="Prob %"
                        value={oppEditForm.probability}
                        onChange={(e) =>
                          setOppEditForm((p) => ({
                            ...p,
                            probability: Number(e.target.value) || 0,
                          }))
                        }
                      />
                    </div>
                  )}
                  <div className="crm-form-row-2">
                    <input
                      disabled={!permissions?.canManageOpportunities}
                      type="date"
                      value={oppEditForm.expectedCloseDate}
                      onChange={(e) =>
                        setOppEditForm((p) => ({ ...p, expectedCloseDate: e.target.value }))
                      }
                    />
                    <select
                      disabled={!permissions?.canAssign}
                      value={oppEditForm.ownerUserId}
                      onChange={(e) =>
                        setOppEditForm((p) => ({ ...p, ownerUserId: e.target.value }))
                      }
                    >
                      <option value="">Unassigned</option>
                      {assignees.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {oppEditForm.stage === "Closed Lost" && (
                    <input
                      disabled={!permissions?.canManageOpportunities}
                      placeholder="Lost reason"
                      value={oppEditForm.lostReason}
                      onChange={(e) =>
                        setOppEditForm((p) => ({ ...p, lostReason: e.target.value }))
                      }
                    />
                  )}
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                    {permissions?.canManageOpportunities && (
                      <AdminButton
                        type="button"
                        variant="danger"
                        onClick={async () => {
                          try {
                            await archiveOpportunityFn({
                              data: {
                                opportunityId: activeOpp.id,
                                expectedVersion: activeOpp.version,
                                archived: true,
                              },
                            });
                            toast.success("Opportunity archived.");
                            setActiveOpp(null);
                            await Promise.all([
                              loadOpportunities(),
                              loadPipeline(),
                              loadOverview(),
                            ]);
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Failed to archive.");
                          }
                        }}
                      >
                        Archive
                      </AdminButton>
                    )}
                    {permissions?.canManageOpportunities && (
                      <AdminButton type="submit">Save Opportunity</AdminButton>
                    )}
                  </div>
                </form>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Create Client Modal */}
      <Dialog.Root open={createClientOpen} onOpenChange={setCreateClientOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="admin-dialog-overlay" />
          <Dialog.Content className="admin-dialog-content" style={{ maxWidth: "560px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <Dialog.Title style={{ margin: 0 }}>Create Client</Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" className="btn-ghost" aria-label="Close">
                  <X size={16} />
                </button>
              </Dialog.Close>
            </div>
            <form
              onSubmit={handleCreateClientSubmit}
              style={{ display: "grid", gap: "0.55rem", marginTop: "0.75rem" }}
            >
              <input
                required
                placeholder="Company Name *"
                value={newClientForm.companyName}
                onChange={(e) => setNewClientForm((p) => ({ ...p, companyName: e.target.value }))}
              />
              <div className="crm-form-row-2">
                <input
                  placeholder="Contact Name"
                  value={newClientForm.contactName}
                  onChange={(e) => setNewClientForm((p) => ({ ...p, contactName: e.target.value }))}
                />
                <input
                  required
                  type="email"
                  placeholder="Email *"
                  value={newClientForm.email}
                  onChange={(e) => setNewClientForm((p) => ({ ...p, email: e.target.value }))}
                />
              </div>
              <div className="crm-form-row-2">
                <input
                  placeholder="Phone"
                  value={newClientForm.phone}
                  onChange={(e) => setNewClientForm((p) => ({ ...p, phone: e.target.value }))}
                />
                <input
                  placeholder="Website"
                  value={newClientForm.website}
                  onChange={(e) => setNewClientForm((p) => ({ ...p, website: e.target.value }))}
                />
              </div>
              <div className="crm-form-row-2">
                <input
                  placeholder="Industry"
                  value={newClientForm.industry}
                  onChange={(e) => setNewClientForm((p) => ({ ...p, industry: e.target.value }))}
                />
                <input
                  placeholder="Country"
                  value={newClientForm.country}
                  onChange={(e) => setNewClientForm((p) => ({ ...p, country: e.target.value }))}
                />
              </div>
              <textarea
                rows={2}
                placeholder="Notes"
                value={newClientForm.notes}
                onChange={(e) => setNewClientForm((p) => ({ ...p, notes: e.target.value }))}
              />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                <Dialog.Close asChild>
                  <AdminButton type="button" variant="secondary">
                    Cancel
                  </AdminButton>
                </Dialog.Close>
                <AdminButton type="submit">Create Client</AdminButton>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Client Detail Drawer */}
      <Dialog.Root
        open={Boolean(activeClientDetail)}
        onOpenChange={(o) => !o && setActiveClientDetail(null)}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="admin-dialog-overlay" />
          <Dialog.Content
            className="admin-dialog-content"
            style={{ maxWidth: "660px", maxHeight: "90vh", overflowY: "auto" }}
          >
            {activeClientDetail && (
              <>
                <div
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                >
                  <div>
                    <Dialog.Title style={{ margin: 0 }}>
                      {activeClientDetail.client.companyName}
                    </Dialog.Title>
                    <Dialog.Description
                      style={{
                        margin: "0.15rem 0 0",
                        fontSize: "0.8rem",
                        color: "var(--admin-ink-soft)",
                      }}
                    >
                      {activeClientDetail.client.id} · v{activeClientDetail.client.version}
                    </Dialog.Description>
                  </div>
                  <Dialog.Close asChild>
                    <button type="button" className="btn-ghost" aria-label="Close">
                      <X size={16} />
                    </button>
                  </Dialog.Close>
                </div>

                <form
                  onSubmit={handleSaveClient}
                  style={{ display: "grid", gap: "0.55rem", marginTop: "0.75rem" }}
                >
                  <div className="crm-form-row-2">
                    <input
                      disabled={!permissions?.canConvertClient}
                      value={clientEditForm.companyName}
                      onChange={(e) =>
                        setClientEditForm((p) => ({ ...p, companyName: e.target.value }))
                      }
                      placeholder="Company Name"
                    />
                    <input
                      disabled={!permissions?.canConvertClient}
                      value={clientEditForm.contactName}
                      onChange={(e) =>
                        setClientEditForm((p) => ({ ...p, contactName: e.target.value }))
                      }
                      placeholder="Contact Name"
                    />
                  </div>
                  <div className="crm-form-row-2">
                    <input
                      disabled={!permissions?.canConvertClient}
                      value={clientEditForm.email}
                      onChange={(e) => setClientEditForm((p) => ({ ...p, email: e.target.value }))}
                      placeholder="Email"
                    />
                    <input
                      disabled={!permissions?.canConvertClient}
                      value={clientEditForm.phone}
                      onChange={(e) => setClientEditForm((p) => ({ ...p, phone: e.target.value }))}
                      placeholder="Phone"
                    />
                  </div>
                  <div className="crm-form-row-2">
                    <input
                      disabled={!permissions?.canConvertClient}
                      value={clientEditForm.website}
                      onChange={(e) =>
                        setClientEditForm((p) => ({ ...p, website: e.target.value }))
                      }
                      placeholder="Website"
                    />
                    <input
                      disabled={!permissions?.canConvertClient}
                      value={clientEditForm.industry}
                      onChange={(e) =>
                        setClientEditForm((p) => ({ ...p, industry: e.target.value }))
                      }
                      placeholder="Industry"
                    />
                  </div>
                  <div className="crm-form-row-2">
                    <input
                      disabled={!permissions?.canConvertClient}
                      value={clientEditForm.country}
                      onChange={(e) =>
                        setClientEditForm((p) => ({ ...p, country: e.target.value }))
                      }
                      placeholder="Country"
                    />
                    <select
                      disabled={!permissions?.canConvertClient}
                      value={clientEditForm.status}
                      onChange={(e) => setClientEditForm((p) => ({ ...p, status: e.target.value }))}
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                      <option value="Prospect">Prospect</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    disabled={!permissions?.canConvertClient}
                    value={clientEditForm.notes}
                    onChange={(e) => setClientEditForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Notes"
                  />
                  {permissions?.canConvertClient && (
                    <div style={{ display: "flex", justifyContent: "flex-end" }}>
                      <AdminButton type="submit">Save Client Profile</AdminButton>
                    </div>
                  )}
                </form>

                <hr style={{ margin: "1rem 0", borderColor: "var(--admin-border)" }} />

                <div style={{ display: "grid", gap: "0.65rem", fontSize: "0.82rem" }}>
                  {activeClientDetail.linkedLead && (
                    <div>
                      <strong>Origin Lead:</strong> {activeClientDetail.linkedLead.name} (
                      {activeClientDetail.linkedLead.email}) ·{" "}
                      <AdminStatusBadge>{activeClientDetail.linkedLead.source}</AdminStatusBadge>
                    </div>
                  )}
                  <div>
                    <strong>
                      Linked Opportunities ({activeClientDetail.opportunities.length})
                    </strong>
                    {activeClientDetail.opportunities.map((o) => (
                      <div key={o.id}>
                        {o.title} · <AdminStatusBadge>{o.stage}</AdminStatusBadge>{" "}
                        {permissions?.canViewValues
                          ? formatMoneyCents(o.valueCents, o.currency)
                          : ""}
                      </div>
                    ))}
                  </div>
                  <div>
                    <strong>Linked Proposals ({activeClientDetail.proposals.length})</strong>
                    {activeClientDetail.proposals.map((p) => (
                      <div key={p.id}>
                        {p.referenceCode} — {p.title} ·{" "}
                        <AdminStatusBadge>{p.status}</AdminStatusBadge>{" "}
                        {permissions?.canViewValues
                          ? formatMoneyCents(p.totalCents, p.currency)
                          : ""}
                      </div>
                    ))}
                  </div>
                  <div>
                    <strong>Linked Contracts ({activeClientDetail.contracts.length})</strong>
                    {activeClientDetail.contracts.map((c) => (
                      <div key={c.id}>
                        {c.title} ({c.category}) · <AdminStatusBadge>{c.status}</AdminStatusBadge>
                      </div>
                    ))}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "0.45rem",
                      marginTop: "0.35rem",
                    }}
                  >
                    {permissions?.canWriteProposals && (
                      <AdminButton
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          const oppId = activeClientDetail.opportunities[0]?.id ?? null;
                          const clientId = activeClientDetail.client.id;
                          setActiveClientDetail(null);
                          switchTab("proposals", oppId, clientId);
                        }}
                      >
                        <FileText size={14} /> Prepare Commercial Proposal
                      </AdminButton>
                    )}
                    <a
                      href="/admin/portal"
                      className="btn-secondary"
                      style={{ minHeight: "34px", padding: "0 0.75rem", fontSize: "0.8rem" }}
                    >
                      Portal Access
                    </a>
                    <a
                      href="/admin/projects"
                      className="btn-secondary"
                      style={{ minHeight: "34px", padding: "0 0.75rem", fontSize: "0.8rem" }}
                    >
                      Projects
                    </a>
                    <a
                      href="/admin/finance"
                      className="btn-secondary"
                      style={{ minHeight: "34px", padding: "0 0.75rem", fontSize: "0.8rem" }}
                    >
                      Finance &amp; Invoices
                    </a>
                    <a
                      href="/admin/support"
                      className="btn-secondary"
                      style={{ minHeight: "34px", padding: "0 0.75rem", fontSize: "0.8rem" }}
                    >
                      Support Tickets
                    </a>
                  </div>
                </div>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Edit Organization Modal */}
      <Dialog.Root open={Boolean(editingOrg)} onOpenChange={(o) => !o && setEditingOrg(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="admin-dialog-overlay" />
          <Dialog.Content className="admin-dialog-content" style={{ maxWidth: "520px" }}>
            {editingOrg && (
              <>
                <div
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                >
                  <Dialog.Title style={{ margin: 0 }}>Edit Organization</Dialog.Title>
                  <Dialog.Close asChild>
                    <button type="button" className="btn-ghost" aria-label="Close">
                      <X size={16} />
                    </button>
                  </Dialog.Close>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      setConflictBanner(null);
                      await updateOrganizationFn({
                        data: {
                          organizationId: editingOrg.id,
                          expectedVersion: editingOrg.version,
                          ...orgEditForm,
                        },
                      });
                      toast.success("Organization updated.");
                      setEditingOrg(null);
                      await Promise.all([loadCompanies(), loadOverview()]);
                    } catch (err) {
                      if (isConflictError(err)) {
                        setConflictBanner(
                          err instanceof Error ? err.message : "Concurrent organization conflict.",
                        );
                      }
                      toast.error(
                        err instanceof Error ? err.message : "Failed to update organization.",
                      );
                    }
                  }}
                  style={{ display: "grid", gap: "0.55rem", marginTop: "0.75rem" }}
                >
                  <input
                    required
                    placeholder="Legal Name *"
                    value={orgEditForm.legalName}
                    onChange={(e) => setOrgEditForm((p) => ({ ...p, legalName: e.target.value }))}
                  />
                  <div className="crm-form-row-2">
                    <input
                      placeholder="Industry"
                      value={orgEditForm.industry}
                      onChange={(e) => setOrgEditForm((p) => ({ ...p, industry: e.target.value }))}
                    />
                    <input
                      placeholder="Company Size"
                      value={orgEditForm.companySize}
                      onChange={(e) =>
                        setOrgEditForm((p) => ({ ...p, companySize: e.target.value }))
                      }
                    />
                  </div>
                  <div className="crm-form-row-2">
                    <input
                      placeholder="Country"
                      value={orgEditForm.country}
                      onChange={(e) => setOrgEditForm((p) => ({ ...p, country: e.target.value }))}
                    />
                    <input
                      placeholder="Website"
                      value={orgEditForm.website}
                      onChange={(e) => setOrgEditForm((p) => ({ ...p, website: e.target.value }))}
                    />
                  </div>
                  <input
                    placeholder="Address"
                    value={orgEditForm.address}
                    onChange={(e) => setOrgEditForm((p) => ({ ...p, address: e.target.value }))}
                  />
                  <textarea
                    rows={2}
                    placeholder="Notes"
                    value={orgEditForm.notes}
                    onChange={(e) => setOrgEditForm((p) => ({ ...p, notes: e.target.value }))}
                  />
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                    <Dialog.Close asChild>
                      <AdminButton type="button" variant="secondary">
                        Cancel
                      </AdminButton>
                    </Dialog.Close>
                    <AdminButton type="submit">Save Organization</AdminButton>
                  </div>
                </form>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Edit Contact Modal */}
      <Dialog.Root
        open={Boolean(editingContact)}
        onOpenChange={(o) => !o && setEditingContact(null)}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="admin-dialog-overlay" />
          <Dialog.Content className="admin-dialog-content" style={{ maxWidth: "520px" }}>
            {editingContact && (
              <>
                <div
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                >
                  <Dialog.Title style={{ margin: 0 }}>Edit Contact</Dialog.Title>
                  <Dialog.Close asChild>
                    <button type="button" className="btn-ghost" aria-label="Close">
                      <X size={16} />
                    </button>
                  </Dialog.Close>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      setConflictBanner(null);
                      await updateContactFn({
                        data: {
                          contactId: editingContact.id,
                          expectedVersion: editingContact.version,
                          fullName: contactEditForm.fullName,
                          email: contactEditForm.email,
                          phone: contactEditForm.phone,
                          jobTitle: contactEditForm.jobTitle,
                          preferredChannel: contactEditForm.preferredChannel,
                          organizationId: contactEditForm.organizationId || null,
                          notes: contactEditForm.notes,
                        },
                      });
                      toast.success("Contact updated.");
                      setEditingContact(null);
                      await Promise.all([loadCompanies(), loadOverview()]);
                    } catch (err) {
                      if (isConflictError(err)) {
                        setConflictBanner(
                          err instanceof Error ? err.message : "Concurrent contact conflict.",
                        );
                      }
                      toast.error(err instanceof Error ? err.message : "Failed to update contact.");
                    }
                  }}
                  style={{ display: "grid", gap: "0.55rem", marginTop: "0.75rem" }}
                >
                  <input
                    required
                    placeholder="Full Name *"
                    value={contactEditForm.fullName}
                    onChange={(e) =>
                      setContactEditForm((p) => ({ ...p, fullName: e.target.value }))
                    }
                  />
                  <div className="crm-form-row-2">
                    <input
                      placeholder="Email"
                      value={contactEditForm.email}
                      onChange={(e) => setContactEditForm((p) => ({ ...p, email: e.target.value }))}
                    />
                    <input
                      placeholder="Phone"
                      value={contactEditForm.phone}
                      onChange={(e) => setContactEditForm((p) => ({ ...p, phone: e.target.value }))}
                    />
                  </div>
                  <div className="crm-form-row-2">
                    <input
                      placeholder="Job Title"
                      value={contactEditForm.jobTitle}
                      onChange={(e) =>
                        setContactEditForm((p) => ({ ...p, jobTitle: e.target.value }))
                      }
                    />
                    <select
                      value={contactEditForm.organizationId}
                      onChange={(e) =>
                        setContactEditForm((p) => ({ ...p, organizationId: e.target.value }))
                      }
                    >
                      <option value="">No organization</option>
                      {(orgsPage?.items ?? []).map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.legalName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Notes"
                    value={contactEditForm.notes}
                    onChange={(e) => setContactEditForm((p) => ({ ...p, notes: e.target.value }))}
                  />
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                    <Dialog.Close asChild>
                      <AdminButton type="button" variant="secondary">
                        Cancel
                      </AdminButton>
                    </Dialog.Close>
                    <AdminButton type="submit">Save Contact</AdminButton>
                  </div>
                </form>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </AdminPage>
  );
}

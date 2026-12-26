export const CRM_PIPELINE_STAGES = [
  "New Inquiry",
  "Contacted",
  "Qualified",
  "Discovery Scheduled",
  "Requirements Analysis",
  "Proposal Sent",
  "Negotiation",
  "Closed Won",
  "Closed Lost",
] as const;

export type CrmPipelineStage = (typeof CRM_PIPELINE_STAGES)[number];

export const CRM_LEAD_STATUSES = [
  "New",
  "Contacted",
  "Qualified",
  "Proposal Sent",
  "Won",
  "Lost",
] as const;

export type CrmLeadStatus = (typeof CRM_LEAD_STATUSES)[number];

export const CRM_LEAD_PRIORITIES = ["Low", "Medium", "High", "Urgent"] as const;
export type CrmLeadPriority = (typeof CRM_LEAD_PRIORITIES)[number];

export const CRM_DIVISIONS = [
  "Database Engineering",
  "Cloud Solutions",
  "AI and Business Automation",
  "Software and Application Services",
  "Business Growth and Creative Services",
] as const;

export const CRM_CURRENCIES = ["USD", "EUR", "GBP", "CAD", "PKR"] as const;
export type CrmCurrency = (typeof CRM_CURRENCIES)[number];

export const CRM_TASK_TYPES = ["Follow-up", "Call", "Meeting", "Email", "Proposal"] as const;

export const CRM_ACTIVITY_TYPES = [
  "note",
  "call",
  "meeting",
  "email",
  "status_change",
  "merge",
  "proposal",
] as const;
export type CrmActivityType = (typeof CRM_ACTIVITY_TYPES)[number];

export const CRM_ENTITY_TYPES = [
  "lead",
  "opportunity",
  "organization",
  "contact",
  "client",
  "proposal",
] as const;
export type CrmEntityType = (typeof CRM_ENTITY_TYPES)[number];

export const DEFAULT_STAGE_PROBABILITIES: Record<CrmPipelineStage, number> = {
  "New Inquiry": 10,
  Contacted: 15,
  Qualified: 25,
  "Discovery Scheduled": 40,
  "Requirements Analysis": 55,
  "Proposal Sent": 70,
  Negotiation: 85,
  "Closed Won": 100,
  "Closed Lost": 0,
};

export type CrmSettingsConfig = {
  divisions: string[];
  stageProbabilities: Record<string, number>;
  defaultCurrency: CrmCurrency;
  supportedCurrencies: string[];
  slaLeadResponseHours: number;
  slaTaskOverdueGraceHours: number;
  autoAssignEnabled: boolean;
  defaultOwnerUserId: string | null;
};

export const DEFAULT_CRM_SETTINGS: CrmSettingsConfig = {
  divisions: [...CRM_DIVISIONS],
  stageProbabilities: { ...DEFAULT_STAGE_PROBABILITIES },
  defaultCurrency: "USD",
  supportedCurrencies: [...CRM_CURRENCIES],
  slaLeadResponseHours: 24,
  slaTaskOverdueGraceHours: 0,
  autoAssignEnabled: false,
  defaultOwnerUserId: null,
};

export type CrmPermissions = {
  canWrite: boolean;
  canAssign: boolean;
  canManageOpportunities: boolean;
  canViewValues: boolean;
  canConvertClient: boolean;
  canExport: boolean;
  canManageSettings: boolean;
  canViewProposals: boolean;
  canWriteProposals: boolean;
};

export type CrmAssigneeOption = {
  id: string;
  name: string;
  role: string;
};

export type CrmLeadDto = {
  id: string;
  name: string;
  company: string;
  serviceInterest: string;
  email: string;
  phoneOrRole: string;
  source: string;
  status: string;
  priority: string;
  assignedUserId: string | null;
  assignedUserName: string | null;
  message: string;
  displayDate: string;
  jobTitle: string;
  country: string;
  website: string;
  serviceDivision: string;
  estimatedBudgetCents: number | null;
  currency: string;
  tags: string[];
  nextFollowUpAt: string | null;
  lastActivityAt: string | null;
  version: number;
  archivedAt: string | null;
  convertedClientId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CrmOpportunityDto = {
  id: string;
  title: string;
  leadId: string | null;
  leadName: string | null;
  organizationId: string | null;
  organizationName: string | null;
  contactId: string | null;
  contactName: string | null;
  clientId: string | null;
  serviceDivision: string;
  serviceIds: string[];
  stage: string;
  valueCents: number | null;
  currency: string;
  probability: number;
  expectedCloseDate: string;
  ownerUserId: string | null;
  ownerName: string | null;
  lostReason: string;
  stageEnteredAt: string;
  version: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  overdueTaskCount: number;
  isCloseDateOverdue: boolean;
};

export type CrmOrganizationDto = {
  id: string;
  legalName: string;
  website: string;
  industry: string;
  companySize: string;
  country: string;
  address: string;
  ownerUserId: string | null;
  clientId: string | null;
  notes: string;
  version: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  contactCount?: number;
  opportunityCount?: number;
};

export type CrmContactDto = {
  id: string;
  organizationId: string | null;
  organizationName: string | null;
  leadId: string | null;
  fullName: string;
  jobTitle: string;
  email: string;
  phone: string;
  preferredChannel: string;
  notes: string;
  version: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CrmTaskDto = {
  id: string;
  title: string;
  taskType: string;
  description: string;
  leadId: string | null;
  opportunityId: string | null;
  organizationId: string | null;
  assignedUserId: string | null;
  dueAt: string | null;
  timezone: string;
  priority: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  isOverdue: boolean;
};

export type CrmMetadataPrimitive = string | number | boolean | null;
export type CrmMetadataValue =
  | CrmMetadataPrimitive
  | CrmMetadataPrimitive[]
  | { [key: string]: CrmMetadataPrimitive | CrmMetadataPrimitive[] };
export type CrmActivityMetadata = Record<string, CrmMetadataValue>;

export type CrmUnifiedActivityDto = {
  id: string;
  sourceTable: "crm_activities" | "lead_events";
  entityType: string;
  entityId: string;
  activityType: string;
  summary: string;
  metadata: CrmActivityMetadata;
  actorUserId: string | null;
  actorName: string | null;
  createdAt: string;
};

export type CrmClientDto = {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  website: string;
  industry: string;
  country: string;
  address: string;
  status: string;
  linkedLeadId: string | null;
  organizationId: string | null;
  notes: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  opportunityCount?: number;
  proposalCount?: number;
  contractCount?: number;
};

export type PaginatedResult<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type CrmReportsData = {
  forecastedPipelineByCurrency: Record<
    string,
    { rawPipelineCents: number; weightedForecastCents: number; dealCount: number }
  >;
  closedWonByCurrency: Record<string, { recognizedRevenueCents: number; dealCount: number }>;
  closedLostByCurrency: Record<string, { lostValueCents: number; dealCount: number }>;
  byStage: Array<{
    stage: string;
    dealCount: number;
    rawValueCents: number | null;
    weightedValueCents: number | null;
  }>;
  bySource: Array<{
    source: string;
    leadCount: number;
    qualifiedCount: number;
    wonCount: number;
  }>;
  byOwner: Array<{
    ownerUserId: string | null;
    ownerName: string;
    oppCount: number;
    wonCount: number;
    pipelineCents: number | null;
    weightedForecastCents: number | null;
    closedWonCents: number | null;
  }>;
  byDivision: Array<{
    division: string;
    dealCount: number;
    pipelineCents: number | null;
    closedWonCents: number | null;
  }>;
  byMonth: Array<{
    month: string;
    leadsCreated: number;
    oppsCreated: number;
    closedWonCount: number;
    closedWonCents: number | null;
    forecastedOpenCents: number | null;
  }>;
};

export function formatMoneyCents(cents: number | null | undefined, currency = "USD"): string {
  if (typeof cents !== "number" || !Number.isFinite(cents)) return "—";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: 0,
    }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toLocaleString("en-US")}`;
  }
}

export function isValidStageTransition(from: string, to: string): boolean {
  return (CRM_PIPELINE_STAGES as readonly string[]).includes(to) && from !== to;
}

export function getDefaultProbabilityForStage(
  stage: string,
  customMap?: Record<string, number>,
): number {
  if (customMap && typeof customMap[stage] === "number") {
    return Math.max(0, Math.min(100, Math.round(customMap[stage]!)));
  }
  return DEFAULT_STAGE_PROBABILITIES[stage as CrmPipelineStage] ?? 10;
}

export function computeWeightedPipelineCents(
  valueCents: number | null | undefined,
  probability: number,
): number {
  if (typeof valueCents !== "number" || !Number.isFinite(valueCents)) return 0;
  const clamped = Math.max(0, Math.min(100, probability));
  return Math.round((valueCents * clamped) / 100);
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replaceAll('"', '""')}"`;
}

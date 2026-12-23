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

export const PROJECT_STATUSES = [
  "Planning",
  "Active",
  "On Hold",
  "Under Review",
  "Completed",
  "Cancelled",
  "Archived",
] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

const NEXT: Record<ProjectStatus, readonly ProjectStatus[]> = {
  Planning: ["Active", "Cancelled"],
  Active: ["On Hold", "Under Review", "Completed", "Cancelled"],
  "On Hold": ["Active", "Cancelled"],
  "Under Review": ["Active", "Completed", "Cancelled"],
  Completed: ["Archived"],
  Cancelled: ["Archived"],
  Archived: [],
};

export function getAllowedProjectTransitions(status: string): readonly ProjectStatus[] {
  return NEXT[status as ProjectStatus] ?? [];
}

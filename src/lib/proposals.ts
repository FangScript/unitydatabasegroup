import { z } from "zod";

export const PROPOSAL_STATUSES = [
  "Draft",
  "In Review",
  "Approved",
  "Sent",
  "Accepted",
  "Declined",
  "Expired",
  "Archived",
] as const;

export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export const PROPOSAL_IMMUTABLE_STATUSES: readonly ProposalStatus[] = [
  "Approved",
  "Sent",
  "Accepted",
  "Declined",
  "Expired",
  "Archived",
];

export const PROPOSAL_CURRENCIES = ["USD", "EUR", "GBP", "CAD", "PKR"] as const;
export type ProposalCurrency = (typeof PROPOSAL_CURRENCIES)[number];

export const NON_BINDING_PROPOSAL_DISCLAIMER =
  "Non-Binding Commercial Quotation — Not an Executed Contract";

const ALLOWED_PROPOSAL_TRANSITIONS: Record<ProposalStatus, readonly ProposalStatus[]> = {
  Draft: ["In Review", "Archived"],
  "In Review": ["Draft", "Approved", "Archived"],
  Approved: ["Sent", "Archived"],
  Sent: ["Accepted", "Declined", "Expired", "Archived"],
  Accepted: ["Archived"],
  Declined: ["Archived"],
  Expired: ["Archived"],
  Archived: [],
};

export function canTransitionProposal(from: ProposalStatus, to: ProposalStatus): boolean {
  if (from === to) return false;
  return ALLOWED_PROPOSAL_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isImmutableProposalStatus(status: string): boolean {
  return (PROPOSAL_IMMUTABLE_STATUSES as readonly string[]).includes(status);
}

export type ProposalJsonValue =
  string | number | boolean | null | ProposalJsonValue[] | { [key: string]: ProposalJsonValue };

export const ProposalMilestoneSchema = z.object({
  title: z.string().trim().min(1, "Milestone title is required").max(200),
  targetDate: z.string().trim().max(32).optional().default(""),
  percentage: z.number().min(0).max(100).optional(),
  amountCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  description: z.string().trim().max(1000).optional().default(""),
});

export type ProposalMilestoneInput = z.infer<typeof ProposalMilestoneSchema>;

export type CleanProposalMilestone = {
  title: string;
  targetDate?: string;
  percentage?: number;
  amountCents?: number;
  description?: string;
};

export function sanitizeProposalMilestones(
  milestones: ProposalMilestoneInput[] | undefined,
): CleanProposalMilestone[] {
  return (milestones ?? []).map((m) => {
    const out: CleanProposalMilestone = { title: m.title };
    if (m.targetDate !== undefined) out.targetDate = m.targetDate;
    if (m.percentage !== undefined) out.percentage = m.percentage;
    if (m.amountCents !== undefined) out.amountCents = m.amountCents;
    if (m.description !== undefined) out.description = m.description;
    return out;
  });
}

export const ProposalLineItemInputSchema = z.object({
  id: z.string().trim().max(128).optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
  serviceId: z.string().trim().max(128).nullable().optional(),
  title: z.string().trim().min(1, "Line item title is required").max(240),
  description: z.string().trim().max(2000).optional().default(""),
  isOptional: z.boolean().optional().default(false),
  isSelected: z.boolean().optional().default(true),
  quantity: z.number().int().min(1, "Quantity must be at least 1").max(1_000_000),
  unitPriceCents: z
    .number()
    .int("Unit price must be an integer number of cents")
    .min(0, "Unit price cannot be negative")
    .max(Number.MAX_SAFE_INTEGER, "Unit price exceeds maximum safe integer"),
});

export type ProposalLineItemInput = z.infer<typeof ProposalLineItemInputSchema>;

export const CreateProposalInputSchema = z
  .object({
    title: z.string().trim().min(1, "Proposal title is required").max(240),
    clientId: z.string().trim().max(128).nullable().optional(),
    opportunityId: z.string().trim().max(128).nullable().optional(),
    organizationId: z.string().trim().max(128).nullable().optional(),
    contactId: z.string().trim().max(128).nullable().optional(),
    currency: z.enum(PROPOSAL_CURRENCIES).optional().default("USD"),
    discountCents: z
      .number()
      .int("Discount must be an integer number of cents")
      .min(0)
      .max(Number.MAX_SAFE_INTEGER)
      .optional()
      .default(0),
    taxRateBps: z
      .number()
      .int("Tax rate (bps) must be an integer")
      .min(0)
      .max(100_000)
      .optional()
      .default(0),
    validUntil: z.string().trim().max(32).optional().default(""),
    paymentSchedule: z.string().trim().max(2000).optional().default(""),
    scopeSummary: z.string().trim().max(8000).optional().default(""),
    deliverables: z.array(z.string().trim().min(1).max(500)).max(100).optional().default([]),
    exclusions: z.array(z.string().trim().min(1).max(500)).max(100).optional().default([]),
    assumptions: z.array(z.string().trim().min(1).max(500)).max(100).optional().default([]),
    milestones: z.array(ProposalMilestoneSchema).max(50).optional().default([]),
    notes: z.string().trim().max(4000).optional().default(""),
    serviceIds: z.array(z.string().trim().min(1).max(128)).max(100).optional().default([]),
    lineItems: z
      .array(ProposalLineItemInputSchema)
      .min(1, "At least one line item is required")
      .max(200),
  })
  .superRefine((val, ctx) => {
    try {
      computeProposalTotals({
        lineItems: val.lineItems,
        discountCents: val.discountCents,
        taxRateBps: val.taxRateBps,
      });
    } catch (err) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: err instanceof Error ? err.message : "Invalid monetary totals",
      });
    }
  });

export type CreateProposalInput = z.infer<typeof CreateProposalInputSchema>;

export const UpdateProposalInputSchema = z
  .object({
    proposalId: z.string().trim().min(1).max(128),
    expectedVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    title: z.string().trim().min(1, "Proposal title is required").max(240),
    clientId: z.string().trim().max(128).nullable().optional(),
    opportunityId: z.string().trim().max(128).nullable().optional(),
    organizationId: z.string().trim().max(128).nullable().optional(),
    contactId: z.string().trim().max(128).nullable().optional(),
    currency: z.enum(PROPOSAL_CURRENCIES),
    discountCents: z
      .number()
      .int("Discount must be an integer number of cents")
      .min(0)
      .max(Number.MAX_SAFE_INTEGER),
    taxRateBps: z.number().int("Tax rate (bps) must be an integer").min(0).max(100_000),
    validUntil: z.string().trim().max(32).optional().default(""),
    paymentSchedule: z.string().trim().max(2000).optional().default(""),
    scopeSummary: z.string().trim().max(8000).optional().default(""),
    deliverables: z.array(z.string().trim().min(1).max(500)).max(100).optional().default([]),
    exclusions: z.array(z.string().trim().min(1).max(500)).max(100).optional().default([]),
    assumptions: z.array(z.string().trim().min(1).max(500)).max(100).optional().default([]),
    milestones: z.array(ProposalMilestoneSchema).max(50).optional().default([]),
    notes: z.string().trim().max(4000).optional().default(""),
    serviceIds: z.array(z.string().trim().min(1).max(128)).max(100).optional().default([]),
    lineItems: z
      .array(ProposalLineItemInputSchema)
      .min(1, "At least one line item is required")
      .max(200),
  })
  .superRefine((val, ctx) => {
    try {
      computeProposalTotals({
        lineItems: val.lineItems,
        discountCents: val.discountCents,
        taxRateBps: val.taxRateBps,
      });
    } catch (err) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: err instanceof Error ? err.message : "Invalid monetary totals",
      });
    }
  });

export type UpdateProposalInput = z.infer<typeof UpdateProposalInputSchema>;

export const TransitionProposalInputSchema = z.object({
  proposalId: z.string().trim().min(1).max(128),
  toStatus: z.enum(PROPOSAL_STATUSES),
  expectedVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  notes: z.string().trim().max(2000).optional().default(""),
});

export function computeProposalLineTotal(quantity: number, unitPriceCents: number): number {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error("Line item quantity must be an integer >= 1.");
  }
  if (
    !Number.isInteger(unitPriceCents) ||
    unitPriceCents < 0 ||
    unitPriceCents > Number.MAX_SAFE_INTEGER
  ) {
    throw new Error("Line item unit price must be a non-negative safe integer in cents.");
  }
  const lineTotalCents = quantity * unitPriceCents;
  if (!Number.isSafeInteger(lineTotalCents)) {
    throw new Error("Line item total exceeds Number.MAX_SAFE_INTEGER.");
  }
  return lineTotalCents;
}

export type ComputedProposalLineItem<T extends { quantity: number; unitPriceCents: number }> = T & {
  lineTotalCents: number;
  includedInSubtotal: boolean;
};

export type ComputedProposalTotals<
  T extends {
    quantity: number;
    unitPriceCents: number;
    isOptional?: boolean;
    isSelected?: boolean;
  },
> = {
  items: ComputedProposalLineItem<T>[];
  subtotalCents: number;
  discountCents: number;
  taxRateBps: number;
  taxCents: number;
  totalCents: number;
};

export function computeProposalTotals<
  T extends {
    quantity: number;
    unitPriceCents: number;
    isOptional?: boolean;
    isSelected?: boolean;
  },
>(input: {
  lineItems: T[];
  discountCents?: number;
  taxRateBps?: number;
}): ComputedProposalTotals<T> {
  const discountCents = input.discountCents ?? 0;
  const taxRateBps = input.taxRateBps ?? 0;

  if (
    !Number.isInteger(discountCents) ||
    discountCents < 0 ||
    discountCents > Number.MAX_SAFE_INTEGER
  ) {
    throw new Error("Discount must be a non-negative safe integer in cents.");
  }
  if (!Number.isInteger(taxRateBps) || taxRateBps < 0 || taxRateBps > 100_000) {
    throw new Error("Tax rate (basis points) must be an integer between 0 and 100000.");
  }

  let subtotalCents = 0;
  const items: ComputedProposalLineItem<T>[] = input.lineItems.map((item) => {
    const lineTotalCents = computeProposalLineTotal(item.quantity, item.unitPriceCents);
    const isOptional = item.isOptional === true;
    const isSelected = item.isSelected !== false;
    const includedInSubtotal = !isOptional || isSelected;
    if (includedInSubtotal) {
      subtotalCents += lineTotalCents;
      if (!Number.isSafeInteger(subtotalCents)) {
        throw new Error("Proposal subtotal exceeds Number.MAX_SAFE_INTEGER.");
      }
    }
    return {
      ...item,
      lineTotalCents,
      includedInSubtotal,
    };
  });

  if (discountCents > subtotalCents) {
    throw new Error("Discount cannot exceed proposal subtotal.");
  }

  const netCents = subtotalCents - discountCents;
  const taxCents = Math.round((netCents * taxRateBps) / 10_000);
  if (!Number.isSafeInteger(taxCents) || taxCents < 0) {
    throw new Error("Computed tax exceeds safe integer bounds.");
  }

  const totalCents = netCents + taxCents;
  if (!Number.isSafeInteger(totalCents)) {
    throw new Error("Proposal total exceeds Number.MAX_SAFE_INTEGER.");
  }

  return {
    items,
    subtotalCents,
    discountCents,
    taxRateBps,
    taxCents,
    totalCents,
  };
}

export function formatProposalMoneyCents(
  cents: number | null | undefined,
  currency = "USD",
): string {
  if (typeof cents !== "number" || !Number.isFinite(cents)) return "—";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }
}

export type ProposalSnapshotLineItem = {
  sortOrder: number;
  serviceId: string | null;
  title: string;
  description: string;
  isOptional: boolean;
  isSelected: boolean;
  quantity: number;
  unitPriceCents: number | null;
  lineTotalCents: number | null;
};

export type ProposalRevisionSnapshot = {
  referenceCode: string;
  versionNumber: number;
  title: string;
  status: string;
  clientId: string | null;
  opportunityId: string | null;
  organizationId: string | null;
  contactId: string | null;
  currency: string;
  subtotalCents: number | null;
  discountCents: number | null;
  taxRateBps: number;
  taxCents: number | null;
  totalCents: number | null;
  validUntil: string;
  paymentSchedule: string;
  scopeSummary: string;
  deliverables: string[];
  exclusions: string[];
  assumptions: string[];
  milestones: ProposalMilestoneInput[];
  notes: string;
  serviceIds: string[];
  lineItems: ProposalSnapshotLineItem[];
};

export function buildProposalRevisionSnapshot(input: {
  referenceCode: string;
  versionNumber: number;
  title: string;
  status: string;
  clientId: string | null;
  opportunityId: string | null;
  organizationId: string | null;
  contactId: string | null;
  currency: string;
  subtotalCents: number;
  discountCents: number;
  taxRateBps: number;
  taxCents: number;
  totalCents: number;
  validUntil: string;
  paymentSchedule: string;
  scopeSummary: string;
  deliverables: string[];
  exclusions: string[];
  assumptions: string[];
  milestones: ProposalMilestoneInput[];
  notes: string;
  serviceIds: string[];
  lineItems: ProposalSnapshotLineItem[];
}): ProposalRevisionSnapshot {
  return {
    referenceCode: input.referenceCode,
    versionNumber: input.versionNumber,
    title: input.title,
    status: input.status,
    clientId: input.clientId,
    opportunityId: input.opportunityId,
    organizationId: input.organizationId,
    contactId: input.contactId,
    currency: input.currency,
    subtotalCents: input.subtotalCents,
    discountCents: input.discountCents,
    taxRateBps: input.taxRateBps,
    taxCents: input.taxCents,
    totalCents: input.totalCents,
    validUntil: input.validUntil,
    paymentSchedule: input.paymentSchedule,
    scopeSummary: input.scopeSummary,
    deliverables: [...input.deliverables],
    exclusions: [...input.exclusions],
    assumptions: [...input.assumptions],
    milestones: input.milestones.map((m) => ({ ...m })),
    notes: input.notes,
    serviceIds: [...input.serviceIds],
    lineItems: input.lineItems.map((li) => ({ ...li })),
  };
}

export function cloneProposalRevision(
  snapshot: ProposalRevisionSnapshot,
): ProposalRevisionSnapshot {
  return {
    ...snapshot,
    versionNumber: snapshot.versionNumber + 1,
    status: "Draft",
    deliverables: [...snapshot.deliverables],
    exclusions: [...snapshot.exclusions],
    assumptions: [...snapshot.assumptions],
    milestones: snapshot.milestones.map((m) => ({ ...m })),
    serviceIds: [...snapshot.serviceIds],
    lineItems: snapshot.lineItems.map((li) => ({ ...li })),
  };
}

export type ProposalFieldDiff = {
  field: string;
  label: string;
  before: ProposalJsonValue;
  after: ProposalJsonValue;
};

export type ProposalLineItemDiff = {
  change: "added" | "removed" | "modified";
  title: string;
  before?: ProposalSnapshotLineItem | undefined;
  after?: ProposalSnapshotLineItem | undefined;
};

export type ProposalRevisionDiff = {
  fromVersion: number;
  toVersion: number;
  fieldChanges: ProposalFieldDiff[];
  lineItemChanges: ProposalLineItemDiff[];
  totalDeltaCents: number | null;
  hasChanges: boolean;
};

export function computeProposalRevisionDiff(
  fromSnap: Partial<ProposalRevisionSnapshot>,
  toSnap: Partial<ProposalRevisionSnapshot>,
): ProposalRevisionDiff {
  const scalarFields: Array<{ key: keyof ProposalRevisionSnapshot; label: string }> = [
    { key: "title", label: "Title" },
    { key: "currency", label: "Currency" },
    { key: "validUntil", label: "Valid Until" },
    { key: "paymentSchedule", label: "Payment Schedule" },
    { key: "scopeSummary", label: "Scope Summary" },
    { key: "notes", label: "Notes" },
    { key: "subtotalCents", label: "Subtotal" },
    { key: "discountCents", label: "Discount" },
    { key: "taxRateBps", label: "Tax Rate (bps)" },
    { key: "taxCents", label: "Tax" },
    { key: "totalCents", label: "Total" },
    { key: "deliverables", label: "Deliverables" },
    { key: "exclusions", label: "Exclusions" },
    { key: "assumptions", label: "Assumptions" },
    { key: "milestones", label: "Milestones" },
    { key: "serviceIds", label: "Linked Services" },
  ];

  const fieldChanges: ProposalFieldDiff[] = [];
  for (const { key, label } of scalarFields) {
    const before = fromSnap[key];
    const after = toSnap[key];
    if (JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)) {
      fieldChanges.push({
        field: key,
        label,
        before: (before ?? null) as ProposalJsonValue,
        after: (after ?? null) as ProposalJsonValue,
      });
    }
  }

  const prevItems = Array.isArray(fromSnap.lineItems) ? fromSnap.lineItems : [];
  const nextItems = Array.isArray(toSnap.lineItems) ? toSnap.lineItems : [];
  const lineItemChanges: ProposalLineItemDiff[] = [];

  const maxLen = Math.max(prevItems.length, nextItems.length);
  for (let i = 0; i < maxLen; i++) {
    const before = prevItems[i];
    const after = nextItems[i];
    if (!before && after) {
      lineItemChanges.push({ change: "added", title: after.title, after });
    } else if (before && !after) {
      lineItemChanges.push({ change: "removed", title: before.title, before });
    } else if (before && after && JSON.stringify(before) !== JSON.stringify(after)) {
      lineItemChanges.push({ change: "modified", title: after.title, before, after });
    }
  }

  const prevTotal = typeof fromSnap.totalCents === "number" ? fromSnap.totalCents : null;
  const nextTotal = typeof toSnap.totalCents === "number" ? toSnap.totalCents : null;
  const totalDeltaCents = prevTotal !== null && nextTotal !== null ? nextTotal - prevTotal : null;

  return {
    fromVersion: fromSnap.versionNumber ?? 1,
    toVersion: toSnap.versionNumber ?? 1,
    fieldChanges,
    lineItemChanges,
    totalDeltaCents,
    hasChanges: fieldChanges.length > 0 || lineItemChanges.length > 0,
  };
}

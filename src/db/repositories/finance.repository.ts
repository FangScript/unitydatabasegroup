import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  clients,
  contracts,
  expenses,
  invoiceItems,
  invoices,
  payments,
  projectTasks,
  projects,
  proposalLineItems,
  proposals,
  timeEntries,
} from "../schema";

export const INVOICE_STATUSES = [
  "Draft",
  "Approved",
  "Sent",
  "Partially Paid",
  "Paid",
  "Void",
  "Archived",
] as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export type ManageableInvoiceStatus = "Draft" | "Approved" | "Sent" | "Void" | "Archived";

const ALLOWED_INVOICE_TRANSITIONS: Record<string, readonly ManageableInvoiceStatus[]> = {
  Draft: ["Approved", "Void", "Archived"],
  Approved: ["Sent", "Draft", "Void", "Archived"],
  Sent: ["Void", "Archived"],
  "Partially Paid": ["Archived"],
  Paid: ["Archived"],
  Void: ["Archived"],
  Archived: [],
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

async function nextInvoiceRef(db: UnityDb): Promise<string> {
  const res = await db.execute(sql`SELECT nextval('invoice_ref_seq')::bigint AS n`);
  const row = res.rows[0] as { n?: string | number } | undefined;
  return `INV-${row?.n ?? Date.now()}`;
}

export function computeInvoiceTotals(
  items: { quantity: number; unitPriceCents: number }[],
  discountCents = 0,
  taxRateBps = 0,
) {
  const subtotalCents = items.reduce(
    (sum, item) =>
      sum + Math.max(0, Math.trunc(item.quantity)) * Math.max(0, Math.trunc(item.unitPriceCents)),
    0,
  );
  const safeDiscount = Math.min(subtotalCents, Math.max(0, Math.trunc(discountCents)));
  const taxable = subtotalCents - safeDiscount;
  const taxCents = Math.round((taxable * Math.max(0, Math.trunc(taxRateBps))) / 10_000);
  const totalCents = taxable + taxCents;
  return { subtotalCents, discountCents: safeDiscount, taxCents, totalCents };
}

export async function listInvoices(
  filters?: { status?: string; clientId?: string; projectId?: string },
  db: UnityDb = getDb(),
) {
  const conds = [];
  if (filters?.status && filters.status !== "All") conds.push(eq(invoices.status, filters.status));
  if (filters?.clientId) conds.push(eq(invoices.clientId, filters.clientId));
  if (filters?.projectId) conds.push(eq(invoices.projectId, filters.projectId));
  return conds.length > 0
    ? db
        .select()
        .from(invoices)
        .where(and(...conds))
        .orderBy(desc(invoices.createdAt))
    : db.select().from(invoices).orderBy(desc(invoices.createdAt));
}

export async function createInvoice(
  input: {
    title: string;
    clientId?: string | null;
    organizationId?: string | null;
    proposalId?: string | null;
    contractId?: string | null;
    projectId?: string | null;
    currency?: string;
    discountCents?: number;
    taxRateBps?: number;
    issueDate?: string;
    dueDate?: string;
    paymentTerms?: string;
    notes?: string;
    items: { description: string; quantity: number; unitPriceCents: number }[];
  },
  db: UnityDb = getDb(),
) {
  if (!input.items.length) throw new Error("At least one invoice line item is required");
  const totals = computeInvoiceTotals(input.items, input.discountCents, input.taxRateBps);
  const id = `inv-${randomUUID().slice(0, 12)}`;
  const referenceCode = await nextInvoiceRef(db);

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(invoices)
      .values({
        id,
        referenceCode,
        title: input.title.trim(),
        clientId: input.clientId ?? null,
        organizationId: input.organizationId ?? null,
        proposalId: input.proposalId ?? null,
        contractId: input.contractId ?? null,
        projectId: input.projectId ?? null,
        currency: input.currency ?? "USD",
        subtotalCents: totals.subtotalCents,
        discountCents: totals.discountCents,
        taxRateBps: Math.max(0, Math.trunc(input.taxRateBps ?? 0)),
        taxCents: totals.taxCents,
        totalCents: totals.totalCents,
        paidCents: 0,
        issueDate: input.issueDate ?? new Date().toISOString().slice(0, 10),
        dueDate: input.dueDate ?? "",
        paymentTerms: input.paymentTerms ?? "Net 30",
        notes: input.notes ?? "",
      })
      .returning();
    if (!created) throw new Error("Failed to create invoice");

    await tx.insert(invoiceItems).values(
      input.items.map((item, idx) => {
        const qty = Math.max(0, Math.trunc(item.quantity));
        const unit = Math.max(0, Math.trunc(item.unitPriceCents));
        return {
          invoiceId: id,
          sortOrder: idx,
          description: item.description.trim(),
          quantity: qty,
          unitPriceCents: unit,
          lineTotalCents: qty * unit,
        };
      }),
    );

    return created;
  });
}

export async function updateDraftInvoice(
  id: string,
  expectedVersion: number,
  patch: {
    title?: string;
    clientId?: string | null;
    projectId?: string | null;
    issueDate?: string;
    dueDate?: string;
    paymentTerms?: string;
    notes?: string;
    discountCents?: number;
    taxRateBps?: number;
    items?: { description: string; quantity: number; unitPriceCents: number }[];
  },
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    const [inv] = await tx.select().from(invoices).where(eq(invoices.id, id));
    if (!inv) throw new Error("Invoice not found");
    if (inv.status !== "Draft") {
      throw new Error("Only Draft invoices can be edited");
    }
    if (inv.version !== expectedVersion) {
      throw new Error("Invoice version conflict or invoice not found");
    }

    let effectiveItems: { description: string; quantity: number; unitPriceCents: number }[];
    if (patch.items !== undefined) {
      if (!patch.items.length) {
        throw new Error("At least one invoice line item is required");
      }
      effectiveItems = patch.items;
      await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId, id));
      await tx.insert(invoiceItems).values(
        effectiveItems.map((item, idx) => {
          const qty = Math.max(1, Math.trunc(item.quantity));
          const unit = Math.max(0, Math.trunc(item.unitPriceCents));
          return {
            invoiceId: id,
            sortOrder: idx,
            description: item.description.trim(),
            quantity: qty,
            unitPriceCents: unit,
            lineTotalCents: qty * unit,
          };
        }),
      );
    } else {
      const existingItems = await tx
        .select()
        .from(invoiceItems)
        .where(eq(invoiceItems.invoiceId, id))
        .orderBy(asc(invoiceItems.sortOrder));
      effectiveItems = existingItems.map((it) => ({
        description: it.description,
        quantity: it.quantity,
        unitPriceCents: Number(it.unitPriceCents),
      }));
    }

    const nextDiscount = patch.discountCents ?? Number(inv.discountCents);
    const nextTaxBps = patch.taxRateBps ?? inv.taxRateBps;
    const totals = computeInvoiceTotals(effectiveItems, nextDiscount, nextTaxBps);

    const setPatch: Partial<typeof invoices.$inferInsert> = {
      subtotalCents: totals.subtotalCents,
      discountCents: totals.discountCents,
      taxRateBps: Math.max(0, Math.trunc(nextTaxBps)),
      taxCents: totals.taxCents,
      totalCents: totals.totalCents,
      updatedAt: new Date(),
    };
    if (patch.title !== undefined) {
      const trimmed = patch.title.trim();
      if (!trimmed) throw new Error("Invoice title is required");
      setPatch.title = trimmed;
    }
    if (patch.clientId !== undefined) setPatch.clientId = patch.clientId;
    if (patch.projectId !== undefined) setPatch.projectId = patch.projectId;
    if (patch.issueDate !== undefined) setPatch.issueDate = patch.issueDate;
    if (patch.dueDate !== undefined) setPatch.dueDate = patch.dueDate;
    if (patch.paymentTerms !== undefined) setPatch.paymentTerms = patch.paymentTerms;
    if (patch.notes !== undefined) setPatch.notes = patch.notes;

    const [updated] = await tx
      .update(invoices)
      .set({
        ...setPatch,
        version: sql`${invoices.version} + 1`,
      })
      .where(
        and(
          eq(invoices.id, id),
          eq(invoices.version, expectedVersion),
          eq(invoices.status, "Draft"),
        ),
      )
      .returning();

    if (!updated) {
      throw new Error("Invoice version conflict or invoice not found");
    }
    return updated;
  });
}

export async function createInvoiceFromProjectTime(
  input: {
    projectId: string;
    hourlyRateCents: number;
    title?: string;
    dueDate?: string;
    taxRateBps?: number;
    discountCents?: number;
    timeEntryIds?: string[];
  },
  db: UnityDb = getDb(),
) {
  const rateCents = Math.trunc(input.hourlyRateCents);
  if (rateCents <= 0) {
    throw new Error("Hourly rate must be greater than zero");
  }

  const [project] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, input.projectId))
    .limit(1);
  if (!project) {
    throw new Error("Project not found");
  }

  const conds = [
    eq(timeEntries.projectId, input.projectId),
    eq(timeEntries.status, "Approved"),
    eq(timeEntries.isBillable, true),
  ];
  if (input.timeEntryIds && input.timeEntryIds.length > 0) {
    conds.push(inArray(timeEntries.id, input.timeEntryIds));
  }

  const entries = await db
    .select({
      id: timeEntries.id,
      workDate: timeEntries.workDate,
      durationMinutes: timeEntries.durationMinutes,
      description: timeEntries.description,
      taskTitle: projectTasks.title,
    })
    .from(timeEntries)
    .leftJoin(projectTasks, eq(timeEntries.taskId, projectTasks.id))
    .where(and(...conds))
    .orderBy(asc(timeEntries.workDate), asc(timeEntries.createdAt));

  if (entries.length === 0) {
    throw new Error("No approved billable time entries found for this project");
  }

  const items = entries.map((entry) => {
    const hours = (entry.durationMinutes / 60).toFixed(2);
    const rateFormatted = (rateCents / 100).toFixed(2);
    const taskPart = entry.taskTitle ? ` · ${entry.taskTitle}` : "";
    const notePart = entry.description ? ` — ${entry.description}` : "";
    return {
      description: `${entry.workDate}${taskPart} (${hours}h @ ${rateFormatted}/hr)${notePart}`,
      quantity: 1,
      unitPriceCents: Math.max(0, Math.round((entry.durationMinutes * rateCents) / 60)),
    };
  });

  return createInvoice(
    {
      title: input.title?.trim() || `Time & Materials — ${project.referenceCode}: ${project.name}`,
      clientId: project.clientId,
      organizationId: project.organizationId,
      proposalId: project.proposalId,
      contractId: project.contractId,
      projectId: project.id,
      currency: project.currency || "USD",
      discountCents: input.discountCents ?? 0,
      taxRateBps: input.taxRateBps ?? 0,
      dueDate: input.dueDate ?? "",
      items,
    },
    db,
  );
}

export async function createInvoiceFromSource(
  input: {
    sourceType: "proposal" | "contract";
    sourceId: string;
    title?: string;
    dueDate?: string;
    notes?: string;
  },
  db: UnityDb = getDb(),
) {
  if (input.sourceType === "proposal") {
    const [proposal] = await db
      .select()
      .from(proposals)
      .where(eq(proposals.id, input.sourceId))
      .limit(1);
    if (!proposal) throw new Error("Proposal not found");
    if (proposal.status !== "Accepted") {
      throw new Error("Only Accepted proposals can be invoiced");
    }

    const lineRows = await db
      .select()
      .from(proposalLineItems)
      .where(
        and(eq(proposalLineItems.proposalId, proposal.id), eq(proposalLineItems.isSelected, true)),
      )
      .orderBy(asc(proposalLineItems.sortOrder));

    const hasItems = lineRows.length > 0;
    const items = hasItems
      ? lineRows.map((item) => ({
          description: item.description ? `${item.title} — ${item.description}` : item.title,
          quantity: Math.max(1, item.quantity),
          unitPriceCents: Math.max(0, Math.trunc(Number(item.unitPriceCents))),
        }))
      : [
          {
            description: proposal.scopeSummary || proposal.title,
            quantity: 1,
            unitPriceCents: Math.max(0, Math.trunc(Number(proposal.totalCents))),
          },
        ];

    return createInvoice(
      {
        title: input.title?.trim() || `Invoice — ${proposal.referenceCode}: ${proposal.title}`,
        clientId: proposal.clientId,
        organizationId: proposal.organizationId,
        proposalId: proposal.id,
        currency: proposal.currency || "USD",
        discountCents: hasItems ? Number(proposal.discountCents) : 0,
        taxRateBps: hasItems ? proposal.taxRateBps : 0,
        dueDate: input.dueDate ?? "",
        notes: input.notes ?? proposal.notes,
        items,
      },
      db,
    );
  }

  const [contract] = await db
    .select()
    .from(contracts)
    .where(eq(contracts.id, input.sourceId))
    .limit(1);
  if (!contract) throw new Error("Contract not found");
  if (contract.status !== "Approved" && contract.status !== "Signed") {
    throw new Error("Only Approved or Signed contracts can be invoiced");
  }

  const amountCents = Math.round((contract.contractAmountUsd ?? 0) * 100);
  if (amountCents <= 0) {
    throw new Error("Contract must have a positive amount to generate an invoice");
  }

  let organizationId: string | null = null;
  if (contract.clientId) {
    const [cli] = await db
      .select({ organizationId: clients.organizationId })
      .from(clients)
      .where(eq(clients.id, contract.clientId))
      .limit(1);
    organizationId = cli?.organizationId ?? null;
  }

  return createInvoice(
    {
      title: input.title?.trim() || `Invoice — ${contract.title}`,
      clientId: contract.clientId,
      organizationId,
      contractId: contract.id,
      currency: contract.currency || "USD",
      dueDate: input.dueDate ?? "",
      paymentTerms: contract.paymentTerms || "Net 30",
      notes: input.notes ?? "",
      items: [
        {
          description: contract.title,
          quantity: 1,
          unitPriceCents: amountCents,
        },
      ],
    },
    db,
  );
}

export async function recordPayment(
  input: {
    invoiceId: string;
    amountCents: number;
    method?: string;
    referenceCode?: string;
    notes?: string;
    recordedBy?: string | null;
  },
  db: UnityDb = getDb(),
) {
  const amount = Math.trunc(input.amountCents);
  if (amount <= 0) throw new Error("Payment amount must be positive");

  return db.transaction(async (tx) => {
    const [inv] = await tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, input.invoiceId))
      .for("update");
    if (!inv) throw new Error("Invoice not found");
    if (inv.status === "Void" || inv.status === "Archived") {
      throw new Error("Cannot record payment on a void or archived invoice");
    }
    const newPaid = inv.paidCents + amount;
    if (newPaid > inv.totalCents) {
      throw new Error("Payment exceeds outstanding invoice balance");
    }
    const referenceCode = input.referenceCode?.trim() ?? "";
    if (referenceCode) {
      const [duplicate] = await tx
        .select({ id: payments.id })
        .from(payments)
        .where(and(eq(payments.invoiceId, inv.id), eq(payments.referenceCode, referenceCode)))
        .limit(1);
      if (duplicate) throw new Error("Duplicate payment reference for this invoice");
    }
    const [payment] = await tx
      .insert(payments)
      .values({
        id: `pay-${randomUUID().slice(0, 12)}`,
        invoiceId: inv.id,
        referenceCode,
        currency: inv.currency,
        amountCents: amount,
        method: input.method ?? "Bank Transfer",
        notes: input.notes ?? "",
        recordedBy: input.recordedBy ?? null,
      })
      .returning();

    const nextStatus = newPaid === inv.totalCents ? "Paid" : "Partially Paid";
    const [updatedInvoice] = await tx
      .update(invoices)
      .set({
        paidCents: newPaid,
        status: nextStatus,
        version: sql`${invoices.version} + 1`,
        updatedAt: new Date(),
      })
      .where(and(eq(invoices.id, inv.id), eq(invoices.version, inv.version)))
      .returning();
    if (!updatedInvoice) throw new Error("Concurrent invoice update conflict");

    return { payment, invoice: updatedInvoice };
  });
}

export async function recordExpense(
  input: {
    projectId?: string | null;
    category?: string;
    vendor?: string;
    description: string;
    currency?: string;
    amountCents: number;
    incurredDate: string;
    submittedBy?: string | null;
  },
  db: UnityDb = getDb(),
) {
  const amount = Math.trunc(input.amountCents);
  if (amount <= 0) throw new Error("Expense amount must be positive");
  const [row] = await db
    .insert(expenses)
    .values({
      id: `exp-${randomUUID().slice(0, 12)}`,
      projectId: input.projectId ?? null,
      category: input.category ?? "General",
      vendor: input.vendor ?? "",
      description: input.description.trim(),
      currency: input.currency ?? "USD",
      amountCents: amount,
      incurredDate: input.incurredDate,
      submittedBy: input.submittedBy ?? null,
    })
    .returning();
  if (!row) throw new Error("Failed to record expense");
  return row;
}

export async function getFinanceSummary(currency = "USD", db: UnityDb = getDb()) {
  const [invRows, expRows] = await Promise.all([
    db.select().from(invoices).where(eq(invoices.currency, currency)),
    db.select().from(expenses).where(eq(expenses.currency, currency)),
  ]);
  const activeInvoices = invRows.filter((i) => i.status !== "Void" && i.status !== "Archived");
  const invoicedCents = activeInvoices.reduce((s, i) => s + i.totalCents, 0);
  const collectedCents = activeInvoices.reduce((s, i) => s + i.paidCents, 0);
  const outstandingCents = Math.max(0, invoicedCents - collectedCents);
  const expensesCents = expRows.reduce((s, e) => s + e.amountCents, 0);

  return {
    currency,
    invoiceCount: activeInvoices.length,
    invoicedCents,
    collectedCents,
    outstandingCents,
    expensesCents,
  };
}

export async function getInvoiceDetail(invoiceId: string, db: UnityDb = getDb()) {
  const [invoice] = await db.select().from(invoices).where(eq(invoices.id, invoiceId));
  if (!invoice) return null;
  const [items, paymentRows] = await Promise.all([
    db
      .select()
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, invoiceId))
      .orderBy(asc(invoiceItems.sortOrder)),
    db
      .select()
      .from(payments)
      .where(eq(payments.invoiceId, invoiceId))
      .orderBy(desc(payments.receivedAt)),
  ]);
  return { invoice, items, payments: paymentRows };
}

export async function updateInvoiceStatus(
  id: string,
  expectedVersion: number,
  nextStatus: ManageableInvoiceStatus,
  actorUserId: string,
  db: UnityDb = getDb(),
) {
  return db.transaction(async (tx) => {
    const [inv] = await tx.select().from(invoices).where(eq(invoices.id, id));
    if (!inv) throw new Error("Invoice not found");
    if (inv.version !== expectedVersion) {
      throw new Error("Invoice version conflict or invoice not found");
    }

    if (
      (inv.paidCents > 0 || inv.status === "Paid" || inv.status === "Partially Paid") &&
      (nextStatus === "Void" || nextStatus === "Draft")
    ) {
      throw new Error("Cannot void or revert an invoice that has recorded payments.");
    }

    const allowedTargets =
      inv.status === "Sent" && inv.paidCents > 0
        ? ([] as readonly ManageableInvoiceStatus[])
        : (ALLOWED_INVOICE_TRANSITIONS[inv.status] ?? []);

    if (!allowedTargets.includes(nextStatus)) {
      throw new Error(`Invalid invoice status transition from ${inv.status} to ${nextStatus}`);
    }

    const now = new Date();
    const [updated] = await tx
      .update(invoices)
      .set({
        status: nextStatus,
        ...(nextStatus === "Approved" ? { approvedBy: actorUserId, approvedAt: now } : {}),
        ...(nextStatus === "Sent" ? { issuedAt: inv.issuedAt ?? now } : {}),
        ...(nextStatus === "Archived" ? { archivedAt: now } : {}),
        version: sql`${invoices.version} + 1`,
        updatedAt: now,
      })
      .where(and(eq(invoices.id, id), eq(invoices.version, expectedVersion)))
      .returning();

    if (!updated) {
      throw new Error("Invoice version conflict or invoice not found");
    }
    return updated;
  });
}

export async function listPayments(
  filters?: { invoiceId?: string | undefined },
  db: UnityDb = getDb(),
) {
  const baseQuery = db
    .select({
      id: payments.id,
      invoiceId: payments.invoiceId,
      invoiceReferenceCode: invoices.referenceCode,
      invoiceTitle: invoices.title,
      clientId: invoices.clientId,
      referenceCode: payments.referenceCode,
      currency: payments.currency,
      amountCents: payments.amountCents,
      method: payments.method,
      status: payments.status,
      receivedAt: payments.receivedAt,
      notes: payments.notes,
      recordedBy: payments.recordedBy,
      createdAt: payments.createdAt,
    })
    .from(payments)
    .innerJoin(invoices, eq(payments.invoiceId, invoices.id));

  return filters?.invoiceId
    ? baseQuery.where(eq(payments.invoiceId, filters.invoiceId)).orderBy(desc(payments.receivedAt))
    : baseQuery.orderBy(desc(payments.receivedAt));
}

export async function listExpenses(
  filters?: { projectId?: string | undefined; status?: string | undefined },
  db: UnityDb = getDb(),
) {
  const conds = [];
  if (filters?.projectId) conds.push(eq(expenses.projectId, filters.projectId));
  if (filters?.status && filters.status !== "All") conds.push(eq(expenses.status, filters.status));

  const baseQuery = db
    .select({
      id: expenses.id,
      projectId: expenses.projectId,
      projectReferenceCode: projects.referenceCode,
      projectName: projects.name,
      category: expenses.category,
      vendor: expenses.vendor,
      description: expenses.description,
      currency: expenses.currency,
      amountCents: expenses.amountCents,
      incurredDate: expenses.incurredDate,
      status: expenses.status,
      submittedBy: expenses.submittedBy,
      approvedBy: expenses.approvedBy,
      approvedAt: expenses.approvedAt,
      createdAt: expenses.createdAt,
    })
    .from(expenses)
    .leftJoin(projects, eq(expenses.projectId, projects.id));

  return conds.length > 0
    ? baseQuery.where(and(...conds)).orderBy(desc(expenses.incurredDate), desc(expenses.createdAt))
    : baseQuery.orderBy(desc(expenses.incurredDate), desc(expenses.createdAt));
}

export async function reviewExpense(
  id: string,
  decision: "Approved" | "Rejected",
  actorUserId: string,
  db: UnityDb = getDb(),
) {
  const [updated] = await db
    .update(expenses)
    .set({
      status: decision,
      approvedBy: actorUserId,
      approvedAt: new Date(),
    })
    .where(eq(expenses.id, id))
    .returning();
  if (!updated) throw new Error("Expense not found");
  return updated;
}

export async function getFinanceReportData(currency = "USD", db: UnityDb = getDb()) {
  const [invRows, paymentRows, expRows, clientRows, projectRows] = await Promise.all([
    db.select().from(invoices).where(eq(invoices.currency, currency)),
    db
      .select({
        id: payments.id,
        invoiceId: payments.invoiceId,
        amountCents: payments.amountCents,
        receivedAt: payments.receivedAt,
      })
      .from(payments)
      .innerJoin(invoices, eq(payments.invoiceId, invoices.id))
      .where(eq(invoices.currency, currency)),
    db.select().from(expenses).where(eq(expenses.currency, currency)),
    db.select({ id: clients.id, companyName: clients.companyName }).from(clients),
    db
      .select({ id: projects.id, referenceCode: projects.referenceCode, name: projects.name })
      .from(projects),
  ]);

  const clientMap = new Map(clientRows.map((c) => [c.id, c.companyName]));
  const projectMap = new Map(projectRows.map((p) => [p.id, p]));
  const today = new Date().toISOString().slice(0, 10);

  const statusBuckets = new Map<
    string,
    { status: string; count: number; totalCents: number; paidCents: number }
  >();
  for (const inv of invRows) {
    const existing = statusBuckets.get(inv.status) ?? {
      status: inv.status,
      count: 0,
      totalCents: 0,
      paidCents: 0,
    };
    existing.count += 1;
    existing.totalCents += inv.totalCents;
    existing.paidCents += inv.paidCents;
    statusBuckets.set(inv.status, existing);
  }

  const overdueInvoices = invRows
    .filter(
      (inv) =>
        inv.status !== "Void" &&
        inv.status !== "Archived" &&
        inv.status !== "Paid" &&
        isValidIsoDate(inv.dueDate) &&
        inv.dueDate < today &&
        inv.totalCents > inv.paidCents,
    )
    .map((inv) => ({
      id: inv.id,
      referenceCode: inv.referenceCode,
      title: inv.title,
      clientId: inv.clientId,
      clientName: inv.clientId ? (clientMap.get(inv.clientId) ?? inv.clientId) : "Unassigned",
      dueDate: inv.dueDate,
      totalCents: inv.totalCents,
      paidCents: inv.paidCents,
      outstandingCents: Math.max(0, inv.totalCents - inv.paidCents),
    }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const monthlyMap = new Map<
    string,
    { month: string; invoicedCents: number; collectedCents: number; expensesCents: number }
  >();
  const ensureMonth = (month: string) => {
    let entry = monthlyMap.get(month);
    if (!entry) {
      entry = { month, invoicedCents: 0, collectedCents: 0, expensesCents: 0 };
      monthlyMap.set(month, entry);
    }
    return entry;
  };

  for (const inv of invRows) {
    if (inv.status === "Void" || inv.status === "Archived") continue;
    const month = isValidIsoDate(inv.issueDate)
      ? inv.issueDate.slice(0, 7)
      : inv.createdAt.toISOString().slice(0, 7);
    ensureMonth(month).invoicedCents += inv.totalCents;
  }
  for (const pay of paymentRows) {
    const month = pay.receivedAt.toISOString().slice(0, 7);
    ensureMonth(month).collectedCents += pay.amountCents;
  }
  for (const exp of expRows) {
    if (exp.status === "Rejected") continue;
    const month = isValidIsoDate(exp.incurredDate)
      ? exp.incurredDate.slice(0, 7)
      : exp.createdAt.toISOString().slice(0, 7);
    ensureMonth(month).expensesCents += exp.amountCents;
  }

  const clientAgg = new Map<
    string,
    {
      clientId: string;
      clientName: string;
      invoiceCount: number;
      invoicedCents: number;
      collectedCents: number;
    }
  >();
  const projectAgg = new Map<
    string,
    {
      projectId: string;
      referenceCode: string;
      projectName: string;
      invoiceCount: number;
      invoicedCents: number;
      collectedCents: number;
      expensesCents: number;
    }
  >();

  for (const inv of invRows) {
    if (inv.status === "Void" || inv.status === "Archived") continue;
    if (inv.clientId) {
      const cEntry = clientAgg.get(inv.clientId) ?? {
        clientId: inv.clientId,
        clientName: clientMap.get(inv.clientId) ?? inv.clientId,
        invoiceCount: 0,
        invoicedCents: 0,
        collectedCents: 0,
      };
      cEntry.invoiceCount += 1;
      cEntry.invoicedCents += inv.totalCents;
      cEntry.collectedCents += inv.paidCents;
      clientAgg.set(inv.clientId, cEntry);
    }
    if (inv.projectId) {
      const proj = projectMap.get(inv.projectId);
      const pEntry = projectAgg.get(inv.projectId) ?? {
        projectId: inv.projectId,
        referenceCode: proj?.referenceCode ?? "",
        projectName: proj?.name ?? inv.projectId,
        invoiceCount: 0,
        invoicedCents: 0,
        collectedCents: 0,
        expensesCents: 0,
      };
      pEntry.invoiceCount += 1;
      pEntry.invoicedCents += inv.totalCents;
      pEntry.collectedCents += inv.paidCents;
      projectAgg.set(inv.projectId, pEntry);
    }
  }

  for (const exp of expRows) {
    if (exp.status === "Rejected" || !exp.projectId) continue;
    const proj = projectMap.get(exp.projectId);
    const pEntry = projectAgg.get(exp.projectId) ?? {
      projectId: exp.projectId,
      referenceCode: proj?.referenceCode ?? "",
      projectName: proj?.name ?? exp.projectId,
      invoiceCount: 0,
      invoicedCents: 0,
      collectedCents: 0,
      expensesCents: 0,
    };
    pEntry.expensesCents += exp.amountCents;
    projectAgg.set(exp.projectId, pEntry);
  }

  return {
    currency,
    byStatus: Array.from(statusBuckets.values()),
    overdueCount: overdueInvoices.length,
    overdueCents: overdueInvoices.reduce((sum, i) => sum + i.outstandingCents, 0),
    overdueInvoices,
    monthlySeries: Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
    topClients: Array.from(clientAgg.values())
      .sort((a, b) => b.invoicedCents - a.invoicedCents)
      .slice(0, 10),
    topProjects: Array.from(projectAgg.values())
      .sort((a, b) => b.invoicedCents - a.invoicedCents)
      .slice(0, 10),
  };
}

export async function listFinanceLookups(db: UnityDb = getDb()) {
  const [clientRows, projectRows, proposalRows, contractRows] = await Promise.all([
    db
      .select({
        id: clients.id,
        companyName: clients.companyName,
        status: clients.status,
      })
      .from(clients)
      .orderBy(asc(clients.companyName)),
    db
      .select({
        id: projects.id,
        referenceCode: projects.referenceCode,
        name: projects.name,
        clientId: projects.clientId,
        status: projects.status,
      })
      .from(projects)
      .orderBy(asc(projects.name)),
    db
      .select({
        id: proposals.id,
        referenceCode: proposals.referenceCode,
        title: proposals.title,
        clientId: proposals.clientId,
        status: proposals.status,
        totalCents: proposals.totalCents,
        currency: proposals.currency,
      })
      .from(proposals)
      .orderBy(desc(proposals.createdAt)),
    db
      .select({
        id: contracts.id,
        title: contracts.title,
        clientId: contracts.clientId,
        status: contracts.status,
        contractAmountUsd: contracts.contractAmountUsd,
        currency: contracts.currency,
      })
      .from(contracts)
      .orderBy(desc(contracts.createdAt)),
  ]);

  return {
    clients: clientRows,
    projects: projectRows,
    proposals: proposalRows,
    contracts: contractRows,
  };
}

import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { hasPermission, type Permission } from "./rbac";

const SESSION_COOKIE = "unity_admin_session";
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function readCookieFromHeader(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function getAdminCookieToken(): string | undefined {
  const direct = typeof getCookie === "function" ? getCookie(SESSION_COOKIE) : undefined;
  if (direct) return direct;
  if (typeof getRequestHeader === "function") {
    return readCookieFromHeader(getRequestHeader("cookie"), SESSION_COOKIE);
  }
  return undefined;
}

async function requireFinanceSession(permission: Permission) {
  const token = getAdminCookieToken();
  if (!process.env["DATABASE_URL"]?.trim()) {
    throw new Error("PostgreSQL DATABASE_URL is required");
  }
  if (!token) throw new Error("Unauthorized");
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(token);
  if (!session) throw new Error("Unauthorized");
  if (!hasPermission(session.role, permission)) {
    throw new Error(`Forbidden: requires ${permission}`);
  }
  return session;
}

async function insertFinanceAudit(
  actorUserId: string,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, unknown>,
) {
  const [{ getDb }, { auditLogs }] = await Promise.all([
    import("../db/client.server"),
    import("../db/schema"),
  ]);
  await getDb().insert(auditLogs).values({
    actorUserId,
    action,
    entityType,
    entityId,
    metadata,
  });
}

function normalizeNullableId(val: string | null | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

const FinanceWorkspaceFilterSchema = z.object({
  currency: z.string().trim().min(1).max(8).optional(),
  status: z.string().trim().max(32).optional(),
});

const InvoiceItemInputSchema = z.object({
  description: z.string().trim().min(1, "Line item description is required").max(500),
  quantity: z.number().int().min(1).max(1_000_000),
  unitPriceCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
});

const CreateInvoiceInputSchema = z.object({
  title: z.string().trim().min(1, "Invoice title is required").max(255),
  clientId: z.string().max(128).nullable().optional(),
  organizationId: z.string().max(128).nullable().optional(),
  proposalId: z.string().max(128).nullable().optional(),
  contractId: z.string().max(128).nullable().optional(),
  projectId: z.string().max(128).nullable().optional(),
  currency: z.string().trim().min(1).max(8).optional(),
  discountCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  taxRateBps: z.number().int().min(0).max(10_000).optional(),
  issueDate: z
    .string()
    .trim()
    .refine((v) => v === "" || ISO_DATE_RE.test(v), "Invalid issue date (expected YYYY-MM-DD)")
    .optional(),
  dueDate: z
    .string()
    .trim()
    .refine((v) => v === "" || ISO_DATE_RE.test(v), "Invalid due date (expected YYYY-MM-DD)")
    .optional(),
  paymentTerms: z.string().trim().max(120).optional(),
  notes: z.string().max(4000).optional(),
  items: z
    .array(InvoiceItemInputSchema)
    .min(1, "At least one invoice line item is required")
    .max(100),
});

const UpdateDraftInvoiceInputSchema = z.object({
  id: z.string().trim().min(1).max(128),
  expectedVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  title: z.string().trim().min(1, "Invoice title is required").max(255).optional(),
  clientId: z.string().max(128).nullable().optional(),
  projectId: z.string().max(128).nullable().optional(),
  discountCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  taxRateBps: z.number().int().min(0).max(10_000).optional(),
  issueDate: z
    .string()
    .trim()
    .refine((v) => v === "" || ISO_DATE_RE.test(v), "Invalid issue date (expected YYYY-MM-DD)")
    .optional(),
  dueDate: z
    .string()
    .trim()
    .refine((v) => v === "" || ISO_DATE_RE.test(v), "Invalid due date (expected YYYY-MM-DD)")
    .optional(),
  paymentTerms: z.string().trim().max(120).optional(),
  notes: z.string().max(4000).optional(),
  items: z
    .array(InvoiceItemInputSchema)
    .min(1, "At least one invoice line item is required")
    .max(100)
    .optional(),
});

const CreateInvoiceFromProjectTimeSchema = z.object({
  projectId: z.string().trim().min(1).max(128),
  hourlyRateCents: z.number().int().min(1, "Hourly rate must be at least 1 cent").max(100_000_000),
  title: z.string().trim().min(1).max(255).optional(),
  dueDate: z
    .string()
    .trim()
    .refine((v) => v === "" || ISO_DATE_RE.test(v), "Invalid due date (expected YYYY-MM-DD)")
    .optional(),
  taxRateBps: z.number().int().min(0).max(10_000).optional(),
  discountCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  timeEntryIds: z.array(z.string().trim().min(1).max(128)).max(500).optional(),
});

const CreateInvoiceFromSourceSchema = z.object({
  sourceType: z.enum(["proposal", "contract"]),
  sourceId: z.string().trim().min(1).max(128),
  title: z.string().trim().min(1).max(255).optional(),
  dueDate: z
    .string()
    .trim()
    .refine((v) => v === "" || ISO_DATE_RE.test(v), "Invalid due date (expected YYYY-MM-DD)")
    .optional(),
  notes: z.string().max(4000).optional(),
});

const UpdateInvoiceStatusInputSchema = z.object({
  id: z.string().trim().min(1).max(128),
  expectedVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  nextStatus: z.enum(["Draft", "Approved", "Sent", "Void", "Archived"]),
});

const RecordPaymentInputSchema = z.object({
  invoiceId: z.string().trim().min(1).max(128),
  amountCents: z
    .number()
    .int()
    .min(1, "Payment amount must be positive")
    .max(Number.MAX_SAFE_INTEGER),
  method: z.string().trim().min(1).max(32).optional(),
  referenceCode: z.string().trim().max(128).optional(),
  notes: z.string().max(2000).optional(),
});

const RecordExpenseInputSchema = z.object({
  projectId: z.string().max(128).nullable().optional(),
  category: z.string().trim().min(1).max(48).optional(),
  vendor: z.string().trim().max(200).optional(),
  description: z.string().trim().min(1, "Expense description is required").max(1000),
  currency: z.string().trim().min(1).max(8).optional(),
  amountCents: z
    .number()
    .int()
    .min(1, "Expense amount must be positive")
    .max(Number.MAX_SAFE_INTEGER),
  incurredDate: z
    .string()
    .trim()
    .refine((v) => ISO_DATE_RE.test(v), "Incurred date must use YYYY-MM-DD format"),
});

const ReviewExpenseInputSchema = z.object({
  id: z.string().trim().min(1).max(128),
  decision: z.enum(["Approved", "Rejected"]),
});

export const getFinanceWorkspaceFn = createServerFn({ method: "GET" })
  .validator((data?: z.input<typeof FinanceWorkspaceFilterSchema>) =>
    FinanceWorkspaceFilterSchema.parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const session = await requireFinanceSession("finance:read");
    const currency = (data.currency ?? "USD").toUpperCase();
    const {
      getFinanceReportData,
      getFinanceSummary,
      listExpenses,
      listFinanceLookups,
      listInvoices,
      listPayments,
    } = await import("../db/repositories/finance.repository");

    const invoiceFilters: { status?: string } = {};
    if (data.status && data.status !== "All") {
      invoiceFilters.status = data.status;
    }

    const [summary, invoiceRows, paymentRows, expenseRows, report, lookups] = await Promise.all([
      getFinanceSummary(currency),
      listInvoices(invoiceFilters),
      listPayments(),
      listExpenses(),
      getFinanceReportData(currency),
      listFinanceLookups(),
    ]);

    return {
      ok: true,
      permissions: {
        canRead: hasPermission(session.role, "finance:read"),
        canApprove: hasPermission(session.role, "finance:approve"),
      },
      summary,
      invoices: invoiceRows,
      payments: paymentRows,
      expenses: expenseRows,
      report,
      lookups,
    };
  });

export const getInvoiceDetailFn = createServerFn({ method: "GET" })
  .validator((data: { invoiceId: string }) =>
    z.object({ invoiceId: z.string().trim().min(1).max(128) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireFinanceSession("finance:read");
    const { getInvoiceDetail } = await import("../db/repositories/finance.repository");
    const detail = await getInvoiceDetail(data.invoiceId);
    if (!detail) {
      throw new Error("Invoice not found");
    }
    return { ok: true, ...detail };
  });

export const downloadInvoicePdfFn = createServerFn({ method: "POST" })
  .validator((data: { invoiceId: string }) =>
    z.object({ invoiceId: z.string().min(1).max(128) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireFinanceSession("finance:read");
    const { getInvoiceDetail } = await import("../db/repositories/finance.repository");
    const detail = await getInvoiceDetail(data.invoiceId);
    if (!detail) throw Error("Invoice not found");
    const { PDFDocument, StandardFonts } = await import("pdf-lib");
    const { wrapText } = await import("../server/proposals/pdf");
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const inv = detail.invoice;
    const money = (cents: number) => inv.currency + " " + (cents / 100).toFixed(2);
    const lines = [
      "Unity Database Group, LLC",
      "Invoice " + inv.referenceCode,
      inv.title,
      inv.status,
      "Issued " + inv.issueDate + "   Due " + inv.dueDate,
      inv.paymentTerms,
      "",
      ...detail.items.map(
        (item) =>
          item.description +
          " | " +
          item.quantity +
          " x " +
          money(item.unitPriceCents) +
          " = " +
          money(item.lineTotalCents),
      ),
      "",
      "Subtotal " + money(inv.subtotalCents),
      "Discount " + money(inv.discountCents),
      "Tax " + money(inv.taxCents),
      "Total " + money(inv.totalCents),
      "Paid " + money(inv.paidCents),
      "Balance " + money(inv.totalCents - inv.paidCents),
    ];
    let page = pdf.addPage();
    let y = page.getHeight() - 50;
    for (const text of lines.flatMap((line) => wrapText(line, font, 11, page.getWidth() - 100))) {
      if (y < 50) {
        page = pdf.addPage();
        y = page.getHeight() - 50;
      }
      page.drawText(text, { x: 50, y, font, size: 11 });
      y -= 17;
    }
    return { filename: inv.referenceCode + ".pdf", bytes: await pdf.saveAsBase64() };
  });

export const createInvoiceFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof CreateInvoiceInputSchema>) =>
    CreateInvoiceInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireFinanceSession("finance:read");
    const { createInvoice } = await import("../db/repositories/finance.repository");
    const invoice = await createInvoice({
      title: data.title,
      clientId: normalizeNullableId(data.clientId),
      organizationId: normalizeNullableId(data.organizationId),
      proposalId: normalizeNullableId(data.proposalId),
      contractId: normalizeNullableId(data.contractId),
      projectId: normalizeNullableId(data.projectId),
      currency: (data.currency ?? "USD").toUpperCase(),
      discountCents: data.discountCents ?? 0,
      taxRateBps: data.taxRateBps ?? 0,
      issueDate: data.issueDate || new Date().toISOString().slice(0, 10),
      dueDate: data.dueDate ?? "",
      paymentTerms: data.paymentTerms ?? "Net 30",
      notes: data.notes ?? "",
      items: data.items,
    });
    await insertFinanceAudit(session.userId, "finance.invoice_created", "invoices", invoice.id, {
      referenceCode: invoice.referenceCode,
      totalCents: invoice.totalCents,
      currency: invoice.currency,
    });
    return { ok: true, invoice };
  });

export const updateDraftInvoiceFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof UpdateDraftInvoiceInputSchema>) =>
    UpdateDraftInvoiceInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireFinanceSession("finance:read");
    const { updateDraftInvoice } = await import("../db/repositories/finance.repository");
    const patch: Parameters<typeof updateDraftInvoice>[2] = {};
    if (data.title !== undefined) patch.title = data.title;
    if (data.clientId !== undefined) patch.clientId = normalizeNullableId(data.clientId);
    if (data.projectId !== undefined) patch.projectId = normalizeNullableId(data.projectId);
    if (data.discountCents !== undefined) patch.discountCents = data.discountCents;
    if (data.taxRateBps !== undefined) patch.taxRateBps = data.taxRateBps;
    if (data.issueDate !== undefined) patch.issueDate = data.issueDate;
    if (data.dueDate !== undefined) patch.dueDate = data.dueDate;
    if (data.paymentTerms !== undefined) patch.paymentTerms = data.paymentTerms;
    if (data.notes !== undefined) patch.notes = data.notes;
    if (data.items !== undefined) patch.items = data.items;

    const invoice = await updateDraftInvoice(data.id, data.expectedVersion, patch);
    await insertFinanceAudit(session.userId, "finance.invoice_updated", "invoices", invoice.id, {
      referenceCode: invoice.referenceCode,
      totalCents: invoice.totalCents,
      version: invoice.version,
    });
    return { ok: true, invoice };
  });

export const createInvoiceFromProjectTimeFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof CreateInvoiceFromProjectTimeSchema>) =>
    CreateInvoiceFromProjectTimeSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireFinanceSession("finance:read");
    if (!hasPermission(session.role, "projects:read")) {
      throw new Error("Forbidden: requires projects:read");
    }
    const { createInvoiceFromProjectTime } = await import("../db/repositories/finance.repository");
    const input: Parameters<typeof createInvoiceFromProjectTime>[0] = {
      projectId: data.projectId,
      hourlyRateCents: data.hourlyRateCents,
    };
    if (data.title !== undefined) input.title = data.title;
    if (data.dueDate !== undefined) input.dueDate = data.dueDate;
    if (data.taxRateBps !== undefined) input.taxRateBps = data.taxRateBps;
    if (data.discountCents !== undefined) input.discountCents = data.discountCents;
    if (data.timeEntryIds !== undefined) input.timeEntryIds = data.timeEntryIds;

    const invoice = await createInvoiceFromProjectTime(input);
    await insertFinanceAudit(
      session.userId,
      "finance.invoice_created_from_time",
      "invoices",
      invoice.id,
      {
        referenceCode: invoice.referenceCode,
        projectId: data.projectId,
        hourlyRateCents: data.hourlyRateCents,
        totalCents: invoice.totalCents,
      },
    );
    return { ok: true as const, invoice };
  });

export const createInvoiceFromSourceFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof CreateInvoiceFromSourceSchema>) =>
    CreateInvoiceFromSourceSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireFinanceSession("finance:read");
    if (data.sourceType === "proposal") {
      if (!hasPermission(session.role, "proposals:read")) {
        throw new Error("Forbidden: requires proposals:read");
      }
      if (!hasPermission(session.role, "crm:view_values")) {
        throw new Error("Forbidden: requires crm:view_values");
      }
    } else if (!hasPermission(session.role, "contracts:read")) {
      throw new Error("Forbidden: requires contracts:read");
    }

    const { createInvoiceFromSource } = await import("../db/repositories/finance.repository");
    const input: Parameters<typeof createInvoiceFromSource>[0] = {
      sourceType: data.sourceType,
      sourceId: data.sourceId,
    };
    if (data.title !== undefined) input.title = data.title;
    if (data.dueDate !== undefined) input.dueDate = data.dueDate;
    if (data.notes !== undefined) input.notes = data.notes;

    const invoice = await createInvoiceFromSource(input);
    await insertFinanceAudit(
      session.userId,
      "finance.invoice_created_from_source",
      "invoices",
      invoice.id,
      {
        referenceCode: invoice.referenceCode,
        sourceType: data.sourceType,
        sourceId: data.sourceId,
        totalCents: invoice.totalCents,
      },
    );
    return { ok: true as const, invoice };
  });

export const updateInvoiceStatusFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof UpdateInvoiceStatusInputSchema>) =>
    UpdateInvoiceStatusInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireFinanceSession("finance:approve");
    const { updateInvoiceStatus } = await import("../db/repositories/finance.repository");
    const invoice = await updateInvoiceStatus(
      data.id,
      data.expectedVersion,
      data.nextStatus,
      session.userId,
    );
    await insertFinanceAudit(
      session.userId,
      "finance.invoice_status_updated",
      "invoices",
      invoice.id,
      {
        referenceCode: invoice.referenceCode,
        nextStatus: data.nextStatus,
        version: invoice.version,
      },
    );
    return { ok: true, invoice };
  });

export const recordPaymentFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof RecordPaymentInputSchema>) =>
    RecordPaymentInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireFinanceSession("finance:approve");
    const { recordPayment } = await import("../db/repositories/finance.repository");
    const result = await recordPayment({
      invoiceId: data.invoiceId,
      amountCents: data.amountCents,
      method: data.method ?? "Bank Transfer",
      referenceCode: data.referenceCode ?? "",
      notes: data.notes ?? "",
      recordedBy: session.userId,
    });
    await insertFinanceAudit(
      session.userId,
      "finance.payment_recorded",
      "payments",
      result.payment?.id ?? data.invoiceId,
      {
        invoiceId: data.invoiceId,
        amountCents: data.amountCents,
        invoiceStatus: result.invoice.status,
      },
    );
    return { ok: true, ...result };
  });

export const recordExpenseFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof RecordExpenseInputSchema>) =>
    RecordExpenseInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireFinanceSession("finance:read");
    const { recordExpense } = await import("../db/repositories/finance.repository");
    const expense = await recordExpense({
      projectId: normalizeNullableId(data.projectId),
      category: data.category ?? "General",
      vendor: data.vendor ?? "",
      description: data.description,
      currency: (data.currency ?? "USD").toUpperCase(),
      amountCents: data.amountCents,
      incurredDate: data.incurredDate,
      submittedBy: session.userId,
    });
    await insertFinanceAudit(session.userId, "finance.expense_submitted", "expenses", expense.id, {
      amountCents: expense.amountCents,
      currency: expense.currency,
      category: expense.category,
    });
    return { ok: true, expense };
  });

export const reviewExpenseFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof ReviewExpenseInputSchema>) =>
    ReviewExpenseInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const session = await requireFinanceSession("finance:approve");
    const { reviewExpense } = await import("../db/repositories/finance.repository");
    const expense = await reviewExpense(data.id, data.decision, session.userId);
    await insertFinanceAudit(session.userId, "finance.expense_reviewed", "expenses", expense.id, {
      decision: data.decision,
    });
    return { ok: true, expense };
  });

import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { FinanceWorkspace, type FinanceTab } from "@/components/unity/finance-workspace";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/admin/finance")({
  validateSearch: z.object({
    tab: z.enum(["invoices", "payments", "expenses", "reports"]).optional(),
    invoiceId: z.string().optional(),
  }),
  head: () =>
    pageHead(
      "Finance & Accounting",
      "Invoices, recorded payments, expenses, and currency-scoped financial reports.",
    ),
  component: AdminFinancePage,
});

function AdminFinancePage() {
  const { tab, invoiceId } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <FinanceWorkspace
      activeTab={(tab as FinanceTab | undefined) ?? "invoices"}
      selectedInvoiceId={invoiceId}
      onNavigate={(next) =>
        void navigate({
          to: "/admin/finance",
          search: {
            ...(next.tab !== "invoices" || next.invoiceId ? { tab: next.tab } : {}),
            ...(next.invoiceId ? { invoiceId: next.invoiceId } : {}),
          },
        })
      }
    />
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { HrWorkspace, type HrTab } from "@/components/unity/hr-workspace";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/admin/hr")({
  validateSearch: z.object({
    tab: z.enum(["employees", "attendance", "leave"]).optional(),
  }),
  head: () =>
    pageHead(
      "Human Resources",
      "Personnel directory, employee documents, attendance records, and leave approvals.",
    ),
  component: AdminHrPage,
});

function AdminHrPage() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <HrWorkspace
      activeTab={(tab as HrTab | undefined) ?? "employees"}
      onTabChange={(nextTab) =>
        void navigate({
          to: "/admin/hr",
          search: nextTab === "employees" ? {} : { tab: nextTab },
        })
      }
    />
  );
}

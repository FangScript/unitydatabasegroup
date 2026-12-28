import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { CalendarWorkspace } from "@/components/unity/calendar-workspace";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/admin/calendar")({
  validateSearch: z.object({
    month: z
      .string()
      .regex(/^\d{4}-\d{2}$/)
      .optional(),
  }),
  head: () =>
    pageHead(
      "Operational Calendar",
      "Live PostgreSQL schedule across tasks, milestones, leave requests, and open invoices.",
    ),
  component: AdminCalendarPage,
});

function AdminCalendarPage() {
  const { month } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <CalendarWorkspace
      initialMonth={month}
      onMonthChange={(nextMonth) =>
        void navigate({
          to: ".",
          search: { month: nextMonth },
          replace: true,
        })
      }
    />
  );
}

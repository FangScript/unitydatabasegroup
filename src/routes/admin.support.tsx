import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { pageHead } from "@/components/unity/shared";
import { SupportWorkspace } from "@/components/unity/support-workspace";

export const Route = createFileRoute("/admin/support")({
  validateSearch: z.object({
    ticketId: z.string().optional(),
  }),
  head: () =>
    pageHead(
      "Customer Support",
      "Ticket queue, staff assignment, internal notes, and client-visible replies.",
    ),
  component: AdminSupportPage,
});

function AdminSupportPage() {
  const { ticketId } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <SupportWorkspace
      initialTicketId={ticketId}
      onTicketSelect={(nextTicketId) =>
        void navigate({
          to: ".",
          search: nextTicketId ? { ticketId: nextTicketId } : {},
          replace: true,
        })
      }
    />
  );
}

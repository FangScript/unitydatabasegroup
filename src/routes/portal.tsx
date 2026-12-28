import { createFileRoute } from "@tanstack/react-router";
import { ClientPortal } from "@/components/unity/client-portal";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/portal")({
  head: () =>
    pageHead(
      "Client Portal",
      "Dedicated client workspace for projects, deliverables, invoices, and support tickets.",
    ),
  component: ClientPortalPage,
});

function ClientPortalPage() {
  return <ClientPortal />;
}

import { createFileRoute } from "@tanstack/react-router";
import { PortalAdminWorkspace } from "@/components/unity/portal-admin-workspace";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/admin/portal")({
  head: () =>
    pageHead(
      "Client Portal Access",
      "Provision external client portal accounts, organization memberships, and local credentials.",
    ),
  component: AdminPortalPage,
});

function AdminPortalPage() {
  return <PortalAdminWorkspace />;
}

import { createFileRoute } from "@tanstack/react-router";
import { BiWorkspace } from "@/components/unity/bi-workspace";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/admin/bi")({
  head: () =>
    pageHead(
      "Business Intelligence",
      "Cross-module PostgreSQL operational analytics across CRM, Projects, Finance, Support, and HR.",
    ),
  component: AdminBiPage,
});

function AdminBiPage() {
  return <BiWorkspace />;
}

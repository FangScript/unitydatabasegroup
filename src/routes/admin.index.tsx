import { createFileRoute } from "@tanstack/react-router";
import { DashboardPage } from "@/components/unity/admin-dashboard";
import { pageHead } from "@/components/unity/shared";
export const Route = createFileRoute("/admin/")({
  head: () => pageHead("Dashboard", "Manage sample content, leads and business data in Unity CMS."),
  component: DashboardPage,
});

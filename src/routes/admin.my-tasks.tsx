import { createFileRoute } from "@tanstack/react-router";
import { MyTasksWorkspace } from "@/components/unity/my-tasks-workspace";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/admin/my-tasks")({
  head: () =>
    pageHead("My Tasks", "Unified action queue combining project tasks and CRM follow-ups."),
  component: AdminMyTasksPage,
});

function AdminMyTasksPage() {
  return <MyTasksWorkspace />;
}

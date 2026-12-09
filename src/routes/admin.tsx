import { createFileRoute } from "@tanstack/react-router";
import { AdminShell } from "@/components/unity/admin-shell";
import { pageHead } from "@/components/unity/shared";
export const Route = createFileRoute("/admin")({
  head: () =>
    pageHead("Unity CMS Demo", "Frontend demonstration of the Unity content management workspace."),
  component: AdminShell,
});

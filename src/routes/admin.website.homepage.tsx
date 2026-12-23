import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/website/homepage")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/pages/$pageId/builder", params: { pageId: "0" } });
  },
  component: () => null,
});

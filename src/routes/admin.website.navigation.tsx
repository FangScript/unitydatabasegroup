import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/website/navigation")({
  beforeLoad: () => {
    throw redirect({
      to: "/admin/$section",
      params: { section: "pages" },
      search: { tab: "navigation" },
    });
  },
  component: () => null,
});

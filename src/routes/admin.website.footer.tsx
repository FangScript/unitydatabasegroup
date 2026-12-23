import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/website/footer")({
  beforeLoad: () => {
    throw redirect({
      to: "/admin/$section",
      params: { section: "pages" },
      search: { tab: "footer" },
    });
  },
  component: () => null,
});

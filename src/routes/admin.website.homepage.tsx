import { createFileRoute } from "@tanstack/react-router";
import { HomepageManager } from "@/components/unity/homepage-manager";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/admin/website/homepage")({
  head: () =>
    pageHead(
      "Homepage Manager",
      "Manage homepage sections, hero messaging, 5 divisions, 7 AI services, visibility, ordering, and publication revisions.",
    ),
  component: HomepageManager,
});

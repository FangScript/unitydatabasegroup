import { createFileRoute } from "@tanstack/react-router";
import { SolutionsPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
export const Route = createFileRoute("/solutions/")({
  head: () =>
    pageHead("Solutions", "Expert database and cloud consulting from Unity Database Group."),
  component: Page,
});
function Page() {
  return <SolutionsPage />;
}

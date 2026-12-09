import { createFileRoute } from "@tanstack/react-router";
import { AboutPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
export const Route = createFileRoute("/about")({
  head: () =>
    pageHead("About Us", "Expert database and cloud consulting from Unity Database Group."),
  component: Page,
});
function Page() {
  return <AboutPage />;
}

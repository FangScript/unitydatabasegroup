import { createFileRoute } from "@tanstack/react-router";
import { ServicesPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
export const Route = createFileRoute("/services/")({
  head: () =>
    pageHead("Services", "Expert database and cloud consulting from Unity Database Group."),
  component: Page,
});
function Page() {
  return <ServicesPage />;
}

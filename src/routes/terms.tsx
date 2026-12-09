import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
export const Route = createFileRoute("/terms")({
  head: () =>
    pageHead("Terms of Use", "Expert database and cloud consulting from Unity Database Group."),
  component: Page,
});
function Page() {
  return <LegalPage terms />;
}

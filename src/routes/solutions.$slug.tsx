import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
export const Route = createFileRoute("/solutions/$slug")({
  head: () =>
    pageHead("Solution Details", "Explore Unity Database Group expertise and sample perspectives."),
  component: Page,
});
function Page() {
  const { slug } = Route.useParams();
  return <DetailPage slug={slug} solution />;
}

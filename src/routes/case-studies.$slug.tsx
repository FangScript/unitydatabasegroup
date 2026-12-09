import { createFileRoute } from "@tanstack/react-router";
import { ArticleDetail } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
export const Route = createFileRoute("/case-studies/$slug")({
  head: () =>
    pageHead("Case Study", "Explore Unity Database Group expertise and sample perspectives."),
  component: Page,
});
function Page() {
  const { slug } = Route.useParams();
  return <ArticleDetail slug={slug} kind="cases" />;
}

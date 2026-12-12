import { createFileRoute } from "@tanstack/react-router";
import { BuilderPublicOverride } from "@/components/unity/builder-public";
import { SolutionsPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
import { getPublishedPageTreeFn } from "@/lib/cms";
export const Route = createFileRoute("/solutions/")({
  loader: () => getPublishedPageTreeFn({ data: { slug: "/solutions" } }),
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.page.seoTitle || "Solutions",
      loaderData?.page.seoDescription ||
        "Expert database and cloud consulting from Unity Database Group.",
    ),
  component: Page,
});
function Page() {
  const data = Route.useLoaderData();
  return (
    <BuilderPublicOverride slug="/solutions" initialData={data}>
      <SolutionsPage />
    </BuilderPublicOverride>
  );
}

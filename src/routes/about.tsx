import { createFileRoute } from "@tanstack/react-router";
import { BuilderPublicOverride } from "@/components/unity/builder-public";
import { AboutPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
import { getPublishedPageTreeFn } from "@/lib/cms";
export const Route = createFileRoute("/about")({
  loader: () => getPublishedPageTreeFn({ data: { slug: "/about" } }),
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.page.seoTitle || "About Us",
      loaderData?.page.seoDescription ||
        "Expert database and cloud consulting from Unity Database Group.",
    ),
  component: Page,
});
function Page() {
  const data = Route.useLoaderData();
  return (
    <BuilderPublicOverride slug="/about" initialData={data}>
      <AboutPage />
    </BuilderPublicOverride>
  );
}

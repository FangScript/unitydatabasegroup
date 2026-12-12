import { createFileRoute } from "@tanstack/react-router";
import { BuilderPublicOverride } from "@/components/unity/builder-public";
import { ServicesPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
import { getPublishedPageTreeFn } from "@/lib/cms";
export const Route = createFileRoute("/services/")({
  loader: () => getPublishedPageTreeFn({ data: { slug: "/services" } }),
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.page.seoTitle || "Services",
      loaderData?.page.seoDescription ||
        "Expert database and cloud consulting from Unity Database Group.",
    ),
  component: Page,
});
function Page() {
  const data = Route.useLoaderData();
  return (
    <BuilderPublicOverride slug="/services" initialData={data}>
      <ServicesPage />
    </BuilderPublicOverride>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { BuilderPublicOverride } from "@/components/unity/builder-public";
import { CareersPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
import { getPublishedPageTreeFn } from "@/lib/cms";

export const Route = createFileRoute("/careers")({
  loader: () => getPublishedPageTreeFn({ data: { slug: "/careers" } }),
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.page.seoTitle || "Careers",
      loaderData?.page.seoDescription ||
        "Explore open database engineering, cloud architecture, and advisory roles at Unity Database Group.",
    ),
  component: Page,
});

function Page() {
  const data = Route.useLoaderData();
  return (
    <BuilderPublicOverride slug="/careers" initialData={data}>
      <CareersPage />
    </BuilderPublicOverride>
  );
}

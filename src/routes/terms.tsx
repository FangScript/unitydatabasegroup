import { createFileRoute } from "@tanstack/react-router";
import { BuilderPublicOverride } from "@/components/unity/builder-public";
import { LegalPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
import { getPublishedPageTreeFn } from "@/lib/cms";
export const Route = createFileRoute("/terms")({
  loader: () => getPublishedPageTreeFn({ data: { slug: "/terms" } }),
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.page.seoTitle || "Terms of Use",
      loaderData?.page.seoDescription ||
        "Expert database and cloud consulting from Unity Database Group.",
    ),
  component: Page,
});
function Page() {
  const data = Route.useLoaderData();
  return (
    <BuilderPublicOverride slug="/terms" initialData={data}>
      <LegalPage terms />
    </BuilderPublicOverride>
  );
}

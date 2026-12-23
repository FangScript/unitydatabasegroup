import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { BuilderPublicOverride } from "@/components/unity/builder-public";
import { ContactPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
import { getPublishedPageTreeFn } from "@/lib/cms";
export const Route = createFileRoute("/contact")({
  validateSearch: z.object({ service: z.string().optional() }),
  loader: () => getPublishedPageTreeFn({ data: { slug: "/contact" } }),
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.page.seoTitle || "Contact",
      loaderData?.page.seoDescription ||
        "Expert database and cloud consulting from Unity Database Group.",
    ),
  component: Page,
});
function Page() {
  const data = Route.useLoaderData();
  return (
    <BuilderPublicOverride slug="/contact" initialData={data}>
      <ContactPage />
    </BuilderPublicOverride>
  );
}

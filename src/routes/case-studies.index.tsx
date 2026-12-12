import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { BuilderPublicOverride } from "@/components/unity/builder-public";
import { ListingPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
import { getPublishedPageTreeFn } from "@/lib/cms";
export const Route = createFileRoute("/case-studies/")({
  validateSearch: z.object({ q: z.string().optional(), category: z.string().optional() }),
  loader: () => getPublishedPageTreeFn({ data: { slug: "/case-studies" } }),
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.page.seoTitle || "Case Studies",
      loaderData?.page.seoDescription || "Sample stories and insights from Unity Database Group.",
    ),
  component: Page,
});
function Page() {
  const data = Route.useLoaderData();
  const { q, category } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <BuilderPublicOverride slug="/case-studies" initialData={data}>
      <ListingPage
        kind="cases"
        query={q ?? ""}
        category={category ?? "All"}
        update={(q, category) =>
          navigate({
            to: ".",
            search: { ...(q ? { q } : {}), ...(category !== "All" ? { category } : {}) },
          })
        }
      />
    </BuilderPublicOverride>
  );
}

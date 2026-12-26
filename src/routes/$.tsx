import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { PageTreeRenderer, type ReusableBlockMap } from "@/components/unity/builder-renderer";
import { getPublishedPageTreeFn } from "@/lib/cms";

function CmsPageNotFound() {
  return (
    <section className="container page-section" style={{ textAlign: "center", padding: "80px 0" }}>
      <meta name="robots" content="noindex, nofollow" />
      <h1>Page Not Found</h1>
      <p style={{ color: "var(--muted-foreground)", marginBottom: "20px" }}>
        The page you are looking for is not published or does not exist.
      </p>
      <Link to="/" className="button">
        Return Home
      </Link>
    </section>
  );
}

export const Route = createFileRoute("/$")({
  loader: async ({ location }) => {
    const res = await getPublishedPageTreeFn({ data: { slug: location.pathname } });
    if (!res || !res.tree) {
      throw notFound();
    }
    return res;
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title:
          loaderData?.page.seoTitle ||
          (loaderData?.page.title
            ? `${loaderData.page.title} | Unity Database Group, LLC`
            : "Page Not Found | Unity Database Group, LLC"),
      },
      ...(loaderData?.page.seoDescription
        ? [{ name: "description", content: loaderData.page.seoDescription }]
        : []),
      {
        name: "robots",
        content: loaderData?.page.robots || "noindex, nofollow",
      },
    ],
  }),
  notFoundComponent: CmsPageNotFound,
  component: DynamicCmsPageRoute,
});

function DynamicCmsPageRoute() {
  const data = Route.useLoaderData();
  if (!data.tree) {
    return <CmsPageNotFound />;
  }
  const reusableMap: ReusableBlockMap = {};
  for (const b of data.reusableBlocks) {
    reusableMap[b.id] = b.tree;
  }

  return <PageTreeRenderer doc={data.tree} reusableMap={reusableMap} />;
}

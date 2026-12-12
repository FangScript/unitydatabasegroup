import { Link, createFileRoute } from "@tanstack/react-router";
import { PageTreeRenderer, type ReusableBlockMap } from "@/components/unity/builder-renderer";
import { getPublishedPageTreeFn } from "@/lib/cms";

export const Route = createFileRoute("/$")({
  loader: async ({ location }) => {
    return getPublishedPageTreeFn({ data: { slug: location.pathname } });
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
      ...(loaderData?.page.robots ? [{ name: "robots", content: loaderData.page.robots }] : []),
    ],
  }),
  component: DynamicCmsPageRoute,
});

function DynamicCmsPageRoute() {
  const data = Route.useLoaderData();
  if (!data || !data.tree) {
    return (
      <section
        className="container page-section"
        style={{ textAlign: "center", padding: "80px 0" }}
      >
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

  const reusableMap: ReusableBlockMap = {};
  for (const b of data.reusableBlocks) {
    reusableMap[b.id] = b.tree;
  }

  return <PageTreeRenderer doc={data.tree} reusableMap={reusableMap} />;
}

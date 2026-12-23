import { createFileRoute } from "@tanstack/react-router";
import { AiServiceDetailPage } from "@/components/unity/ai-services-pages";
import { getPublicAiServiceDetailFn } from "@/lib/services-catalog-admin";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/services/ai-business-automation/$aiSlug")({
  loader: async ({ params }) => getPublicAiServiceDetailFn({ data: { aiSlug: params.aiSlug } }),
  head: ({ loaderData }) => {
    const base = pageHead(
      loaderData?.seoTitle ?? "AI & Business Automation Service",
      loaderData?.seoDescription ?? "Practical AI engineering services from Unity Database Group.",
    );
    return {
      ...base,
      meta: [
        ...base.meta,
        ...(loaderData?.illustration
          ? [
              { property: "og:image", content: loaderData.illustration },
              { name: "twitter:image", content: loaderData.illustration },
            ]
          : []),
      ],
      links: loaderData?.canonicalUrl
        ? [{ rel: "canonical", href: loaderData.canonicalUrl }]
        : undefined,
    };
  },
  component: Page,
});

function Page() {
  const { aiSlug } = Route.useParams();
  return <AiServiceDetailPage aiSlug={aiSlug} />;
}

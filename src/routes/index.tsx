import { createFileRoute } from "@tanstack/react-router";
import { EnterpriseHome } from "@/components/unity/enterprise-home";
import { getPublicHomepageSnapshotFn } from "@/lib/homepage-admin";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/")({
  loader: async () => getPublicHomepageSnapshotFn(),
  head: () => {
    const base = pageHead(
      "Unified Technology, Databases, Cloud, AI & Software",
      "From database engineering and cloud infrastructure to AI automation, custom software and digital experiences, Unity Database Group helps businesses modernize, operate and grow.",
    );
    return {
      ...base,
      meta: [
        ...base.meta,
        { property: "og:image", content: "/assets/hero-premium.webp" },
        { name: "twitter:image", content: "/assets/hero-premium.webp" },
      ],
      links: [
        {
          rel: "preload",
          as: "image",
          href: "/assets/hero-premium-sm.webp",
          imageSrcSet: "/assets/hero-premium-sm.webp 640w, /assets/hero-premium.webp 1280w",
          imageSizes: "(max-width: 900px) 92vw, 620px",
          fetchPriority: "high",
        },
      ],
    };
  },
  component: IndexRoute,
});

function IndexRoute() {
  const snapshot = Route.useLoaderData();
  return <EnterpriseHome snapshot={snapshot} />;
}

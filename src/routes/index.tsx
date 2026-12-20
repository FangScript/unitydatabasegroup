import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/components/unity/home";
import { pageHead } from "@/components/unity/shared";
import { images } from "@/components/unity/media";
export const Route = createFileRoute("/")({
  head: () => ({
    ...pageHead(
      "Database & Cloud Consulting",
      "Optimize, secure and modernize your data infrastructure with expert database and cloud consulting.",
    ),
    meta: [
      ...pageHead(
        "Database & Cloud Consulting",
        "Optimize, secure and modernize your data infrastructure with expert database and cloud consulting.",
      ).meta,
      { property: "og:image", content: images.servers },
      { name: "twitter:image", content: images.servers },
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
  }),
  component: HomePage,
});

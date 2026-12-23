import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy } from "react";

const LazyVisualBuilder = lazy(async () => {
  const mod = await import("@/components/unity/visual-builder");
  return { default: mod.VisualBuilderStudio };
});

const LazyHomepageVisualBuilder = lazy(async () => {
  const mod = await import("@/components/unity/homepage-visual-builder");
  return { default: mod.HomepageVisualBuilder };
});

export const Route = createFileRoute("/admin/pages/$pageId/builder")({
  component: PageBuilderRoute,
});

function PageBuilderRoute() {
  const { pageId } = Route.useParams();
  const isHomepage = pageId === "0" || pageId === "home";
  return (
    <Suspense
      fallback={
        <div className="admin-panel" style={{ padding: "32px", textAlign: "center" }}>
          Loading {isHomepage ? "Homepage Visual Builder" : "Visual Builder Studio"}…
        </div>
      }
    >
      {isHomepage ? (
        <LazyHomepageVisualBuilder pageId={pageId} />
      ) : (
        <LazyVisualBuilder pageId={pageId} />
      )}
    </Suspense>
  );
}

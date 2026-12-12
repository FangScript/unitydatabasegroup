import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy } from "react";

const LazyVisualBuilder = lazy(async () => {
  const mod = await import("@/components/unity/visual-builder");
  return { default: mod.VisualBuilderStudio };
});

export const Route = createFileRoute("/admin/pages/$pageId/builder")({
  component: PageBuilderRoute,
});

function PageBuilderRoute() {
  const { pageId } = Route.useParams();
  return (
    <Suspense
      fallback={
        <div className="admin-panel" style={{ padding: "32px", textAlign: "center" }}>
          Loading Visual Builder Studio…
        </div>
      }
    >
      <LazyVisualBuilder pageId={pageId} />
    </Suspense>
  );
}

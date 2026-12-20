import { createFileRoute } from "@tanstack/react-router";
import { AiServiceDetailPage } from "@/components/unity/ai-services-pages";
import { getAiServiceBySlug } from "@/lib/ai-services";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/services/ai-business-automation/$aiSlug")({
  head: ({ params }) => {
    const svc = getAiServiceBySlug(params.aiSlug);
    return pageHead(
      svc?.seoTitle ?? "AI & Business Automation Service",
      svc?.seoDescription ?? "Practical AI engineering services from Unity Database Group.",
    );
  },
  component: Page,
});

function Page() {
  const { aiSlug } = Route.useParams();
  return <AiServiceDetailPage aiSlug={aiSlug} />;
}

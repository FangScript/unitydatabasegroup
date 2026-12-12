import { createFileRoute } from "@tanstack/react-router";
import { BuilderPublicOverride } from "@/components/unity/builder-public";
import { Process } from "@/components/unity/public-pages";
import { PageIntro, ConsultationBanner, pageHead } from "@/components/unity/shared";
import { getPublishedPageTreeFn } from "@/lib/cms";
export const Route = createFileRoute("/how-we-work")({
  loader: () => getPublishedPageTreeFn({ data: { slug: "/how-we-work" } }),
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.page.seoTitle || "How We Work",
      loaderData?.page.seoDescription ||
        "Discovery, planning, implementation and ongoing database support.",
    ),
  component: Page,
});
function Page() {
  const data = Route.useLoaderData();
  return (
    <BuilderPublicOverride slug="/how-we-work" initialData={data}>
      <PageIntro
        label="HOW WE WORK"
        title="A clear path. A shared purpose."
        description="From understanding your environment to supporting your next chapter, every step starts with your business priorities."
      />
      <Process />
      <ConsultationBanner />
    </BuilderPublicOverride>
  );
}

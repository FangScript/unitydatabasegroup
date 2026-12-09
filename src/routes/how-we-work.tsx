import { createFileRoute } from "@tanstack/react-router";
import { Process } from "@/components/unity/public-pages";
import { PageIntro, ConsultationBanner, pageHead } from "@/components/unity/shared";
export const Route = createFileRoute("/how-we-work")({
  head: () =>
    pageHead("How We Work", "Discovery, planning, implementation and ongoing database support."),
  component: () => (
    <>
      <PageIntro
        label="HOW WE WORK"
        title="A clear path. A shared purpose."
        description="From understanding your environment to supporting your next chapter, every step starts with your business priorities."
      />
      <Process />
      <ConsultationBanner />
    </>
  ),
});

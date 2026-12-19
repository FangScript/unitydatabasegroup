import { createFileRoute } from "@tanstack/react-router";
import { AiAutomationLandingPage } from "@/components/unity/ai-services-pages";
import { AI_PARENT_SERVICE } from "@/lib/ai-services";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/services/ai-business-automation/")({
  head: () => pageHead(AI_PARENT_SERVICE.title, AI_PARENT_SERVICE.heroDescription),
  component: AiAutomationLandingPage,
});

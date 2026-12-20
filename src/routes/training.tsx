import { createFileRoute } from "@tanstack/react-router";
import { TrainingPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/training")({
  head: () =>
    pageHead(
      "Training & Certifications",
      "Hands-on database, cloud, and analytics training courses with completion certificates from Unity Database Group, LLC.",
    ),
  component: TrainingPage,
});

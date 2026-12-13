import { createFileRoute } from "@tanstack/react-router";
import { CareersPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/careers")({
  head: () =>
    pageHead(
      "Careers",
      "Explore open database engineering, cloud architecture, and analytics roles at Unity Database Group, LLC.",
    ),
  component: CareersPage,
});

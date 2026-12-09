import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ListingPage } from "@/components/unity/public-pages";
import { pageHead } from "@/components/unity/shared";
export const Route = createFileRoute("/case-studies/")({
  validateSearch: z.object({ q: z.string().optional(), category: z.string().optional() }),
  head: () => pageHead("Case Studies", "Sample stories and insights from Unity Database Group."),
  component: Page,
});
function Page() {
  const { q, category } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <ListingPage
      kind="cases"
      query={q ?? ""}
      category={category ?? "All"}
      update={(q, category) =>
        navigate({
          to: ".",
          search: { ...(q ? { q } : {}), ...(category !== "All" ? { category } : {}) },
        })
      }
    />
  );
}

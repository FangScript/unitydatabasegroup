import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ManagerPage } from "@/components/unity/admin-manager";
import { pageHead } from "@/components/unity/shared";
export const Route = createFileRoute("/admin/$section")({
  validateSearch: z.object({
    q: z.string().optional(),
    status: z.string().optional(),
    category: z.string().optional(),
    action: z.string().optional(),
  }),
  head: () =>
    pageHead("Content Management", "Unity CMS frontend content management demonstration."),
  component: Page,
});
function Page() {
  const { section } = Route.useParams();
  const { q, status, category, action } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <ManagerPage
      section={section}
      query={q ?? ""}
      status={status ?? "All"}
      category={category ?? "All"}
      action={action}
      update={(q, status, category, action) =>
        navigate({
          to: ".",
          search: {
            ...(q ? { q } : {}),
            ...(status !== "All" ? { status } : {}),
            ...(category !== "All" ? { category } : {}),
            ...(action ? { action } : {}),
          },
        })
      }
    />
  );
}

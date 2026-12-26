import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ManagerPage } from "@/components/unity/admin-manager";
import { pageHead } from "@/components/unity/shared";
const ADMIN_SECTION_TABS = [
  "pages",
  "navigation",
  "footer",
  "overview",
  "inbox",
  "pipeline",
  "opportunities",
  "companies",
  "organizations",
  "contacts",
  "tasks",
  "activities",
  "clients",
  "proposals",
  "reports",
  "settings",
] as const;

export type AdminSectionTab = (typeof ADMIN_SECTION_TABS)[number];

export const Route = createFileRoute("/admin/$section")({
  validateSearch: z.object({
    q: z.string().optional(),
    status: z.string().optional(),
    category: z.string().optional(),
    action: z.string().optional(),
    tab: z.enum(ADMIN_SECTION_TABS).optional(),
    opportunityId: z.string().optional(),
    clientId: z.string().optional(),
  }),
  head: () =>
    pageHead("Content Management", "Unity CMS frontend content management demonstration."),
  component: Page,
});
function Page() {
  const { section } = Route.useParams();
  const { q, status, category, action, tab, opportunityId, clientId } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <ManagerPage
      section={section}
      query={q ?? ""}
      status={status ?? "All"}
      category={category ?? "All"}
      action={action}
      tab={tab}
      opportunityId={opportunityId}
      clientId={clientId}
      update={(q, status, category, action) =>
        navigate({
          to: ".",
          search: {
            ...(q ? { q } : {}),
            ...(status !== "All" ? { status } : {}),
            ...(category !== "All" ? { category } : {}),
            ...(action ? { action } : {}),
            ...(tab ? { tab } : {}),
            ...(opportunityId ? { opportunityId } : {}),
            ...(clientId ? { clientId } : {}),
          },
        })
      }
    />
  );
}

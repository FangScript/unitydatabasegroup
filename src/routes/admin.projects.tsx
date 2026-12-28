import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ProjectsWorkspace, type ProjectsTab } from "@/components/unity/projects-workspace";
import { pageHead } from "@/components/unity/shared";

const PROJECT_TABS = ["projects", "kanban", "tasks", "milestones", "time", "deliverables"] as const;

export const Route = createFileRoute("/admin/projects")({
  validateSearch: z.object({
    tab: z.enum(PROJECT_TABS).optional(),
    projectId: z.string().optional(),
  }),
  head: () =>
    pageHead(
      "Project Management",
      "Projects, Kanban task board, milestones, time tracking, and client deliverables.",
    ),
  component: AdminProjectsPage,
});

function AdminProjectsPage() {
  const { tab, projectId } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <ProjectsWorkspace
      initialTab={(tab as ProjectsTab | undefined) ?? "projects"}
      initialProjectId={projectId}
      onRouteSync={(next) =>
        void navigate({
          to: ".",
          search: {
            tab: next.tab,
            ...(next.projectId ? { projectId: next.projectId } : {}),
          },
          replace: true,
        })
      }
    />
  );
}

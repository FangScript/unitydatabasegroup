import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/services/ai-business-automation")({
  component: Outlet,
});

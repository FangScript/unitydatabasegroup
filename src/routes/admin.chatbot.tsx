import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/chatbot")({
  beforeLoad: ({ location }) => {
    if (location.pathname === "/admin/chatbot" || location.pathname === "/admin/chatbot/") {
      throw redirect({ to: "/admin/chatbot/$tab", params: { tab: "knowledge" } });
    }
  },
  component: () => <Outlet />,
});

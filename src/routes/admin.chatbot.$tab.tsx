import { createFileRoute, redirect } from "@tanstack/react-router";
import { ChatbotAdminPage, type ChatbotTab } from "@/components/unity/chatbot-admin";

const VALID_TABS = new Set<ChatbotTab>([
  "knowledge",
  "documents",
  "sources",
  "personality",
  "playground",
  "conversations",
  "appearance",
  "settings",
  "analytics",
]);

export const Route = createFileRoute("/admin/chatbot/$tab")({
  beforeLoad: ({ params }) => {
    if (!VALID_TABS.has(params.tab as ChatbotTab)) {
      throw redirect({ to: "/admin/chatbot/$tab", params: { tab: "knowledge" } });
    }
  },
  component: ChatbotAdminRoute,
});

function ChatbotAdminRoute() {
  const { tab } = Route.useParams();
  return <ChatbotAdminPage tab={tab as ChatbotTab} />;
}

import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { EmailManager } from "@/components/unity/email-manager";
import { pageHead } from "@/components/unity/shared";
import type { EmailFolderView } from "@/server/email/email-repository";

export const Route = createFileRoute("/admin/email")({
  validateSearch: z.object({
    folder: z
      .enum(["all", "business", "careers", "unread", "starred", "sent", "archived"])
      .optional(),
  }),
  head: () => pageHead("Email Management", "Unified business and careers email inbox."),
  component: Page,
});

function Page() {
  const { folder } = Route.useSearch();
  return <EmailManager initialFolder={(folder as EmailFolderView) ?? "all"} />;
}
